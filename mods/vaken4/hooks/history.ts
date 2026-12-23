// A short usage history (shares of the two limits and the times they were read, nothing else) and the pace it shows.
import type { Zone } from './format'
import { FORECAST_DIP, FORECAST_MAX_MS, FORECAST_MIN_READINGS, FORECAST_MIN_RISE, FORECAST_MIN_STEPS, HISTORY_GAP_MS, HISTORY_MAX, MINUTE_MS, ONE_HUNDRED, ROW_KEEP_MS, SAME_WEEK_MS, WEEK_WINDOW_MS } from './rules'
import type { Io } from './store'

export const USE_KEY = 'vaken4:use'  // The one store key that holds the usage history

// ends: when the week of the account it came from resets, in whole minutes. One computer can be signed in to two accounts, and their weeks tell them apart
// fiveEnds: when the 5-hour window of the reading resets, in whole minutes: past it the share is gone
export type Sample = { at: number; five?: number; week?: number; ends?: number; fiveEnds?: number }
export type Forecast = { at: number; spanMs: number; readings: number; sinceStart?: true }
export type Kind = 'five' | 'week'

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

// What the store holds, as samples: only numbers are kept, anything older than a day is dropped, the rest in time order
export function parseHistory(raw: unknown, now: number): Sample[] {
  if (!Array.isArray(raw)) return []
  const out: Sample[] = []
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue
    const r = item as Record<string, unknown>
    if (!isNum(r.at) || now - r.at > ROW_KEEP_MS || r.at > now) continue
    const s: Sample = { at: r.at }
    if (isNum(r.five)) s.five = r.five
    if (isNum(r.week)) s.week = r.week
    if (isNum(r.ends)) s.ends = r.ends
    if (isNum(r.fiveEnds)) s.fiveEnds = r.fiveEnds
    if (s.five !== undefined || s.week !== undefined) out.push(s)
  }
  return out.sort((a, b) => a.at - b.at).slice(-HISTORY_MAX)
}

export async function loadHistory(io: Io, now: number): Promise<Sample[]> {
  return parseHistory(await io.get(USE_KEY), now)
}

// A window's end as the history keeps it, or nothing when the app gave none
export const endsOf = (resetsAt: string | undefined): number | undefined => {
  const at = Date.parse(resetsAt ?? '')
  return Number.isFinite(at) ? Math.round(at / MINUTE_MS) : undefined
}

// Two week ends of one account: the same time of the week, so the week before and the week after count too
function sameWeek(a: number | undefined, b: number | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  const off = (Math.abs(a - b) * MINUTE_MS) % WEEK_WINDOW_MS
  return Math.min(off, WEEK_WINDOW_MS - off) <= SAME_WEEK_MS
}

// The readings of one account. A chat the app has given no week yet cannot say which account is its own: it takes the readings when all
// are one account's, and none when two accounts were used here, since the other account's figures would be wrong
export function ofAccount(history: readonly Sample[], ends: number | undefined): Sample[] {
  const mine = ends ?? history[history.length - 1]?.ends
  if (ends === undefined && history.some(s => !sameWeek(s.ends, mine))) return []
  return history.filter(s => sameWeek(s.ends, mine))
}

// Adds this reading when it is newer than the account's last one and that one is old enough, and writes only when something changed.
// `at` is when the app gave the figures, so an old figure never passes for a new one. A caller that already read the stored
// history passes it in `read`, so one look reads the store once
export async function recordUse(io: Io, now: number, reading: Partial<Sample>, read?: { raw: unknown }): Promise<Sample[]> {
  const raw = read === undefined ? await io.get(USE_KEY) : read.raw
  const kept = parseHistory(raw, now)
  const at = reading.at ?? now
  const last = kept.filter(s => sameWeek(s.ends, reading.ends)).pop()
  const due = (reading.five !== undefined || reading.week !== undefined) && (last === undefined || (at > last.at && now - last.at >= HISTORY_GAP_MS))
  const added: Sample = { at, ...(reading.five === undefined ? {} : { five: reading.five }), ...(reading.week === undefined ? {} : { week: reading.week }), ...(reading.ends === undefined ? {} : { ends: reading.ends }), ...(reading.five === undefined || reading.fiveEnds === undefined ? {} : { fiveEnds: reading.fiveEnds }) }
  const result = due ? [...kept, added].sort((a, b) => a.at - b.at).slice(-HISTORY_MAX) : kept
  if (due || (Array.isArray(raw) && raw.length !== kept.length)) await io.set(USE_KEY, result)
  return result
}

// Whether a reading is of the window that ends at `resetsAt`: it came after the window began, and its 5-hour window, where it says which, is that one
export function inWindow(s: Sample, kind: Kind, resetsAt: number, windowMs: number): boolean {
  return s.at >= resetsAt - windowMs && (kind !== 'five' || s.fiveEnds === undefined || Math.abs(s.fiveEnds * MINUTE_MS - resetsAt) <= SAME_WEEK_MS)
}

// The freshest share of one limit. The engine refreshes a session's limits only when that session gets a reply, so a quiet
// session keeps an old figure while others go on spending. The newest reading wins, never the highest: a share can fall inside
// its window, as when the app gives back a part of the week. Readings from before the window began are left out (the limit reset since).
// `ownAt` is when the app gave this session its own figure; unknown, a reading of the window is taken as newer unless it is lower, since a share seldom falls.
export function freshestShare(history: readonly Sample[], kind: Kind, own: number | undefined, ownAt: number | undefined, resetsAt: number | undefined, windowMs: number): number | undefined {
  if (own === undefined || resetsAt === undefined || !Number.isFinite(resetsAt)) return own
  const found = [...history].reverse().find(s => inWindow(s, kind, resetsAt, windowMs) && s[kind] !== undefined && s.at > (ownAt ?? -Infinity))?.[kind]
  return found === undefined || (ownAt === undefined && found < own) ? own : found
}

// When a limit runs out at the pace of the last stretch of use, or nothing when the history is too thin to say.
// The stretch starts at the oldest reading inside the look-back and after the last drop of more than a rounding step (a bigger drop is a reset).
// The pace is measured up to the moment the current percent was first seen, not up to now: the app reports whole percents, so
// between two steps the time spent grows while the rise does not, and a pace measured to now would slide the run-out later
// every minute and jump back at each step. Measured to the step, the run-out holds still between steps and is never later
// than the true pace gives: at the step the share has only just reached its percent.
export function forecastOf(history: readonly Sample[], kind: Kind, now: number, percent: number | undefined, resetsAt: number | undefined, lookMs: number, spanMs: number): Forecast | undefined {
  if (percent === undefined || percent >= ONE_HUNDRED) return undefined
  const points = [...history.filter(s => s[kind] !== undefined && s.at >= now - lookMs && s.at < now).map(s => ({ at: s.at, p: s[kind] as number })), { at: now, p: percent }]
  let from = 0
  for (let i = 1; i < points.length; i += 1) if ((points[i] as { p: number }).p < (points[i - 1] as { p: number }).p - FORECAST_DIP) from = i
  const run = points.slice(from)
  const first = run[0]
  if (first === undefined || run.length < FORECAST_MIN_READINGS) return undefined
  const rise = percent - first.p
  if (now - first.at < spanMs || rise < FORECAST_MIN_RISE) return undefined
  if (run.filter((r, i) => i > 0 && r.p > (run[i - 1] as { p: number }).p).length < FORECAST_MIN_STEPS) return undefined
  // The first reading of the current percent: walk back while the readings still show it (a one-point dip from rounding included)
  let step = run.length - 1
  while (step > 0 && (run[step - 1] as { p: number }).p >= percent) step -= 1
  const stepAt = (run[step] as { at: number }).at
  const at = stepAt + ((ONE_HUNDRED - percent) / rise) * (stepAt - first.at)
  if (at - now > FORECAST_MAX_MS) return undefined
  if (resetsAt !== undefined && at >= resetsAt) return undefined
  return { at: Math.max(at, now), spanMs: now - first.at, readings: run.length }
}

// The week's run-out as the app works it out (Settings, Usage: "At this pace you'll run out Thursday night, before the
// reset"): the share used so far over the time since the week began, which is its reset less the week. At 25% used 21 hours
// in, this gives Thursday 22:00, the app's "Thursday night", where the pace of the last quiet hours gave nothing at all.
// Only when the reset is unknown does the pace of recent readings stand in. No run-out before the reset is no forecast, as the app.
export function weekForecastOf(history: readonly Sample[], now: number, percent: number | undefined, resetsAt: number | undefined, windowMs: number, lookMs: number, spanMs: number): Forecast | undefined {
  const began = resetsAt === undefined ? undefined : resetsAt - windowMs
  if (began === undefined || began > now) return forecastOf(history, 'week', now, percent, resetsAt, lookMs, spanMs)
  const spent = now - began
  if (percent === undefined || percent >= ONE_HUNDRED || percent < FORECAST_MIN_RISE || spent < spanMs) return undefined
  const at = began + (ONE_HUNDRED / percent) * spent
  if (resetsAt !== undefined && at >= resetsAt) return undefined
  return { at: Math.max(at, now), spanMs: spent, readings: 0, sinceStart: true }
}
