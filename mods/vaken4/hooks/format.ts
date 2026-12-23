// Times, ages and sizes as words. The zone says the person's clock: 12 or 24 hours and the time zone.
import { AFTERNOON_FROM, DAY_MS, EVENING_FROM, HOUR_MS, MILLION, MINUTE_MS, MORNING_FROM, NIGHT_FROM, SECOND_MS, THOUSAND } from './rules'
import { W } from './words'

export type Zone = { hour12: boolean; timeZone?: string }

const LOCALE_12 = 'en-US'  // The English locale that writes 12-hour times
const LOCALE_24 = 'en-GB'  // The English locale that writes 24-hour times
const NARROW_SPACE = /[  ]/g  // The spaces newer text libraries put before AM and PM

// The computer's time zone. Times are always in 24-hour form: only the language can be read here, not the clock setting, and a computer
// in US English set to a 24-hour clock would get times it does not use
export function zoneOfComputer(): Zone {
  return { hour12: false, timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone }
}

const formatter = (zone: Zone, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
  new Intl.DateTimeFormat(zone.hour12 ? LOCALE_12 : LOCALE_24, { ...opts, hour12: zone.hour12, ...(zone.timeZone === undefined ? {} : { timeZone: zone.timeZone }) })

export function clockTime(ms: number, zone: Zone): string {
  return formatter(zone, { hour: zone.hour12 ? 'numeric' : '2-digit', minute: '2-digit' }).format(ms).replace(NARROW_SPACE, ' ')
}

const dayKey = (ms: number, zone: Zone): string => formatter(zone, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms)

// Today's time alone; another day with its weekday in front
export function dayTime(ms: number, now: number, zone: Zone): string {
  if (dayKey(ms, zone) === dayKey(now, zone)) return clockTime(ms, zone)
  const day = formatter(zone, { weekday: 'short' }).format(ms)
  return `${day} ${clockTime(ms, zone)}`
}

// Whether a time falls on today's calendar day where the person is
export const isToday = (ms: number, now: number, zone: Zone): boolean => dayKey(ms, zone) === dayKey(now, zone)

export type DayPart = { day: string | undefined; part: 'morning' | 'afternoon' | 'evening' | 'night' }

// A time as the app says a far one: the weekday and the part of the day ("Thu night"), the day undefined for today.
// The small hours belong to the night before, as a person says it.
export function dayPart(ms: number, now: number, zone: Zone): DayPart {
  const hour = Number(new Intl.DateTimeFormat(LOCALE_24, { hour: 'numeric', hourCycle: 'h23', ...(zone.timeZone === undefined ? {} : { timeZone: zone.timeZone }) }).format(ms))
  const part = hour < MORNING_FROM || hour >= NIGHT_FROM ? 'night' : hour >= EVENING_FROM ? 'evening' : hour >= AFTERNOON_FROM ? 'afternoon' : 'morning'
  const dayOf = hour < MORNING_FROM ? ms - HOUR_MS * (hour + 1) : ms
  return { day: dayKey(dayOf, zone) === dayKey(now, zone) ? undefined : formatter(zone, { weekday: 'short' }).format(dayOf), part }
}

const hours = (ms: number): number => Math.floor(ms / HOUR_MS)

// How long ago, rounded down: 40 s, 3 min, 2 h
export function agoWords(ms: number): string {
  const span = Math.max(0, ms)
  if (span < MINUTE_MS) return `${Math.floor(span / SECOND_MS)} s`
  if (span < HOUR_MS) return `${Math.floor(span / MINUTE_MS)} min`
  return `${hours(span)} h`
}

// The same, in the app's own short marks, as native Background tasks writes a time (23s): 40s, 3m, 2h, 4d
export function shortAgo(ms: number): string {
  const span = Math.max(0, ms)
  if (span < MINUTE_MS) return `${Math.floor(span / SECOND_MS)}s`
  if (span < HOUR_MS) return `${Math.floor(span / MINUTE_MS)}m`
  if (span < DAY_MS) return `${hours(span)}h`
  return `${Math.floor(span / DAY_MS)}d`
}

// A span of time for a break: 45 min, 2 h, 2 h 10 min, and from a day on in days and hours: 1 day, 4 days 14 h
export function spanWords(ms: number): string {
  const span = Math.max(0, ms)
  if (span >= DAY_MS) {
    const d = Math.floor(span / DAY_MS)
    const h = hours(span % DAY_MS)
    const days = W.days(d)
    return h === 0 ? days : `${days} ${h} h`
  }
  if (span < HOUR_MS) return `${Math.max(1, Math.floor(span / MINUTE_MS))} min`
  const m = Math.floor((span % HOUR_MS) / MINUTE_MS)
  return m === 0 ? `${hours(span)} h` : `${hours(span)} h ${m} min`
}

// 127000 is 127k and 1000000 is 1M
export function tokenWords(n: number): string {
  if (n >= MILLION) return `${Number((n / MILLION).toFixed(1))}M`
  if (n >= THOUSAND) return `${Math.round(n / THOUSAND)}k`
  return String(n)
}
