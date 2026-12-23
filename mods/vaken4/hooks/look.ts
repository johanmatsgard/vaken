// One look: read what the engine says, keep the last good figures, settle the welcome back, and build the model.
import type { Zone } from './format'
import { USE_KEY, endsOf, freshestShare, loadHistory, ofAccount, parseHistory, recordUse } from './history'
import { buildModel, isOver } from './model'
import type { AgentIn, Model, PromptCache, UsageIn } from './model'
import type { Sample } from './history'
import { AFTER_SLEEP_MS, AWAY_MS, ASLEEP_MS, FIVE_WINDOW_MS, GROWTH_KEEP, HIGH_PCT, LOOK_MS, MINUTE_MS, ONE_HUNDRED, PLAN_CACHE_MIN, REAL_WINDOW_MS, SHORT_CACHE_MIN, WEEK_WINDOW_MS, WELCOME_KEEP_MS } from './rules'
import { LOOK_KEY, claimWelcome, dropOldClaims, isBad, loadRows, welcomeOf } from './store'
import type { Io, Row, Welcome } from './store'

// The reach a look needs: the store and clock, and the two reads the entry file makes from the engine
export type Reach = Io & {
  usage: (window: boolean) => Promise<UsageIn>  // window: also read the chat's real window (a local estimate, so not at every look)
  agents: () => Promise<AgentIn[]>
}

// What this window remembers between looks
// repliedAt: when this chat last had a reply, held here too, so a store that fails or drops the row loses nothing
// beganAt: this window's first look
// heard: when a reply came whose limits are not read yet; answered: such limits were read, so limits the app leaves out are limits the chat does not have
// givenAt: when the app gave the limits held, with a reply to this chat or to a helper: the one date of them all; said: the limits at the last look
// five: the last reading that held a 5-hour figure, since the app often leaves it out and the history keeps only some readings
// redated: the time of the last read of the figures was dropped after the clock was set back, and they were not read again yet
// helpersAt: when the helper list was last read; tickedAt: this window's last look of any kind, so a long gap is seen as the computer's sleep
// cheapUntil: until when the app says a reply to this chat is cheap (0: nothing is kept ready); cheapLong: for an hour after each request, not five minutes
// replied: a reply ended since the last look, so the next reading is a step in this chat's growth; compactAt is read with the real window
// realFor: the model's own window when the real one was read, so a switch of model is seen
export type Memory = { usage?: UsageIn; usageAt?: number; real?: number; realAt?: number; realFor?: number; compactAt?: number; welcome?: { w: Welcome; until: number }; lookedAt?: number; replied?: boolean; repliedAt?: number; beganAt?: number; heard?: number; answered?: boolean; givenAt?: number; five?: Sample; cheapUntil?: number; cheapLong?: boolean; said?: Said; growth?: number[]; helpers?: Map<string, HelperSeen>; helpersAt?: number; tickedAt?: number; slept?: number; sleptUntil?: number; redated?: boolean }

const DATES = ['usageAt', 'realAt', 'lookedAt', 'beganAt', 'repliedAt', 'heard', 'givenAt', 'helpersAt', 'tickedAt'] as const  // What of it is a time that was

// What was last seen of one helper agent: a fingerprint of its status, tokens and progress words (a count, never the words), and when it last changed.
// Kept in memory only, so no task name or progress word is ever stored.
export type HelperSeen = { sig: string; at: number; tokens: number }

const attempt = async <T>(read: () => Promise<T>): Promise<T | undefined> => {
  try {
    return await read()
  } catch {
    return undefined
  }
}

// The engine gives a helper agent no progress time, so a change in what it shows is the sign of progress: its status, its token count or its progress words.
// Each helper gets the time this window last saw it change; one seen for the first time counts from now, so the quiet time is never more than was watched.
export function trackHelpers(seen: Map<string, HelperSeen> | undefined, agents: readonly AgentIn[], now: number): { agents: AgentIn[]; seen: Map<string, HelperSeen> } {
  const kept = new Map<string, HelperSeen>()
  const out = agents.map((a, i) => {
    const key = a.id ?? `#${i}`
    const sig = `${a.status}|${a.tokenCount ?? ''}|${a.label?.length ?? ''}`
    const had = seen?.get(key)
    const at = had !== undefined && had.sig === sig ? had.at : now
    kept.set(key, { sig, at, tokens: a.tokenCount ?? 0 })
    return { ...a, changedAt: at }
  })
  return { agents: out, seen: kept }
}

// The 5-hour limit was running low at the last look and its window has started again since: the break gave it back
export function limitReset(history: readonly Sample[] | undefined, lastLook: number, usage: UsageIn | undefined): boolean {
  const at = Date.parse(usage?.rateLimits.find(l => l.kind === 'five_hour')?.resetsAt ?? '')
  if (!Number.isFinite(at) || at - FIVE_WINDOW_MS <= lastLook) return false
  const before = [...(history ?? [])].reverse().find(s => s.at <= lastLook && s.five !== undefined)
  // One that had ended by that look was seen to be over already
  return before?.fiveEnds !== undefined && before.fiveEnds * MINUTE_MS > lastLook && (before.five as number) >= HIGH_PCT
}

const weekEndsOf = (usage: UsageIn | undefined): number | undefined => endsOf(usage?.rateLimits.find(l => l.kind === 'seven_day')?.resetsAt)

// The two limits as the app gave them, to see a change: the share and the window's end in whole minutes
export type Said = { five?: string; week?: string }
function saidOf(usage: UsageIn): Said {
  const one = (kind: string): string | undefined => {
    const l = usage.rateLimits.find(x => x.kind === kind)
    return l === undefined || !Number.isFinite(l.percentUsed) ? undefined : `${l.percentUsed}|${endsOf(l.resetsAt) ?? ''}`
  }
  const five = one('five_hour')
  const week = one('seven_day')
  return { ...(five === undefined ? {} : { five }), ...(week === undefined ? {} : { week }) }
}

// The app gives new limits only with a reply: they are new when one came, or when a figure is not what the last look saw.
// A figure that went away is no news. New figures are dated by the reply they came with; one that only shows as a change came some time
// since the look before, so it counts from that look. At the first look of all only this chat's last reply can date them
const latest = (...at: (number | undefined)[]): number | undefined => {
  const known = at.filter((t): t is number => t !== undefined)
  return known.length === 0 ? undefined : Math.max(...known)
}

// When this chat's last request went out, from the app's own cheap time: the limits it holds came with its answer, so they are at least that new
const cheapFor = (c: PromptCache): number => (c.ttl === '1h' ? PLAN_CACHE_MIN : SHORT_CACHE_MIN) * MINUTE_MS
const askedAt = (usage: UsageIn): number | undefined => (usage.promptCache?.expiresAt === undefined ? undefined : usage.promptCache.expiresAt - cheapFor(usage.promptCache))

// `dated`: the look before this one has a time that still stands; after the clock was set back it has none, and a change seen now came at a time nothing tells
function hear(mem: Memory, usage: UsageIn, now: number, helpers: (number | undefined)[], dated = true): void {
  const said = saidOf(usage)
  const was = mem.said
  const changed = was !== undefined && ((said.five !== undefined && said.five !== was.five) || (said.week !== undefined && said.week !== was.week))
  const asked = askedAt(usage)
  mem.givenAt = latest(mem.givenAt, ...(asked === undefined ? [mem.repliedAt, mem.heard] : asked > now + LOOK_MS ? [] : [asked]), ...helpers, changed && dated ? mem.usageAt : undefined)
  // A request of this chat or a helper that went out since this window's first look was answered here too, in the middle of a turn
  if (mem.heard !== undefined || ((asked ?? 0) > (mem.beganAt ?? Infinity) || helpers.some(t => (t ?? 0) > (mem.beganAt ?? Infinity)))) mem.answered = true
  delete mem.heard
  mem.said = said
  if (usage.promptCache !== undefined) {
    mem.cheapUntil = usage.promptCache.expiresAt ?? 0
    mem.cheapLong = usage.promptCache.ttl === '1h'
  }
}

// A real look: the person opened the pane or asked for the text. It settles the welcome back and moves the look time; nothing else does.
async function settle(r: Io, mem: Memory, now: number, self: string, rows: Awaited<ReturnType<typeof loadRows>>, history: readonly Sample[] | undefined, slept = 0): Promise<void> {
  const last = await attempt(async () => r.get(LOOK_KEY))
  if (typeof last === 'number' && now - last >= AWAY_MS && (await claimWelcome(r, last, self))) {
    const w = welcomeOf(rows, last, now, slept)
    mem.welcome = { w: limitReset(history, last, mem.usage) ? { ...w, reset: true } : w, until: now + WELCOME_KEEP_MS }
  }
  await r.set(LOOK_KEY, now)
  await dropOldClaims(r, now)
  mem.lookedAt = now
}

// The plugin runs as long as the app does and can see many sessions. A session's state is forgotten, and its timer stopped,
// once nothing happened in it for longer than its store row is kept
export function forgetIdle<T extends { activeAt: number; timer: { cancel: () => void } | undefined }>(owns: Map<string, T>, now: number, keepMs: number): void {
  for (const [id, own] of owns) {
    if (now - own.activeAt <= keepMs) continue
    own.timer?.cancel()
    owns.delete(id)
  }
}

// The pane looks every half minute while the app runs, so a much longer gap since its last look means the computer slept: no session
// wrote to its row in that time. The look that sees the gap, and those in the moment after it, allow for it.
// A moment that lies far ahead is from before the clock was set back, and allows for nothing
const sleptOf = (mem: Memory, now: number): number => (mem.sleptUntil !== undefined && now < mem.sleptUntil && mem.sleptUntil - now <= AFTER_SLEEP_MS ? mem.slept ?? 0 : 0)
function noteSleep(mem: Memory, now: number): void {
  const gap = mem.tickedAt === undefined ? 0 : now - mem.tickedAt
  if (gap >= ASLEEP_MS) {
    mem.slept = gap
    mem.sleptUntil = now + AFTER_SLEEP_MS
  }
  mem.tickedAt = now
}

// The pane was drawn or the command typed: a real look, at most once in a look interval
export async function markLook(r: Io, mem: Memory): Promise<void> {
  const now = await r.now()
  if (mem.lookedAt !== undefined && Math.abs(now - mem.lookedAt) < LOOK_MS) return
  noteSleep(mem, now)
  await settle(r, mem, now, await r.sessionId(), await loadRows(r, now), await attempt(async () => ofAccount(await loadHistory(r, now), weekEndsOf(mem.usage))), sleptOf(mem, now))
}

// `seen` is false for the timer's own look: it reads and builds the model but leaves the look time and the welcome back alone
export async function look(r: Reach, zone: Zone, cloud: boolean, mem: Memory, seen = true): Promise<Model> {
  const now = await r.now()
  const self = await r.sessionId()
  // A date that lies ahead is one from before the clock was set back: it says nothing any more
  for (const key of DATES) if ((mem[key] ?? 0) > now + LOOK_MS) delete mem[key]
  noteSleep(mem, now)
  const slept = sleptOf(mem, now)
  // The time of the last look that read the figures was dropped as one that lies ahead: until they are read again, what changed
  // since then cannot be dated by it
  if (mem.usage !== undefined && mem.usageAt === undefined) mem.redated = true
  const dated = mem.redated !== true
  if (mem.usage !== undefined) mem.usageAt ??= now
  const past = (t: number | undefined): number | undefined => (t !== undefined && t <= now + LOOK_MS ? t : undefined)
  mem.beganAt ??= now
  let ask = mem.realAt === undefined || now - mem.realAt >= REAL_WINDOW_MS
  let read = await attempt(() => r.usage(ask))
  // The model was switched: the real window and the compact point read before are the old model's
  if (read !== undefined && mem.realFor !== undefined && read.context.window !== mem.realFor) {
    for (const key of ['real', 'compactAt', 'realAt', 'realFor'] as const) delete mem[key]
    if (!ask) {
      ask = true
      read = (await attempt(() => r.usage(true))) ?? read
    }
  }
  if (ask && read?.context.real !== undefined) {
    mem.real = read.context.real
    mem.compactAt = read.context.compactAt
    mem.realAt = now
    mem.realFor = read.context.window
  }
  const sized = read === undefined || mem.real === undefined ? read : { ...read, context: { ...read.context, real: mem.real, ...(mem.compactAt === undefined ? {} : { compactAt: mem.compactAt }) } }
  // A store that cannot be read gives no list, never an empty one; the welcome back waits for a list it can read
  const listedRows = await attempt(() => loadRows(r, now))
  const rows = listedRows ?? []
  const mine = rows.find((x): x is Row => !isBad(x) && x.id === self)
  mem.repliedAt = latest(mem.repliedAt, past(mine?.lastReplyAt))
  const listed = await attempt(r.agents)
  // A helper list that could not be read leaves what was seen as it was, so a failed read never restarts a quiet time
  const before = mem.helpers
  const agents = listed === undefined ? undefined : trackHelpers(before, listed, now)
  if (read !== undefined) {
    // A helper at work gets replies too: the app says when it last asked. Where it does not, one that used more tokens since the last look got one since then
    const moved = agents?.agents.some((a, i) => a.lastRequest === undefined && (a.tokenCount ?? 0) > (before?.get(a.id ?? `#${i}`)?.tokens ?? 0)) === true
    hear(mem, read, now, [...(agents?.agents.map(a => past(a.lastRequest?.at)) ?? []), moved ? mem.helpersAt : undefined], dated)
    delete mem.redated
  }
  if (agents !== undefined) {
    mem.helpers = agents.seen
    mem.helpersAt = now
  }
  // A look that cannot read the figures goes on with the account of the last one that could
  const ends = weekEndsOf(read ?? mem.usage)
  // A quiet session's limits are as old as its last reply: take the newest share any session of this account wrote in the same window
  const stored = sized === undefined ? undefined : await attempt(async () => ({ raw: await r.get(USE_KEY) }))
  const shared = stored === undefined ? undefined : ofAccount(parseHistory(stored.raw, now), ends)
  const usage = sized === undefined || shared === undefined ? sized : { ...sized, rateLimits: sized.rateLimits.map(lim => {
    const win = lim.kind === 'five_hour' ? FIVE_WINDOW_MS : lim.kind === 'seven_day' ? WEEK_WINDOW_MS : undefined
    if (win === undefined || !Number.isFinite(lim.percentUsed)) return lim
    const pct = freshestShare(shared, lim.kind === 'five_hour' ? 'five' : 'week', lim.percentUsed, mem.givenAt, Date.parse(lim.resetsAt ?? ''), win)
    return pct === lim.percentUsed ? lim : { ...lim, percentUsed: pct as number }
  }) }
  // After a reply the chat's size is one step of its growth; a fall is a compaction, and the steps start again
  const tokens = usage?.context.tokens
  if (mem.replied === true && tokens !== undefined) {
    const kept = mem.growth ?? []
    mem.growth = kept.length > 0 && tokens < (kept[kept.length - 1] as number) ? [tokens] : [...kept, tokens].slice(-GROWTH_KEEP)
    mem.replied = false
  }
  if (usage !== undefined) {
    mem.usage = usage
    mem.usageAt = now
  }
  const found = (kind: string, from: UsageIn | undefined): number | undefined => {
    const l = from?.rateLimits.find(x => x.kind === kind)
    // Only a real 100% is written as 100: the other sessions would say the limit is reached.
    // A share of a window that has ended is never written: the others would take it for the newest share of the new one
    return l !== undefined && Number.isFinite(l.percentUsed) && !isOver(l, now) ? (l.percentUsed < ONE_HUNDRED ? Math.min(Math.round(l.percentUsed), ONE_HUNDRED - 1) : ONE_HUNDRED) : undefined
  }
  // Only what the app gave this session is written, dated when it gave it: a share taken from the history is never written back as a new one
  const five = found('five_hour', read)
  const own = found('seven_day', read)
  const fiveEnds = endsOf(read?.rateLimits.find(l => l.kind === 'five_hour')?.resetsAt)
  const reading: Partial<Sample> = mem.givenAt === undefined ? {} : { at: mem.givenAt, ...(five === undefined ? {} : { five }), ...(own === undefined ? {} : { week: own }), ...(ends === undefined ? {} : { ends }), ...(fiveEnds === undefined ? {} : { fiveEnds }) }
  const history = await attempt(async () => ofAccount(usage === undefined ? await loadHistory(r, now) : await recordUse(r, now, reading, stored), ends))
  if (reading.at !== undefined && reading.five !== undefined) mem.five = { ...reading, at: reading.at }
  const known = history === undefined || five !== undefined || mem.five === undefined || mem.five.at > now ? history : ofAccount([...history, mem.five].sort((a, b) => a.at - b.at), ends)

  // A store that takes no writes leaves the look time for the next look, and the figures still show
  if (seen && listedRows !== undefined) await attempt(() => settle(r, mem, now, self, rows, history, slept))
  if (mem.welcome !== undefined && now > mem.welcome.until) delete mem.welcome

  return buildModel({ now, self, zone, cloud, usage: mem.usage, usageAt: mem.usageAt, rows, rowsRead: listedRows !== undefined, agents: agents?.agents, welcome: mem.welcome?.w, heard: mem.answered === true, repliedAt: mem.repliedAt, givenAt: mem.givenAt, cheapUntil: mem.cheapUntil, slept, ...(mem.cheapLong === undefined ? {} : { cheapLong: mem.cheapLong }), ...(known === undefined ? {} : { history: known }), ...(mem.growth === undefined ? {} : { growth: mem.growth }) })
}
