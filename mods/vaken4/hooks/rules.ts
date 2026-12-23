// The numbers and rules the pane follows, in one place. Times are milliseconds; sizes are tokens.
export const SECOND_MS = 1000  // One second
export const MINUTE_MS = 60 * SECOND_MS  // One minute
export const HOUR_MS = 60 * MINUTE_MS  // One hour
export const DAY_MS = 24 * HOUR_MS  // One day: a longer span is said in days and hours
export const LOOK_MS = 30 * SECOND_MS  // How often the pane looks again
export const TOUCH_MS = 5 * MINUTE_MS  // The least time between two marks of progress a working session writes to its row
export const NEED_TOUCH_MS = 2 * MINUTE_MS  // How often a session that waits on the person writes to its row again, so the others see that it still does
export const NEED_ALIVE_MS = 5 * MINUTE_MS  // A row that says it waits on the person and was not written for this long no longer does: its session was closed
export const ASLEEP_MS = 2 * MINUTE_MS  // A gap this long between two looks of one window means the computer slept
export const AFTER_SLEEP_MS = LOOK_MS  // For this long after it woke, a row may be older by the sleep: every session has looked, and written, by then
export const STALE_MS = 30 * SECOND_MS  // A figure older than this says its age
export const FIGURE_OLD_MS = 5 * MINUTE_MS  // A limit figure the app last gave longer ago than this says its age on its row, and its run-out is left out
export const REAL_WINDOW_MS = 5 * MINUTE_MS  // How long the chat's real window, once read, is used before it is read again (a change of the model's own window reads it again at once)
export const FIVE_WINDOW_MS = 5 * HOUR_MS  // The 5-hour limit's window: a kept figure older than this has reset and is not shown
export const AWAY_MS = 30 * MINUTE_MS  // A break this long earns a welcome back
export const WELCOME_KEEP_MS = 5 * MINUTE_MS  // How long a welcome back stays, if nothing else changes first
export const ROW_KEEP_MS = 24 * HOUR_MS  // A session row older than this is deleted
export const COMPACT_TOKENS = 100_000  // From this many tokens a chat is big: compacting pays back
export const REPLIES_SHOW_MAX = 10  // Replies left before the app compacts on its own are said from this many down; more is far off
export const GROWTH_KEEP = 5  // Token readings kept after replies, for the pace a chat grows by (four steps)
export const GROWTH_MIN_STEPS = 2  // Rises needed before a pace is said, so one big reply is no pace
export const HIGH_PCT = 75  // From this share of a limit used, the row says it is running low
export const FULL_PCT = 100  // A limit at this share is reached
export const QUIET_SESSION_MS = 20 * MINUTE_MS  // A session shown as Working whose row has not changed for this long says how long it has been quiet, and counts as needing a look
export const QUIET_HELPER_MS = 10 * MINUTE_MS  // A helper agent of this chat that has shown no sign of progress for this long is called quiet
export const HELPER_TASK_CUTS = [40, 20, 13, 9] as const  // How much of a quiet helper's task name its row shows, the longest the pane has room for; the last fits the narrowest pane with a "+N"
export const SESSIONS_SHOWN = 5  // Other sessions listed before Show more
export const TITLE_MAX = 60  // The longest session title kept in the store
export const ROWS_MAX = 50  // The most session rows the store keeps
export const PLAN_CACHE_MIN = 60  // Minutes a reply stays cheap to follow on a plan
export const SHORT_CACHE_MIN = 5  // Minutes in overage, with an API key, or in the cloud
export const COLD_SOON_MIN = 5  // On a plan, a big chat's cheap time turns amber this many minutes before it ends, so a reply still comes in time
export const PRESS_AGAIN_MS = 2 * SECOND_MS  // The same ask pressed again this soon is a double click, and is added once
export const OWN_DRAW_MS = 2 * SECOND_MS  // A draw this soon after the pane asked for one is that one; a later one is the person opening the chat
export const REDRAW_GAP_MS = 100  // The most often the pane may redraw: ten times a second
export const HISTORY_GAP_MS = 5 * MINUTE_MS  // The least time between two readings kept in the usage history
export const SAME_WEEK_MS = 5 * MINUTE_MS  // Two reset times this close are the same one; weekly ones, whole weeks apart too, are then one account's
export const HISTORY_MAX = 96  // The most readings kept: eight hours at one every five minutes
export const FORECAST_FIVE_LOOK_MS = 30 * MINUTE_MS  // How far back the 5-hour forecast looks: the last half hour's use
export const FORECAST_FIVE_SPAN_MS = 15 * MINUTE_MS  // The least time the readings must cover before the 5-hour forecast shows
export const FORECAST_WEEK_LOOK_MS = 6 * HOUR_MS  // How far back the weekly forecast looks
export const FORECAST_WEEK_SPAN_MS = 3 * HOUR_MS  // The least time the readings, or the week so far, must cover before the weekly forecast shows
export const WEEK_WINDOW_MS = 7 * 24 * HOUR_MS  // The weekly limit's window: it began seven days before its reset
export const FORECAST_MIN_READINGS = 3  // The fewest readings a forecast stands on
export const FORECAST_MIN_RISE = 2  // The least rise in percent points a forecast stands on: one point is a rounding step
export const FORECAST_MIN_STEPS = 2  // The fewest rises a forecast stands on: one big jump is no pace
export const FORECAST_DIP = 1  // A fall of this many points or less between two readings is rounding, not a reset, and does not restart the run
export const FORECAST_NEAR_MS = HOUR_MS  // A run-out this close turns the forecast amber; further off it stays grey
export const MORNING_FROM = 5  // The hour a morning starts; before it is still the night before
export const AFTERNOON_FROM = 12  // The hour an afternoon starts
export const EVENING_FROM = 17  // The hour an evening starts
export const NIGHT_FROM = 21  // The hour a night starts
export const FORECAST_MAX_MS = 7 * 24 * HOUR_MS  // A forecast further off than a week is not shown
export const THOUSAND = 1000  // Tokens in a k
export const MILLION = 1_000_000  // Tokens in an M
export const ONE_HUNDRED = 100  // A whole, in percent

export type Login = 'plan' | 'overage' | 'api' | 'cloud' | 'unknown'  // unknown: no reply and no limits yet, so nothing tells a plan from an API key

type Limit = { kind: string; percentUsed: number }

// Which cache rule applies: a subscription (Pro, Max, Team, Enterprise) reports a five-hour or seven-day window, so it follows the plan rule; a reached 5-hour or weekly limit means overage (one model's own week, or spend beside windows with room left, does not); no window at all (an API key, a gateway) means the short rule
export function loginOf(limits: readonly Limit[] | undefined, cloud: boolean): Login {
  if (cloud) return 'cloud'
  if (limits === undefined || !limits.some(l => l.kind !== 'spend_limit')) return limits?.some(l => l.percentUsed > 0) ? 'overage' : 'api'
  const over = limits.some(l => (l.kind === 'five_hour' || l.kind === 'seven_day') && l.percentUsed >= FULL_PCT)
  return over ? 'overage' : 'plan'
}

export const cacheMinutes = (login: Login): number => (login === 'plan' ? PLAN_CACHE_MIN : SHORT_CACHE_MIN)

export type CacheState = { kind: 'unknown' } | { kind: 'warm'; minutes: number } | { kind: 'cold' }

// The cheap time by the app's own word for when it ends. More than the longest there is means the clock was set back: not known
export function cheapState(until: number, now: number): CacheState {
  const left = until - now
  return left <= 0 ? { kind: 'cold' } : left > PLAN_CACHE_MIN * MINUTE_MS ? { kind: 'unknown' } : { kind: 'warm', minutes: Math.ceil(left / MINUTE_MS) }
}

// Minutes left in the cache, rounded up, so it never says cold while a minute remains
export function cacheState(login: Login, lastReplyAt: number | undefined, now: number): CacheState {
  if (lastReplyAt === undefined || lastReplyAt > now) return { kind: 'unknown' }
  // With the login unknown only the longest rule is sure: past it every login pays full cost
  if (login === 'unknown') return now - lastReplyAt >= PLAN_CACHE_MIN * MINUTE_MS ? { kind: 'cold' } : { kind: 'unknown' }
  const left = cacheMinutes(login) * MINUTE_MS - (now - lastReplyAt)
  return left <= 0 ? { kind: 'cold' } : { kind: 'warm', minutes: Math.ceil(left / MINUTE_MS) }
}
