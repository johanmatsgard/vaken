// The sheet: the model turned into the exact words and flags the pane draws. Plain data, no engine. The pane and the /vaken text both read it.
import { clockTime, dayPart, dayTime, isToday, spanWords, agoWords, shortAgo } from './format'
import type { Forecast } from './history'
import type { Limit, Model } from './model'
import { COLD_SOON_MIN, FORECAST_NEAR_MS, FULL_PCT, HELPER_TASK_CUTS, HIGH_PCT, ONE_HUNDRED, QUIET_SESSION_MS, SESSIONS_SHOWN } from './rules'
import { isBad, needOf } from './store'
import type { BadRow, Need, Row, RowState } from './store'
import { W } from './words'

export type Tone = 'normal' | 'warn'
export type Mark = 'new' | 'working' | 'waiting' | 'done' | 'failed' | 'needs'

// A flat fact: its words, an optional bar. `short`: shorter words for the same value, the longest first, for a pane with no room for it;
// `detail`: what takes the figure's place under the pointer
export type Line = { slot: string; label: string; value: string; short?: string[]; detail?: string; what: string; tone: Tone; bar?: number }
export type Press = { slot: string; button: string; name: string; says: string; fill: string }
// A worktree folder's name without the six-character code the app adds at its end ("tidy-notes-1c413a" reads "tidy-notes");
// a code holds both letters and digits, so a date or a number at the end ("report-202412") stays
export const plainName = (t: string): string => t.replace(/-(?=\d*[a-f])(?=[a-f]*\d)[0-9a-f]{6}$/, '') || t
export type SessionLine = { slot: string; id: string; title: string; right: string; what: string; mark: Mark; open: boolean; note: string; bad: boolean }
// A group's fold: quiet when nothing in it needs the person; a quiet group shows its heading and summary only, until the
// person opens it. A group that needs the person starts open. `id` is the press that opens and closes it.
// `age` follows the summary when its figure is old; it is drawn apart, so a narrow pane cuts the words and never the age.
// `calls` names each thing in it that needs the person, so a new one opens a group they closed.
export type Fold = { id: string; quiet: boolean; open: boolean; summary: string; age?: string; calls: string[] }
export type Sheet = {
  welcome: string | undefined
  welcomeWhat: string
  chat: Line[]
  presses: Press[]
  limits: Line[] | undefined
  sessions: { label: string; lines: SessionLine[]; more: string | undefined; empty: string | undefined }
  folds: { chat: Fold; limits: Fold; sessions: Fold }
}

// What the person has opened or asked to see; the model knows nothing of it
export type Look = { expanded: boolean; open: ReadonlySet<string>; shut?: ReadonlySet<string> }  // `shut`: groups that need the person, closed by the person

const MARK_OF: Record<RowState, Mark> = { new: 'new', working: 'working', waiting: 'waiting', done: 'done', failed: 'failed' }
export const MARK_WORD: Record<Mark, string> = { new: W.markNew, working: W.markWorking, waiting: W.markWaiting, done: W.markDone, failed: W.markFailed, needs: W.markNeeds }
const NEED_NOTE: Record<Need, string> = { ok: W.w8NoteOk, answer: W.w8NoteAnswer, you: W.w8NoteYou }

// A part that throws shows its fallback and the rest still draws
const safe = <T>(make: () => T, fallback: T): T => {
  try {
    return make()
  } catch {
    return fallback
  }
}

// A figure that is stale says its age; a missing one says so
function aged(m: Model, words: string): string {
  return m.stale && m.ageMs !== undefined ? W.stale(words, agoWords(m.ageMs)) : words
}

// The hover answer ends with the age of the figures it explains, so it never says fresh while they are stale
function readNote(m: Model): string {
  if (m.ageMs === undefined) return `${W.notReported}.`
  return m.stale ? W.readStale(agoWords(m.ageMs)) : W.readFresh
}

// How old a limit figure itself is: the app gives limits only with a reply, so a look just now can read an old figure
type Dated = { readAt?: number; undated?: true; kept?: true }
const givenNote = (m: Model, l: Dated): string =>
  l.undated === true ? W.givenUnknown : l.readAt !== undefined ? (l.kept === true ? W.givenKept : W.givenOld)(agoWords(m.now - l.readAt)) : m.stale ? readNote(m) : W.givenFresh
// The short age after a closed line, nothing when the figure is new
const foldAgeOf = (m: Model, l: Dated): string | undefined =>
  l.undated === true ? W.foldAgeUnknown : l.readAt !== undefined ? W.foldAge(shortAgo(m.now - l.readAt)) : m.stale && m.ageMs !== undefined ? W.foldAge(shortAgo(m.ageMs)) : undefined
// A share whose age is said beside it, or is not known
const oldWords = (m: Model, l: Dated, p: number): string | undefined =>
  l.undated === true ? W.w4Unknown(p) : l.readAt !== undefined ? W.w4Old(p, agoWords(m.now - l.readAt)) : undefined

// The same in a narrow pane
const oldShort = (m: Model, l: Dated, p: number): string[] =>
  l.undated === true ? [W.w4UnknownShort(p)] : l.readAt !== undefined ? [W.w4Old(p, shortAgo(m.now - l.readAt))] : m.stale && m.ageMs !== undefined ? [W.w4Old(p, shortAgo(m.ageMs))] : []

function limitLine(m: Model, slot: string, label: string, said: string, l: Limit | undefined): Line {
  const resets = l?.resetsAt === undefined ? '' : ` ${W.resets(dayTime(l.resetsAt, m.now, m.zone))}.`
  const what = `${said}${resets} ${m.ageMs !== undefined && l?.percent !== undefined ? givenNote(m, l) : readNote(m)}`
  if (l?.endedAt !== undefined) return { slot, label, value: W.wasReset(dayTime(l.endedAt, m.now, m.zone)), short: [W.wasResetShort(dayTime(l.endedAt, m.now, m.zone))], what, tone: 'normal' }
  if (l === undefined || l.percent === undefined) return { slot, label, value: W.notReported, what, tone: 'normal' }
  // Inside a window that still runs a share does not fall on its own: an old high one still needs the person, and a reached limit stays reached
  const runs = l.resetsAt !== undefined && l.resetsAt > m.now
  // The 5-hour window ends within hours: its clock time alone is plain, also past midnight
  const ends = l.resetsAt === undefined ? {} : { detail: W.resets(slot === 'five' ? clockTime(l.resetsAt, m.zone) : dayTime(l.resetsAt, m.now, m.zone)) }
  const old = oldWords(m, l, l.percent)
  if (old !== undefined && !(runs && l.percent >= FULL_PCT)) return { slot, label, value: old, short: oldShort(m, l, l.percent), ...ends, what, tone: runs && l.percent >= HIGH_PCT && !m.stale ? 'warn' : 'normal', bar: l.percent }
  const reset = l.resetsAt === undefined ? undefined : dayTime(l.resetsAt, m.now, m.zone)
  const full = l.percent >= FULL_PCT
  const high = l.percent >= HIGH_PCT
  const words = full && reset !== undefined ? W.reached(reset) : high ? W.low(l.percent) : W.used(l.percent)
  const base = { slot, label, ...ends, what, bar: l.percent, ...(full && reset !== undefined ? { short: [W.reachedShort] } : {}) }
  return m.stale ? { ...base, value: aged(m, words), short: oldShort(m, l, l.percent), tone: 'normal' } : { ...base, value: words, tone: high ? 'warn' : 'normal' }
}

function chatLines(m: Model): Line[] {
  const c = m.chat
  const sizeWords = !c.reported || c.percent === undefined ? W.notReported : c.replies !== undefined ? W.w2Replies(c.percent, c.replies) : c.near ? W.w2Near(c.percent) : W.w2Full(c.percent)
  const size: Line = {
    slot: 'size',
    label: W.w2Label,
    value: c.reported ? aged(m, sizeWords) : sizeWords,
    ...(c.reported && c.tokens !== undefined && c.window !== undefined ? { detail: W.w2Size(c.tokens, c.window) } : {}),
    what: `${W.w2What} ${readNote(m)}`,
    tone: c.high && c.reported && !m.stale ? 'warn' : 'normal',
  }
  if (c.reported && c.percent !== undefined) size.bar = c.percent
  const cacheWords = c.cache.kind === 'warm' ? W.w3Left(c.cache.minutes) : c.cache.kind === 'cold' ? W.w3Cold : c.used ? W.w3Used : W.w3Unknown
  // A big chat on a plan about to go cold is worth a reply now: the row turns amber in its last minutes, and the group opens
  const soon = c.cache.kind === 'warm' && c.cache.minutes <= COLD_SOON_MIN && c.near && c.long && !m.stale
  // With an API key there is no plan limit to save
  const cost = c.login !== 'plan' ? {} : c.cache.kind === 'warm' ? { detail: W.w3Less } : c.cache.kind === 'cold' ? { detail: W.w3More } : {}
  const cheap: Line = { slot: 'cheap', label: W.w3Label, value: cacheWords, ...cost, what: W.w3What, tone: soon ? 'warn' : 'normal' }
  const out = [size, cheap]
  const q = m.quietHelper
  if (q !== undefined) {
    const [value = '', ...short] = HELPER_TASK_CUTS.map(most => W.helperValue(q.task, q.more, most))
    out.push({ slot: 'helper', label: W.helperLabel(shortAgo(q.ms)), value, short, what: W.helperWhat, tone: 'warn' })
  }
  return out
}

function pressesOf(m: Model): Press[] {
  const c = m.chat
  const out: Press[] = []
  // The face says "big enough to compact" from the compact point, so the Compact press shows from there too, once the cheap time is over
  if ((c.near || c.high) && c.cache.kind === 'cold') out.push({ slot: 'p2', button: W.p2Button, name: W.p2Name, says: W.p2Says, fill: W.p2Fill })
  if (c.high) out.push({ slot: 'p5', button: W.p5Button, name: W.p5Name, says: W.p5Says, fill: W.p5Fill })
  if (c.fresh && !c.high) out.push({ slot: 'p3', button: W.p3Button, name: W.p3Name, says: W.p3Says, fill: W.p3Fill })
  return out
}

// Whether a limit's row says its run-out; one it does not say never holds the group open either
const saysRunOut = (m: Model, l: Limit | undefined, f: Forecast | undefined): boolean =>
  f !== undefined && l?.percent !== undefined && l.readAt === undefined && l.undated === undefined && !m.stale && l.percent < FULL_PCT

// A limit's run-out joins its own row: the value gains "runs out ~" and the time, /vaken gains the estimate's basis.
// A stale, old or reached figure keeps its own words, since a pace from old readings says nothing.
function withRunOut(m: Model, line: Line, l: Limit | undefined, f: Forecast | undefined, week: boolean): Line {
  if (f === undefined || l?.percent === undefined || !saysRunOut(m, l, f)) return line
  const d = dayPart(f.at, m.now, m.zone)
  // A week's run-out in the small hours after midnight belongs to tonight: a bare time there would read as earlier today
  const when = !week || isToday(f.at, m.now, m.zone) ? clockTime(f.at, m.zone) : d.day !== undefined ? W.dayAndPart(d.day, d.part) : W.tonight
  const brief = !week || isToday(f.at, m.now, m.zone) || d.day === undefined ? when : d.day
  const short = [...(brief === when ? [] : [W.out(l.percent, brief)]), W.outAlone(brief)]
  const basis = f.sinceStart === true ? W.forecastWeekBasis(spanWords(f.spanMs)) : W.forecastBasis(spanWords(f.spanMs), f.readings)
  const near = f.at - m.now <= FORECAST_NEAR_MS
  return { ...line, value: W.out(l.percent, when), short, what: `${line.what} ${week ? W.w13What : W.w12What} ${basis}.`, tone: near || l.percent >= HIGH_PCT ? 'warn' : 'normal' }
}

function limitLines(m: Model): Line[] | undefined {
  if (!m.limits.reported) return undefined
  const lines = [
    withRunOut(m, limitLine(m, 'five', W.w4Label, W.w4What, m.limits.five), m.limits.five, m.limits.forecastFive, false),
    withRunOut(m, limitLine(m, 'week', W.w5Label, W.w5What, m.limits.week), m.limits.week, m.limits.forecastWeek, true),
    // A model's own weekly limit shows only when it matters: running low, or tighter than the whole week
    ...m.limits.models.filter(l => l.percent !== undefined && (l.percent >= HIGH_PCT || l.percent >= (m.limits.week?.percent ?? ONE_HUNDRED))).map(l => limitLine(m, l.id, W.w6Label(l.model ?? l.id), W.w6What, l)),
  ]
  const cr = m.limits.credits
  if (cr.kind === 'percent') {
    // As the limits: from HIGH_PCT it says what is left, in amber; all spent it says so plainly
    const high = cr.percent >= HIGH_PCT
    const words = oldWords(m, cr, cr.percent) ?? aged(m, high && cr.percent < FULL_PCT ? W.low(cr.percent) : W.used(cr.percent))
    lines.push({ slot: 'credits', label: W.w7Label, value: words, short: oldShort(m, cr, cr.percent), what: `${W.w7What} ${givenNote(m, cr)}`, tone: high && !m.stale ? 'warn' : 'normal', bar: cr.percent })
  }
  else if (cr.kind === 'not-reported') lines.push({ slot: 'credits', label: W.w7Label, value: W.notReported, what: `${W.w7What} ${readNote(m)}`, tone: 'normal' })
  return lines
}

// A session shown as Working whose stored row has not changed for a long while: it may be stuck, so it counts as needing a look
export const isQuiet = (m: Model, r: Row | BadRow): boolean => !isBad(r) && r.state === 'working' && m.now - r.at >= QUIET_SESSION_MS
// A session that waits on the person now
export const isNeed = (m: Model, r: Row | BadRow): boolean => needOf(r, m.now, m.slept) !== undefined

// A row's name as the pane shows it: never an id
const titleOf = (r: Row): string => (r.title.trim() === '' || /^local_/.test(r.title) || r.title === r.id ? W.w8Untitled : plainName(r.title))

function sessionLine(m: Model, r: Row | BadRow, look: Look): SessionLine {
  return safe((): SessionLine => {
    if (isBad(r)) return { slot: `s-${r.id}`, id: r.id, title: W.failedPart, right: '', what: '', mark: 'waiting', open: false, note: '', bad: true }
    // A session that waits on the person says that and for how long, whatever its helpers count: it is the one thing to act on
    const need = needOf(r, m.now, m.slept)
    if (need !== undefined) {
      const said = W.w8For(W.markNeeds, agoWords(m.now - need.since))
      return { slot: `s-${r.id}`, id: r.id, title: titleOf(r), right: W.w8For(W.markNeeds, shortAgo(m.now - need.since)), what: `${said}. ${NEED_NOTE[need.kind]}. ${W.w8NeedsWhat}. ${W.w8What}`, mark: 'needs', open: look.open.has(r.id), note: W.w8Note(NEED_NOTE[need.kind]), bad: false }
    }
    const counted = r.total !== undefined && r.done !== undefined
    // A session with helper agents has started: it never shows the empty New ring
    const mark = counted && r.state === 'new' ? 'working' : MARK_OF[r.state]
    // A session that waits or failed says for how long, so the one that has waited longest is plain at a glance
    const right = counted ? W.w8Count(r.done as number, r.total as number) : mark === 'waiting' || mark === 'failed' ? W.w8For(MARK_WORD[mark], shortAgo(m.now - r.since)) : MARK_WORD[mark]
    // The description says in full what the short marks say
    const quiet = mark === 'working' && isQuiet(m, r) ? shortAgo(m.now - r.at) : undefined
    const said = counted ? W.w8CountWords(r.done as number, r.total as number) : mark === 'waiting' || mark === 'failed' ? W.w8For(MARK_WORD[mark], agoWords(m.now - r.since)) : MARK_WORD[mark]
    const at = dayTime(r.at, m.now, m.zone)
    const means = quiet !== undefined ? W.w8NoteStuck(at) : mark === 'waiting' && !counted ? W.w8NoteStopped : W.w8NoteSince(at)
    const note = W.w8Note(counted ? `${said}. ${means}` : means)
    const shown = quiet === undefined ? right : counted ? W.w8QuietCount(right, quiet) : W.w8Quiet(quiet)
    return { slot: `s-${r.id}`, id: r.id, title: titleOf(r), right: shown, what: `${quiet === undefined ? said : `${said}. ${W.w8QuietWhat}`}. ${W.w8Hover(dayTime(r.at, m.now, m.zone))}. ${W.w8What}`, mark, open: look.open.has(r.id), note, bad: false }
  }, { slot: `s-${r.id}`, id: r.id, title: W.failedPart, right: '', what: '', mark: 'waiting', open: false, note: '', bad: true })
}

// A quiet group starts closed and one that needs the person starts open; either opens and closes by its heading
const fold = (look: Look, id: string, quiet: boolean, summary: string, calls: string[] = [], age?: string): Fold => ({ id, quiet, calls, ...(age === undefined ? {} : { age }), open: quiet ? look.open.has(id) : !(look.shut?.has(id) ?? false), summary })

// The limits summary: the tightest limit's share, in the words its open row has: used, or what is left once it runs low. The 5-hour
// limit needs no name; the week, a model's own week and Extra usage (these two only once they run low) say theirs
function limitsSummary(m: Model): { words: string; age?: string } {
  // An old figure says its age here too: closed, this line is all the person sees of it
  const said = (name: string, p: number, l: Dated | undefined) => {
    const age = foldAgeOf(m, l ?? {})
    if (age !== undefined) return { words: W.foldOld(p), age }
    return { words: p >= HIGH_PCT ? W.foldLeft(name, Math.max(0, ONE_HUNDRED - p)) : W.foldUsed(name, p) }
  }
  const five = m.limits.five?.percent
  const week = m.limits.week?.percent
  const extra = m.limits.credits.kind === 'percent' ? [{ name: W.w7Short, used: m.limits.credits.percent, of: m.limits.credits as Dated }] : []
  const low = [...m.limits.models.map(l => ({ name: l.model ?? l.id, used: l.percent ?? 0, of: l as Dated })), ...extra].filter(x => x.used >= HIGH_PCT).sort((a, b) => b.used - a.used)[0]
  if (low !== undefined && low.used > Math.max(five ?? 0, week ?? 0)) return said(low.name, low.used, low.of)
  // No figure from the app is not calm, it is unknown: say so rather than All quiet
  if (five === undefined && week === undefined) return { words: W.notReported }
  return week !== undefined && (five === undefined || week > five) ? said(W.foldWeek, week, m.limits.week) : said('', five as number, m.limits.five)
}

// The sessions summary counts every session of the group, not only the rows drawn: what needs the person first, then what works
function sessionsSummary(m: Model): string {
  // Closed by the person: an unread list is not calm, it is unknown, and an empty one has nothing to be quiet
  if (!m.sessionsRead) return W.notReported
  if (m.sessions.length === 0) return W.foldNone
  const count = (state: Row['state']) => m.sessions.filter(r => !isBad(r) && r.state === state).length
  const failed = count('failed')
  const waiting = count('waiting')
  const still = m.sessions.filter(r => isQuiet(m, r)).length
  const asking = m.sessions.filter(r => isNeed(m, r)).length
  // The two that matter most: three would be cut beside the heading in the narrowest pane
  const needs = [...(asking > 0 ? [W.foldNeeds(asking)] : []), ...(failed > 0 ? [W.foldFailed(failed)] : []), ...(waiting > 0 ? [W.foldStopped(waiting)] : []), ...(still > 0 ? [W.foldStill(still)] : [])]
  if (needs.length > 0) return needs.slice(0, 2).join(W.foldJoin)
  const working = count('working')
  return working > 0 ? W.foldSessions(working) : W.foldQuiet
}

function welcomeWords(m: Model): string | undefined {
  const w = m.welcome
  if (w === undefined) return undefined
  const parts: string[] = []
  if ((w.needs ?? 0) > 0) parts.push(W.w11Needs(w.needs as number))
  if (w.finished > 0) parts.push(W.w11Finished(w.finished))
  if (w.failed > 0) parts.push(W.w11Failed(w.failed))
  if (w.reset === true) parts.push(W.w11Reset)
  return W.w11Back(spanWords(w.span), dayTime(w.since, m.now, m.zone), parts.length === 0 ? W.w11Nothing : parts.join(', '))
}

export function buildSheet(m: Model, look: Look): Sheet {
  // A session that waits for the person or failed is never hidden behind Show more: it joins the first few
  const calls = (r: Row | BadRow) => isBad(r) || r.state === 'waiting' || r.state === 'failed' || isQuiet(m, r) || isNeed(m, r)
  const few = [...m.sessions.slice(0, SESSIONS_SHOWN), ...m.sessions.slice(SESSIONS_SHOWN).filter(calls)]
  const shown = look.expanded ? m.sessions : few
  const lines = shown.map(r => sessionLine(m, r, look))
  // Two worktrees of one name keep their codes, or their rows could not be told apart
  const names = m.sessions.flatMap(r => (isBad(r) ? [] : [plainName(r.title)]))
  const tellApart = (line: SessionLine | undefined, r: Row | BadRow): void => {
    if (line !== undefined && !isBad(r) && line.title === plainName(r.title) && names.filter(n => n === line.title).length > 1) line.title = r.title
  }
  shown.forEach((r, i) => tellApart(lines[i], r))
  const chat = safe(() => chatLines(m), [])
  const presses = safe(() => pressesOf(m), [])
  const limits = safe(() => limitLines(m), undefined)
  // A group needs the person when a figure is marked, a run-out is predicted, a press is offered, or a session waits for them or failed
  const calm = (ls: Line[]) => ls.every(l => l.tone !== 'warn')
  const needs = m.sessions.some(calls)
  const c = m.chat
  const amber = (ls: Line[]) => ls.filter(l => l.tone === 'warn').map(l => l.slot)
  const outs = [...(saysRunOut(m, m.limits.five, m.limits.forecastFive) ? ['five'] : []), ...(saysRunOut(m, m.limits.week, m.limits.forecastWeek) ? ['week'] : [])]
  // A session that waits again is a new need, so the time it began is part of its name
  const callers = m.sessions.filter(calls).map(r => (isBad(r) ? r.id : `${r.id} ${r.state} ${r.since}${isNeed(m, r) ? ` ${r.needsAt}` : ''}`))
  const tight = safe(() => limitsSummary(m), { words: W.notReported })
  const folds = safe(() => ({
    chat: fold(look, 'g-chat', calm(chat) && presses.length === 0, c.reported && c.percent !== undefined ? W.foldChat(c.percent) : W.notReported, [...amber(chat), ...presses.map(p => p.slot)], c.reported ? foldAgeOf(m, {}) : undefined),
    // A predicted run-out comes before the reset by its rule, so it needs the person even while hours away: the group stays open
    limits: fold(look, 'g-limits', calm(limits ?? []) && outs.length === 0, tight.words, [...new Set([...amber(limits ?? []), ...outs])], tight.age),
    // With no other session the group stays open, so its own line says so instead of a quiet that hides it
    sessions: fold(look, 'g-sessions', !needs && m.sessions.length > 0, sessionsSummary(m), callers),
  }), {
    chat: fold(look, 'g-chat', false, W.foldQuiet),
    limits: fold(look, 'g-limits', false, W.foldQuiet),
    sessions: fold(look, 'g-sessions', false, W.foldQuiet),
  })
  return {
    welcome: safe(() => welcomeWords(m), undefined),
    welcomeWhat: W.w11What,
    chat,
    presses,
    limits,
    sessions: {
      label: m.sessionsRead ? W.groupSessions(m.sessions.length) : W.groupSessionsUnread,
      lines,
      // Offered only when it shows or hides a row: the rows past the first few may all be drawn already
      more: m.sessions.length > few.length ? (look.expanded ? W.w10Less : W.w10More) : undefined,
      empty: !m.sessionsRead ? W.w8Unread : m.sessions.length === 0 ? W.w8Empty : undefined,
    },
    folds,
  }
}
