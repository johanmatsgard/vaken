// The entry: wires the engine's calls to the pure parts and keeps the thirty-second look. Nothing is decided here.
import type { EngineInterface, Register } from 'claude-code'

import { zoneOfComputer } from './format'
import { forgetIdle, look, markLook } from './look'
import type { Memory, Reach } from './look'
import type { Model, UsageIn } from './model'
import { buildModel } from './model'
import { LOOK_MS, NEED_TOUCH_MS, OWN_DRAW_MS, PRESS_AGAIN_MS, REDRAW_GAP_MS, ROW_KEEP_MS, TOUCH_MS } from './rules'
import { buildSheet } from './sheet'
import type { Look, Sheet } from './sheet'
import { ROW_PREFIX, isBad, parseRow, removeOldKeys, shareRow, titleOf, writeRow } from './store'
import type { Io, Need, Row, RowState } from './store'
import { textOf } from './text'
import { drawSheet } from './view'
import type { Actions } from './view'
import { W } from './words'

const PANE = 'vaken'  // The pane's address
const PANE_TITLE = 'Vaken'  // The pane's title
const PANE_ROWS = 30  // Rows the pane asks for when it opens
const COMMAND = 'vaken'  // The slash command's name, matched when it is typed
const NOT_CLOUD = false  // No call tells this pane that a session runs in the cloud, so the five-minute rule comes from the limits alone

// What one session knows between looks. The module is shared by every session in the process, so each session keeps its own, under its own id, with its own timer.
type Own = {
  id: string  // The session this belongs to
  started: boolean  // Taken on at a session start, or after /clear
  mem: Memory
  view: { expanded: boolean; open: Set<string>; shut: Set<string> }
  model: Model | undefined
  drawn: string
  drawnAt: number
  timer: { cancel: () => void } | undefined
  later: { cancel: () => void } | undefined  // The redraw that waits for the ten-a-second gap to pass
  activeAt: number  // When this session last had a turn, a drawn pane or a command, so one long gone is forgotten
  busy: boolean  // A turn of this chat runs now
  turnAt?: number  // When it began, if this window heard it begin
  progress: { sig: string; at: number }  // The chat's size and what its helpers showed at the last mark of progress, and when
  shared: string  // What this session last wrote to its row about its helpers, so a look with nothing new reads nothing
  rest: RowState  // The state the last turn left this session in, the state it goes back to when its helpers are done
  cleared: Set<string>  // The chats this one took over from at /clear whose rows are still to be deleted
  title?: string  // The name of the folder it started in
  came?: string  // The folder of a start that its row does not know of yet
  owed?: Partial<Row>  // What a turn's start or end has yet to write to the row
  ownDraw: boolean  // The pane asked itself to draw again: the draw that follows is not the person looking
  known: Map<string, Set<string>>  // What needed the person in each group when they closed it
  asked?: { text: string; at: number }  // The ready-made ask last added to the chat box, and when, so a double click adds it once
  needs?: { kind: Need; at: number }  // The app says this session waits on the person, for what, and since when
  beatAt: number  // When its row last said so, so the others see that it still waits
}
const IDLE_SHARE = JSON.stringify([false, undefined, undefined, undefined, undefined])  // What a fresh row says: no helpers, no steps, no cheap time, no wait on the person
const owns = new Map<string, Own>()

// The folders the sessions of this process started in. After /clear the chat goes on under a new id with no session start, so its new row
// takes the folder's name from here, when there is only one to take
const folders = new Set<string>()
const onlyFolder = (): string | undefined => (folders.size === 1 ? [...folders][0] : undefined)

const ownOf = (id: string): Own => {
  let own = owns.get(id)
  if (own === undefined) {
    own = { id, started: false, mem: {}, view: { expanded: false, open: new Set<string>(), shut: new Set<string>() }, model: undefined, drawn: '', drawnAt: -Infinity, timer: undefined, later: undefined, activeAt: -Infinity, busy: false, progress: { sig: '', at: -Infinity }, shared: IDLE_SHARE, rest: 'new', ownDraw: false, known: new Map(), cleared: new Set(), beatAt: -Infinity }
    owns.set(id, own)
  }
  return own
}

function reach($: EngineInterface): Reach {
  return {
    now: () => $.clock.now(),
    sessionId: () => $.session.id(),
    get: key => $.store.get(key),
    set: (key, value) => $.store.set(key, value),
    del: key => $.store.delete(key),
    keys: () => $.store.keys(),
    usage: async (window: boolean): Promise<UsageIn> => {
      // The summary breakdown is counted on this computer and sends nothing; its window is the one the app's Context figure uses
      const full = window ? await summaryOf($) : undefined
      if (full === undefined) return $.session.usage()
      const { breakdown, ...context } = full.context
      if (breakdown === undefined) return { ...full, context }
      // The app's own compact point, absent when auto-compact is off, so the replies left are counted to the real point
      const compactAt = breakdown.isAutoCompactEnabled ? breakdown.autoCompactThreshold : undefined
      return { ...full, context: { ...context, real: breakdown.rawMaxTokens, ...(compactAt === undefined ? {} : { compactAt }) } }
    },
    agents: () => $.agent.list(),
  }
}

const ioOf = (r: Reach): Io => r

// The usage with its summary breakdown, or nothing when the app cannot give it (the plain read is then used)
async function summaryOf($: EngineInterface): Promise<Awaited<ReturnType<EngineInterface['session']['usage']>> | undefined> {
  try {
    const full = await $.session.usage({ breakdown: 'summary' })
    return full
  } catch {
    return undefined
  }
}

// Whether this start is the plugin's own, in an app that went on: it was updated, or switched off and on. The app has a cheap time for a chat
// only once it got a reply since the app opened it, so a chat that has one at its start was not opened just now. An older app never has one
async function wentOn($: EngineInterface): Promise<boolean> {
  try {
    return (await $.session.usage()).promptCache !== undefined
  } catch {
    return false
  }
}

const lookOf = (own: Own): Look => ({ expanded: own.view.expanded, open: own.view.open, shut: own.view.shut })

// A group's open or shut choice holds while the group stays as it was: once a quiet group needs the person, or the other way,
// the choice is dropped. A need that was not there when the person closed the group opens it too, so a new need always shows open
function forgetFlipped(own: Own, sheet: Sheet): void {
  for (const f of Object.values(sheet.folds)) {
    if (f.quiet) own.view.shut.delete(f.id)
    else own.view.open.delete(f.id)
    const known = own.known.get(f.id)
    if (own.view.shut.has(f.id) && known !== undefined && f.calls.some(c => !known.has(c))) {
      own.view.shut.delete(f.id)
      f.open = true
    }
  }
}

async function fresh($: EngineInterface, own: Own, seen: boolean): Promise<Model> {
  own.model = await look(reach($), zoneOfComputer(), NOT_CLOUD, own.mem, seen)
  return own.model
}

// Redraw only when the drawn words changed, and not more than ten times a second. A change that comes too soon is delayed, never dropped.
async function redraw($: EngineInterface, own: Own, force = false): Promise<void> {
  if (own.model === undefined) return
  const sheet: Sheet = buildSheet(own.model, lookOf(own))
  forgetFlipped(own, sheet)
  const sig = JSON.stringify(sheet)
  if (sig === own.drawn) return
  const at = await $.clock.now()
  // A clock that was set back would make the last draw lie ahead: such a wait is never longer than the gap
  const wait = at < own.drawnAt ? 0 : REDRAW_GAP_MS - (at - own.drawnAt)
  if (!force && wait > 0) {
    if (own.later === undefined) {
      const later = $.clock.after(wait, () => {
        own.later = undefined
        void redraw($, own)
      })
      own.later = later
    }
    return
  }
  own.later?.cancel()
  own.later = undefined
  own.drawn = sig
  own.drawnAt = at
  own.ownDraw = true
  await $.ui.invalidate('ui.render')
}

// What tells progress: the chat's size and each helper's own signs
const progressOf = (own: Own): string => JSON.stringify([own.model?.chat.tokens, [...(own.mem.helpers?.values() ?? [])].map(h => h.sig)])

// Writes what a session's start or a turn's start or end has to say to the row. A write that fails stays owed, and the next look tries it again
async function payOwed($: EngineInterface, own: Own): Promise<void> {
  const r = reach($)
  if (own.came !== undefined) {
    const had = parseRow(own.id, await r.get(ROW_PREFIX + own.id))
    // Its helpers ended with it, so their count goes, and so does a wait the row still held: the look that follows writes the one the app says now
    const start: Partial<Row> = { title: own.came, done: undefined, total: undefined, needs: undefined, needsAt: undefined }
    if (own.owed?.state === undefined) {
      // A chat opened again keeps the state it was left in; one left in the middle of a turn was stopped.
      // A start in the middle of a turn (the plugin was updated or switched on again) leaves it working: a turn runs, or with a resting state kept only helpers
      const working = own.busy || (!isBad(had) && had.state === 'working' && (await wentOn($)))
      own.rest = isBad(had) ? 'new' : had.state !== 'working' ? had.state : working ? had.rest ?? 'waiting' : 'waiting'
      own.busy ||= working && !isBad(had) && had.rest === undefined
      Object.assign(start, { state: working ? 'working' : own.rest, rest: working && !isBad(had) ? had.rest : undefined })
      own.shared = working ? '' : IDLE_SHARE
    }
    own.owed = { ...start, ...own.owed }
    delete own.came
  }
  const owed = own.owed
  // After /clear the new chat takes the old one's name, and then the old row goes
  const first = [...own.cleared].pop()
  const had = first === undefined ? undefined : parseRow(first, await r.get(ROW_PREFIX + first))
  if (owed !== undefined) {
    await writeRow(ioOf(r), own.id, owed, await r.now(), had === undefined || isBad(had) ? onlyFolder() : had.title)
    if (own.owed === owed) delete own.owed
  }
  for (const id of own.cleared) {
    await r.del(ROW_PREFIX + id)
    own.cleared.delete(id)
  }
}

// Other windows read this session's row, so its Working state and its steps are written there, only when they change.
// A long turn that got further since the last mark moves the row's time now and then, so it never passes for one with no change
async function share($: EngineInterface, own: Own): Promise<void> {
  await payOwed($, own)
  const m = own.model
  // A session that waits on the person is in the middle of something, whatever else is known of it
  const need = own.needs
  // With the helper list unread nothing is said of helpers; a turn or a wait is still written, and the count the row has stays
  if (m === undefined || (m.helpers === undefined && !own.busy && need === undefined)) return
  const blind = m.helpers === undefined
  const working = own.busy || (m.helpers ?? 0) > 0 || need !== undefined
  // A turn that runs or a wait that goes on is activity: such a session is never forgotten as idle
  if (own.busy || need !== undefined) own.activeAt = m.now
  const until = own.mem.cheapUntil
  const sig = JSON.stringify([working, blind ? 'unread' : m.stepCounts, working ? undefined : until, need?.kind, need?.at])
  const now = progressOf(own)
  const moved = working && now !== own.progress.sig && Math.abs(m.now - own.progress.at) >= TOUCH_MS
  // While it waits, its row is written again now and then: a row that goes on saying so with no session behind it would call for nobody
  const beat = need !== undefined && Math.abs(m.now - own.beatAt) >= NEED_TOUCH_MS
  const lost = working && m.sessionsRead && m.selfRow === undefined  // its row was dropped
  if (sig === own.shared && !moved && !beat && !lost) return
  const r = reach($)
  await shareRow(ioOf(r), own.id, { working, turn: own.busy, counts: m.stepCounts, keepCounts: blind, moved: moved || beat, cheapUntil: until, needs: need }, own.rest, await r.now(), own.title ?? onlyFolder())
  // The wait may have begun or ended while this was written: then the row is written again at the next look, never left as it is
  own.shared = own.needs?.kind === need?.kind && own.needs?.at === need?.at ? sig : ''
  if (moved) own.progress = { sig: now, at: m.now }
  if (need !== undefined) own.beatAt = m.now
}

// The chat was cleared: the old one's timer and row end, since nothing goes on in it, and the pane shows the new one at once.
// What was known of the limits holds for the new chat too, being the same login; what was known of the old chat does not
async function goOn($: EngineInterface, old: Own, id: string): Promise<void> {
  old.timer?.cancel()
  old.timer = undefined
  old.later?.cancel()
  owns.delete(old.id)
  const own = ownOf(id)
  if (own.started) return
  own.started = true
  const { givenAt, five, said, usageAt, answered, lookedAt } = old.mem
  // The new chat may have been drawn already, before this: what it did not learn then still comes from the old one
  const known = (m: Memory): Memory => Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined))
  own.mem = { ...known({ givenAt, five, said, usageAt, answered, lookedAt } as Memory), ...known(own.mem) }
  own.view = old.view
  if (old.title !== undefined) own.title = old.title
  own.cleared = new Set([...old.cleared, old.id])
  if (!own.busy && own.rest === 'new') own.owed ??= { state: 'new' }  // unless it had a turn already, which wrote its own state
  await wake($, own)
  await tick($, own)
}

// The timer's look. It never rests: a pane left open, or a computer that slept, would otherwise go on showing old figures as they were.
// After /clear the chat goes on under a new id, and no session start says so: the new one is taken on here
async function tick($: EngineInterface, own: Own, seen = false): Promise<void> {
  try {
    const id = await $.session.id()
    if (id !== own.id) {
      await goOn($, own, id)
      return
    }
    await fresh($, own, seen)
    // What the others read is written apart: a store that takes no writes never keeps the pane from showing new figures
    await share($, own).catch(() => undefined)
    await redraw($, own)
  } catch {
    // a failed look leaves what is drawn as it is; the next look tries again
  }
}

// This session is in use: note it, and run its timer if it had stopped
async function wake($: EngineInterface, own: Own): Promise<void> {
  const now = await $.clock.now()
  own.activeAt = now
  if (own.timer !== undefined) return
  forgetIdle(owns, now, ROW_KEEP_MS)
  const timer = $.clock.every(LOOK_MS, () => void tick($, own))
  own.timer = timer
}

// The person looks: the pane is drawn or the command typed. This is the only thing besides a session start that moves the look time.
async function glance($: EngineInterface, own: Own): Promise<void> {
  try {
    await wake($, own)
    const had = own.mem.welcome
    await markLook(ioOf(reach($)), own.mem)
    if (own.model !== undefined && own.mem.welcome !== had) own.model = { ...own.model, welcome: own.mem.welcome?.w }
  } catch {
    // a failed look leaves the pane as it is
  }
}

// The session ends: it was closed or archived, or the app quits. Nothing goes on in it from now, so the turn, the helpers or the wait
// it was in the middle of are over for the other windows, which would else go on saying so until its row grew old: the work was cut
// short, which a row says as Stopped. A row that says nothing of the kind is left as it is, and its time with it
async function endOf($: EngineInterface, id: string): Promise<void> {
  const own = owns.get(id)
  if (own === undefined) return
  own.timer?.cancel()
  own.timer = undefined
  own.later?.cancel()
  own.busy = false
  delete own.needs
  delete own.turnAt
  own.rest = ENDED
  own.shared = ''
  await payOwed($, own).catch(() => undefined)
  const r = reach($)
  await shareRow(ioOf(r), id, { working: false, counts: undefined, keepCounts: true }, ENDED, await r.now())
}

// What the app says a session waits on the person for, as the row says it. One it does not name here waits for "you".
// An open dialog is the person's own doing, in that chat: it calls for nobody
const NEED_OF: Record<string, Need> = { 'permission prompt': 'ok', 'sandbox request': 'ok', 'worker request': 'ok', 'input needed': 'answer' }
const OWN_DIALOG = 'dialog open'  // The app's word for a dialog the person opened
const CLEARED = 'clear'  // The app's reason for a session that ends because its chat was cleared: the chat goes on under a new id
const ENDED: RowState = 'waiting'  // What a row says of work that was cut short by its session's end: Stopped

// How a turn ended, as the row's state. A question or a permission that waits on the person is not a turn's end: the app says it apart.
const STATE_OF: Record<string, RowState> = { answer: 'done', aborted: 'waiting', refusal: 'waiting', error: 'failed' }
const REPLIED = new Set(['answer', 'refusal'])  // The turns that always had a reply. One that was stopped or failed had one only when the app counted its use

export const register: Register = on => {
  on('session.start', { cwd: /(?<vaken4>)/ }, async ($, e, next) => {
    try {
      const r = reach($)
      const id = await r.sessionId()
      const own = ownOf(id)
      own.started = true
      own.came = own.title = titleOf(e.cwd)
      folders.add(own.came)
      // A store that fails now never keeps the pane away: what it should hold is written at a later look
      await removeOldKeys(ioOf(r)).catch(() => undefined)
      await payOwed($, own).catch(() => undefined)
      await $.command.register({ name: 'vaken', description: W.commandDescription, immediate: true })
      own.timer?.cancel()
      own.timer = undefined
      await wake($, own)
      // Look before the pane opens, so its first draw has the real figures and never a moment of empty ones
      await tick($, own, true)
      await $.ui.open({ id: PANE, title: PANE_TITLE, closeOnEscape: true, rows: PANE_ROWS })
    } catch {
      // the pane is optional: a failure shows less and never breaks the session
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', { turnId: /(?<vaken4>)/ }, async ($, e, next) => {
    try {
      if (e.agentId === undefined) {
        const r = reach($)
        const now = await r.now()
        const id = await r.sessionId()
        const own = ownOf(id)
        own.busy = true
        own.turnAt = now
        own.progress = { sig: progressOf(own), at: now }
        own.shared = ''
        await wake($, own)
        own.owed = { ...own.owed, state: 'working', rest: undefined }
        await payOwed($, own)
      }
    } catch {
      // the row is a convenience: a failure to write it never touches the turn
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', { turnId: /(?<vaken4>)/ }, async ($, e, next) => {
    try {
      if (e.agentId === undefined) {
        const r = reach($)
        const now = await r.now()
        const state = (Object.hasOwn(STATE_OF, e.reason) ? STATE_OF[e.reason] : undefined) ?? 'waiting'
        const id = await r.sessionId()
        const own = ownOf(id)
        // A turn that was stopped or failed had its last reply at some time in it: its start is the one time that is surely not later
        const replied = REPLIED.has(e.reason) ? now : e.usage !== undefined && (own.turnAt ?? Infinity) <= now ? own.turnAt : undefined  // one that lies ahead is from before the clock was set back
        own.rest = state
        own.busy = false
        delete own.turnAt
        if (replied !== undefined) {
          own.mem.replied = true  // the look this turn ends with reads the chat's size after the reply
          own.mem.repliedAt = replied
          own.mem.heard = replied  // and the limits the reply came with
        }
        if (e.usage !== undefined) own.mem.answered = true  // a reply came, though nothing dates it when the turn began before this window
        own.shared = ''  // the turn's state replaced the row's, so the next look writes the helpers' again
        await wake($, own)
        own.owed = { ...own.owed, state, rest: undefined, ...(replied === undefined ? {} : { lastReplyAt: replied, cheapUntil: undefined }) }
        await payOwed($, own).catch(() => undefined)
        await tick($, own)
      }
    } catch {
      // the row is a convenience: a failure to write it never touches the turn
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // The app says when the session waits on the person, and when it no longer does. Only that is taken from it: what it does otherwise the turns say
  on('session.state', { status: /(?<vaken4>)/ }, async ($, e, next) => {
    try {
      const r = reach($)
      const now = await r.now()
      const own = ownOf(await r.sessionId())
      const named = e.waitingFor !== undefined && Object.hasOwn(NEED_OF, e.waitingFor) ? NEED_OF[e.waitingFor] : undefined
      const kind: Need | undefined = e.status !== 'waiting' || e.waitingFor === OWN_DIALOG ? undefined : named ?? 'you'
      if (kind !== own.needs?.kind) {
        if (kind === undefined) delete own.needs
        else own.needs = { kind, at: now }
        // Said before the session's start (a plugin loaded anew in the middle of a wait), it is only kept: the start's own look writes it,
        // once the start has read what the row was left with
        if (own.started) {
          await wake($, own)
          await tick($, own)
        }
      }
    } catch {
      // the row is a convenience: a failure to write it never touches the session
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // The app says when the session ends. A cleared chat goes on under a new id, which the next look takes on
  on('session.end', { reason: /(?<vaken4>)/ }, async ($, e, next) => {
    try {
      if (e.reason !== CLEARED) await endOf($, e.sessionId)
    } catch {
      // the row is a convenience: a failure to write it never touches the session's end
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: COMMAND }, async $ => {
    // A failed read answers with a plain line: the command never ends in an error
    try {
      const id = await $.session.id()
      const own = ownOf(id)
      await glance($, own)
      const m = own.model === undefined || Math.abs((await $.clock.now()) - own.model.now) > 2 * LOOK_MS ? await fresh($, own, true) : own.model
      // For the person alone: without this the answer, with its folder names, would go to Claude with the next message
      return { text: textOf(buildSheet(m, lookOf(own))), isTextDisplayOnly: true }
    } catch {
      return { text: W.commandFailed, isTextDisplayOnly: true }
    }
  })

  on('ui.render', { component: 'Pane', requestId: /^vaken$/ }, async ($, e) => {
    // A draw that fails shows one plain line instead of a broken pane
    try {
      const now = await $.clock.now()
      const id = await $.session.id()
      const own = ownOf(id)
      own.activeAt = now  // a pane that is drawn is on screen, so its session is never forgotten
      // A draw the pane asked for itself (a countdown, another session's row) is not a look; any other draw is
      // (a flag left by a draw the app never made, the pane being shut, lapses after a moment)
      const ownDraw = own.ownDraw && Math.abs(now - own.drawnAt) < OWN_DRAW_MS
      own.ownDraw = false
      if (!ownDraw) await glance($, own)
      // A draw that comes before any look, or after the timer rested (a pane left open), looks first, so it never shows old rows; only a failed look draws the empty state
      if (own.model === undefined || Math.abs(now - own.model.now) > 2 * LOOK_MS) await fresh($, own, false).catch(() => undefined)
      const m = own.model ?? buildModel({ now, self: '', zone: zoneOfComputer(), cloud: NOT_CLOUD, usage: undefined, usageAt: undefined, rows: [], rowsRead: false, agents: undefined, welcome: undefined })
      const sheet = buildSheet(m, lookOf(own))
      forgetFlipped(own, sheet)
      const resolved = $.ui.resolve(e)
      const { Box, Text, Button } = resolved
      // A terminal has no drawings: it gets the same facts as text
      if (e.surface === 'terminal' || !('Svg' in resolved)) return <Box key="text"><Text>{textOf(sheet)}</Text></Box>
      const act: Actions = {
        fill: async text => {
          // A double click adds the ask once
          const at = await $.clock.now()
          if (own.asked?.text === text && Math.abs(at - own.asked.at) < PRESS_AGAIN_MS) return
          own.asked = { text, at }
          // Added after what the person has typed, never over it: a press must not wipe a draft
          await $.prompt.fill({ text, mode: 'append' })
        },
        toggle: id => {
          void glance($, own)
          if (own.view.open.has(id)) own.view.open.delete(id)
          else own.view.open.add(id)
          void redraw($, own, true)
        },
        fold: (id, open) => {
          void glance($, own)
          if (open) {
            own.view.open.delete(id)
            own.view.shut.add(id)
            own.known.set(id, new Set(Object.values(sheet.folds).find(f => f.id === id)?.calls))
          } else {
            own.view.shut.delete(id)
            own.view.open.add(id)
          }
          void redraw($, own, true)
        },
        more: () => {
          void glance($, own)
          own.view.expanded = !own.view.expanded
          void redraw($, own, true)
        },
      }
      return drawSheet({ Box, Text, Button, Svg: resolved.Svg }, sheet, act, true, e.props.bodyColumns)
    } catch {
      const { Box, Text } = $.ui.resolve(e)
      return <Box key="bad"><Text>{W.failedPart}</Text></Box>
    }
  })
}
