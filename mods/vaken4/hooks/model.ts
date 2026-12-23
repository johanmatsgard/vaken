// The one model. A pure function turns what the engine said (usage, store rows, the agent list, the clock) into every fact the pane shows,
// each with its age and a flag for "not reported". Every group of the pane reads this and nothing else.
import type { Zone } from './format'
import { forecastOf, inWindow, weekForecastOf } from './history'
import type { Forecast, Sample } from './history'
import { QUIET_SESSION_MS, COMPACT_TOKENS, FIVE_WINDOW_MS, GROWTH_MIN_STEPS, REPLIES_SHOW_MAX, HIGH_PCT, FORECAST_FIVE_LOOK_MS, FORECAST_FIVE_SPAN_MS, FORECAST_WEEK_LOOK_MS, FORECAST_WEEK_SPAN_MS, MINUTE_MS, ONE_HUNDRED, WEEK_WINDOW_MS, STALE_MS, FIGURE_OLD_MS, QUIET_HELPER_MS, LOOK_MS, cacheState, cheapState, loginOf } from './rules'
import type { CacheState, Login } from './rules'
import { isBad, needOf } from './store'
import type { BadRow, Row, RowState, Welcome } from './store'

export type RateLimit = { kind: string; percentUsed: number; resetsAt?: string }
// real: the window the app measures this chat against (its Context figure), which can be smaller than the model's own window
// compactAt: the token count at which the app compacts on its own, absent when that is off or unknown
// promptCache: until when the app keeps the chat cheap to answer, and for how long after each request; absent before the first one, and in an older app
export type PromptCache = { expiresAt?: number; ttl: '5m' | '1h' }
export type UsageIn = { startedAt: number; context: { tokens?: number; window: number; percent?: number; real?: number; compactAt?: number }; rateLimits: RateLimit[]; promptCache?: PromptCache }
// changedAt: when this window last saw the helper's status, tokens or progress words change (kept in memory only); the engine gives no progress time of its own
// lastRequest: its last request that was answered, so the limits held are at least as new
export type AgentIn = { status: string; description?: string; id?: string; tokenCount?: number; label?: string; lastRequest?: { at: number }; changedAt?: number }
// The helper of this chat that has been quiet longest, and how many more are quiet too
export type QuietHelper = { ms: number; task: string; more: number }

// The helper agents counted as steps; one that failed or was stopped is not one
const COUNTED = ['completed', 'running', 'pending', 'waiting', 'idle']

// Replies left before the app compacts on its own: the room to its compact point over the average rise of the last replies.
// Needs a steady rise of a few replies; with less than one rise of room it says 1, since the next may be the one; many left say nothing.
export function repliesLeft(growth: readonly number[], tokens: number | undefined, compactAt: number | undefined): number | undefined {
  if (tokens === undefined || compactAt === undefined || growth.length < GROWTH_MIN_STEPS + 1) return undefined
  const first = growth[0] as number
  const last = growth[growth.length - 1] as number
  const step = (last - first) / (growth.length - 1)
  const room = compactAt - tokens
  if (step <= 0 || room <= 0) return undefined
  const n = Math.max(1, Math.floor(room / step))
  return n <= REPLIES_SHOW_MAX ? n : undefined
}

export type Facts = {
  now: number
  self: string
  zone: Zone
  cloud: boolean
  usage: UsageIn | undefined  // undefined when the call failed
  usageAt: number | undefined  // when the usage was read
  rows: ReadonlyArray<Row | BadRow>
  rowsRead?: boolean  // false when vaken's own store could not be read: the list is unknown, not empty
  agents: readonly AgentIn[] | undefined  // undefined when the call failed
  welcome: Welcome | undefined
  history?: readonly Sample[]  // The short usage history, when it could be read
  heard?: boolean  // This chat had a reply since vaken started with it, so limits the app does not give are limits it does not have
  repliedAt?: number | undefined  // When this chat last had a reply, as this window remembers it; its stored row says it otherwise
  givenAt?: number | undefined  // When the app gave the limit figures held, the one date of them all, undefined when nothing tells; the last reply when a caller leaves it out
  cheapUntil?: number | undefined  // Until when the app says a reply is cheap, held over a restart by the row; unknown, the last reply and the login's rule stand in
  cheapLong?: boolean  // The app said the cheap time is an hour
  slept?: number  // How long nothing ran before this look, when the computer slept: no session could write to its row in that time
  growth?: readonly number[]  // This chat's tokens after each of its last replies, oldest first
}

export type Limit = { id: string; model?: string; percent: number | undefined; resetsAt: number | undefined; readAt?: number; kept?: true; undated?: true; endedAt?: number }  // kept: taken from the history, given to some chat on this computer; readAt: an older kept figure, shown with its age; endedAt: its window ended then, so its share is gone; undated: nothing tells when the app gave it

export type Chat = {
  reported: boolean
  tokens: number | undefined
  window: number | undefined
  percent: number | undefined
  big: boolean
  near: boolean  // Past the compact point in tokens, whatever the window
  high: boolean  // The share of the window used is high: the figure itself is near the top
  cache: CacheState
  login: Login
  long: boolean  // The cheap time is an hour, so its last minutes are worth a warning
  fresh: boolean  // true until the chat has had a reply
  used: boolean  // The chat has had a reply, so a cheap time that is not known is known after the next one
  compactAt: number | undefined  // The token count the app compacts at on its own
  replies: number | undefined  // Replies left before that, at the pace of the last few; said only when few are left
}

export type Credits = { kind: 'hidden' } | { kind: 'not-reported' } | { kind: 'percent'; percent: number; readAt?: number; undated?: true }

export type Model = {
  now: number
  self: string
  zone: Zone
  ageMs: number | undefined  // how old the usage figures are
  stale: boolean
  chat: Chat
  limits: { reported: boolean; five: Limit | undefined; week: Limit | undefined; models: Limit[]; credits: Credits; forecastFive: Forecast | undefined; forecastWeek: Forecast | undefined }
  quietHelper: QuietHelper | undefined
  sessions: Array<Row | BadRow>
  sessionsRead: boolean  // false when the store could not be read, so an empty list is never said to be empty
  slept: number  // How long the computer slept before this look: rows are that much older than their sessions made them
  selfRow: Row | undefined
  helpers: number | undefined
  stepCounts: { done: number; total: number } | undefined
  welcome: Welcome | undefined
}

const pct = (n: number): number => Math.round(Math.min(Math.max(n, 0), ONE_HUNDRED))
const MODEL_KIND = /^seven_day_(.+)$/  // A weekly limit of one model: the model's name follows

// A model name from a limit's kind: "opus" becomes "Opus", "sonnet_4" becomes "Sonnet 4"
const modelName = (raw: string): string =>
  raw.replace(/[_-]+/g, ' ').trim().replace(/^./, c => c.toUpperCase())

// The app gives a session new limits only with a reply, so a quiet one keeps the figure of a window that has ended: that share is no longer true
export const isOver = (l: RateLimit, now: number): boolean => Date.parse(l.resetsAt ?? '') <= now

function limitOf(l: RateLimit | undefined, id: string, now: number, model?: string): Limit | undefined {
  if (l === undefined) return undefined
  const at = l.resetsAt === undefined ? NaN : Date.parse(l.resetsAt)
  // Only a real 100% is full: 99.5 rounds to 100 but is still not reached
  const shown = Number.isFinite(l.percentUsed) ? (l.percentUsed < ONE_HUNDRED ? Math.min(pct(l.percentUsed), ONE_HUNDRED - 1) : pct(l.percentUsed)) : undefined
  if (isOver(l, now)) return { id, percent: undefined, resetsAt: undefined, endedAt: at, ...(model === undefined ? {} : { model }) }
  const out: Limit = { id, percent: shown, resetsAt: Number.isFinite(at) ? at : undefined }
  if (model !== undefined) out.model = model
  return out
}

export function buildModel(f: Facts): Model {
  const { now } = f
  const limits = f.usage?.rateLimits ?? []
  const selfRow = f.rows.find((r): r is Row => !isBad(r) && r.id === f.self)
  const lastReply = f.repliedAt ?? selfRow?.lastReplyAt
  const repliedAt = (lastReply ?? 0) > now + LOOK_MS ? undefined : lastReply  // one that lies ahead is from before the clock was set back
  const ctx = f.usage?.context
  const tokens = ctx?.tokens
  const real = ctx?.real !== undefined && ctx.real > 0 ? ctx.real : undefined
  const window = real ?? ctx?.window
  const percent = real !== undefined && tokens !== undefined ? pct((tokens / real) * ONE_HUNDRED) : Number.isFinite(ctx?.percent) ? pct(ctx?.percent as number) : tokens !== undefined && window !== undefined && window > 0 ? pct((tokens / window) * ONE_HUNDRED) : undefined
  const reported = f.usage !== undefined && percent !== undefined
  const big = tokens !== undefined && tokens >= COMPACT_TOKENS
  const ageMs = f.usageAt === undefined ? undefined : Math.max(0, now - f.usageAt)

  const models = limits
    .map(l => ({ l, m: MODEL_KIND.exec(l.kind) }))
    .filter((x): x is { l: RateLimit; m: RegExpExecArray } => x.m !== null)
    .map(x => limitOf(x.l, x.l.kind, now, modelName(x.m[1] ?? '')))
    .filter((x): x is Limit => x !== undefined)
  const spend = limits.find(l => l.kind === 'spend_limit')
  const credits: Credits = f.usage === undefined ? { kind: 'not-reported' } : spend === undefined ? { kind: 'hidden' } : Number.isFinite(spend.percentUsed) && !isOver(spend, now) ? { kind: 'percent', percent: limitOf(spend, spend.kind, now)?.percent ?? 0 } : { kind: 'not-reported' }

  // This chat's own row is shown live: helper agents at work make it working, whatever the last reply said
  const helpers = f.agents === undefined ? undefined : f.agents.filter(a => a.status === 'running' || a.status === 'pending').length
  const live: Row | undefined = selfRow === undefined ? undefined : helpers !== undefined && helpers > 0 ? { ...selfRow, state: 'working' as RowState } : selfRow

  const rows = f.rows.map(r => (live !== undefined && r.id === live.id ? live : r))
  // A session that waits on the person comes first, then one that was stopped or failed, then one that may be stuck; then the latest first
  const calls = (r: Row) => (needOf(r, now, f.slept) !== undefined ? 0 : r.state === 'waiting' || r.state === 'failed' ? 1 : r.state === 'working' && now - r.at >= QUIET_SESSION_MS ? 2 : 3)
  const sessions = rows.filter(r => r.id !== f.self).sort((a, b) => (isBad(a) || isBad(b) ? 0 : calls(a) - calls(b) || b.at - a.at))

  const steps = (f.agents ?? []).filter(a => COUNTED.includes(a.status))
  const stepCounts = steps.length === 0 ? undefined : { done: steps.filter(a => a.status === 'completed').length, total: steps.length }

  const five = limitOf(limits.find(l => l.kind === 'five_hour'), 'five_hour', now)
  const week = limitOf(limits.find(l => l.kind === 'seven_day'), 'seven_day', now)
  const fresh = f.usage !== undefined && ageMs !== undefined && ageMs <= STALE_MS
  const history = f.history ?? []
  // A chat that had a reply and got no limit at all has none (an API key): another login's figures are not its own
  const stands = f.usage !== undefined && !(f.heard === true && !limits.some(l => l.kind === 'five_hour' || l.kind === 'seven_day'))
  // The app often leaves the 5-hour figure out: the last one it gave stands in while its window runs, marked with when it was read
  const kept = five?.percent === undefined && stands ? [...history].reverse().find(s => s.five !== undefined && s.fiveEnds !== undefined && s.fiveEnds * MINUTE_MS > now && s.at >= (five?.endedAt ?? -Infinity)) : undefined
  // The app gives new limit figures only with a reply, so a figure is as new as the later of the time the look dates it
  // and the newest time a session wrote that share in the shared history; a figure older than FIGURE_OLD_MS says its age,
  // and any figure does while the app's figures cannot be read.
  // A model's own week and Extra usage are in no history: the look's date is all they have.
  const replyAt = repliedAt === undefined || f.usageAt === undefined ? repliedAt : Math.min(repliedAt, f.usageAt)
  const ownAt = 'givenAt' in f ? f.givenAt : replyAt
  const dateOf = (asOf: number | undefined): { readAt?: number; undated?: true } => (asOf === undefined || asOf > now + LOOK_MS ? { undated: true } : !fresh || now - asOf > FIGURE_OLD_MS ? { readAt: asOf } : {})
  const aged = (l: Limit | undefined, kind: 'five' | 'week', windowMs: number): Limit | undefined => {
    if (l?.percent === undefined || l.readAt !== undefined) return l
    const ends = l.resetsAt
    const seen = [...history].reverse().find(s => (ends === undefined || inWindow(s, kind, ends, windowMs)) && s.at <= now && s[kind] !== undefined && pct(s[kind] as number) === l.percent)?.at
    return { ...l, ...dateOf(ownAt === undefined ? seen : Math.max(ownAt, seen ?? -Infinity)) }
  }
  const old = (l: Limit): Limit => (l.percent === undefined ? l : { ...l, ...dateOf(ownAt) })
  const fiveShown: Limit | undefined = kept === undefined ? aged(five, 'five', FIVE_WINDOW_MS) : { id: 'five_hour', percent: pct(kept.five as number), resetsAt: (kept.fiveEnds as number) * MINUTE_MS, readAt: kept.at, kept: true }
  const forecastFive = fresh ? forecastOf(history, 'five', now, five?.percent, five?.resetsAt, FORECAST_FIVE_LOOK_MS, FORECAST_FIVE_SPAN_MS) : undefined
  // The week's run-out takes the share as the app gives it, before rounding: a rounded share would make it jump at each step
  const weekRaw = limits.find(l => l.kind === 'seven_day' && !isOver(l, now))?.percentUsed
  const weekShare = week?.percent === undefined || weekRaw === undefined || !Number.isFinite(weekRaw) ? week?.percent : Math.min(Math.max(weekRaw, 0), ONE_HUNDRED)
  // A chat with no reply since the app started gets no weekly figure: the newest one any session wrote stands in, with its age,
  // unless the week ended since (the reading knows when it ends). The history keeps a day, so it is never older than that
  const endOf = (s: Sample): number | undefined => (s.ends === undefined ? undefined : s.ends * MINUTE_MS)
  const ended = (s: Sample): boolean => s.at < (endOf(s) ?? -Infinity) && now >= (endOf(s) as number)
  const keptWeek = week?.percent === undefined && stands ? [...history].reverse().find(s => s.week !== undefined && s.at <= now && s.at >= (week?.endedAt ?? -Infinity) && !ended(s)) : undefined
  const keptEnd = keptWeek === undefined ? undefined : endOf(keptWeek)
  const weekShown: Limit | undefined = keptWeek === undefined ? aged(week, 'week', WEEK_WINDOW_MS) : { id: 'seven_day', percent: pct(keptWeek.week as number), resetsAt: keptEnd !== undefined && keptEnd > now ? keptEnd : undefined, readAt: keptWeek.at, kept: true }
  const quiet = (f.agents ?? []).filter(a => (a.status === 'running' || a.status === 'pending') && a.changedAt !== undefined && now - a.changedAt >= QUIET_HELPER_MS).sort((a, b) => (a.changedAt as number) - (b.changedAt as number))
  const first = quiet[0]
  const quietHelper: QuietHelper | undefined = first === undefined ? undefined : { ms: now - (first.changedAt as number), task: first.description ?? '', more: quiet.length - 1 }
  const forecastWeek = fresh ? weekForecastOf(history, now, weekShare, week?.resetsAt, WEEK_WINDOW_MS, FORECAST_WEEK_LOOK_MS, FORECAST_WEEK_SPAN_MS) : undefined

  // The cache rule follows the limits as shown, the kept ones too. With no limits and no reply yet nothing tells a plan from an API key
  const ruled = [
    ...limits.filter(l => !(kept !== undefined && l.kind === 'five_hour') && !(keptWeek !== undefined && l.kind === 'seven_day')).map(l => (isOver(l, now) ? { ...l, percentUsed: 0 } : l)),
    ...(kept === undefined ? [] : [{ kind: 'five_hour', percentUsed: kept.five as number }]),
    ...(keptWeek === undefined ? [] : [{ kind: 'seven_day', percentUsed: keptWeek.week as number }]),
  ]
  const login: Login = !f.cloud && ruled.length === 0 && f.heard !== true ? 'unknown' : loginOf(ruled, f.cloud)

  const cheapUntil = f.cheapUntil ?? selfRow?.cheapUntil
  const unused = repliedAt === undefined && cheapUntil === undefined && (tokens ?? 0) === 0

  return {
    now,
    self: f.self,
    zone: f.zone,
    ageMs,
    stale: ageMs !== undefined && ageMs > STALE_MS,
    chat: {
      reported,
      tokens,
      window,
      percent,
      big,
      near: big,
      high: percent !== undefined && percent >= HIGH_PCT,
      cache: f.usage === undefined ? { kind: 'unknown' } : cheapUntil !== undefined ? cheapState(cheapUntil, now) : cacheState(login, repliedAt, now),
      login,
      long: f.cheapLong ?? login === 'plan',
      fresh: unused,
      used: !unused,
      compactAt: ctx?.compactAt,
      replies: repliesLeft(f.growth ?? [], tokens, ctx?.compactAt),
    },
    limits: {
      reported: f.usage !== undefined,
      five: fiveShown,
      week: weekShown,
      models: models.map(old),
      credits: credits.kind === 'percent' ? { ...credits, ...dateOf(ownAt) } : credits,
      forecastFive,
      forecastWeek,
    },
    quietHelper,
    sessions,
    sessionsRead: f.rowsRead !== false,
    slept: f.slept ?? 0,
    selfRow: live,
    helpers,
    stepCounts,
    welcome: f.welcome,
  }
}
