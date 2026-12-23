// The run-outs, said inside their limit rows: shown only with enough rising history, always marked as an estimate with its basis; the history stays small and short-lived.
import { expect } from 'claude-code/testing'
import { test } from './slow'

import { USE_KEY, endsOf, forecastOf, freshestShare, loadHistory, ofAccount, recordUse, weekForecastOf } from '../hooks/history'
import type { Sample } from '../hooks/history'
import { look } from '../hooks/look'
import type { Memory, Reach } from '../hooks/look'
import { HISTORY_MAX } from '../hooks/rules'
import { textOf } from '../hooks/text'
import { dayPart } from '../hooks/format'
import type { Io } from '../hooks/store'
import { HOUR, MIN, NOW, UTC24, limits, modelOf, row, sheetOf, usage } from './kit'

const memoryIo = (mem: Map<string, unknown>, clock: { at: number } = { at: NOW }): Io => ({
  now: async () => clock.at,
  sessionId: async () => 'me',
  get: async k => mem.get(k),
  set: async (k, v) => void mem.set(k, JSON.parse(JSON.stringify(v))),
  del: async k => void mem.delete(k),
  keys: async () => [...mem.keys()],
})

// Five-hour readings every five minutes, rising one point each, ending 10 points below the current reading of 40
const rising = (n = 7): Sample[] => Array.from({ length: n }, (_, i) => ({ at: NOW - (n - i) * 5 * MIN, five: 40 - (n - i) }))
// A limit row that says its run-out ("40% · runs out ~17:00", "20% · runs out ~Thu evening"); a row without one is no forecast
const ROW_OF: Record<string, string> = { forecastFive: 'five', forecastWeek: 'week' }
const forecastLine = (history: Sample[], key = 'forecastFive', over: Parameters<typeof sheetOf>[0] = {}) =>
  (sheetOf({ history, ...over }).limits ?? []).find(l => l.slot === ROW_OF[key] && /· runs out ~/.test(l.value))

test('a rising pace shows when the limit runs out, marked as an estimate with its basis', () => {
  // The last 30 min rise 6 points, so the 60 left take 300 min: 17:00
  const s = sheetOf({ history: rising(), usage: usage({ rateLimits: limits({}, '2026-11-30T20:00:00Z') }), zone: UTC24 })
  const line = (s.limits ?? []).find(x => x.slot === 'five')
  expect(line?.label).toBe('Current session')
  expect(line?.value).toBe('40% · runs out ~17:00')
  expect(line?.detail).toBe('Resets 20:00')
  expect(line?.what).toContain('An estimate')
  expect(line?.what).toContain('Last 30 min, 7 readings')
  expect(textOf(s)).toContain('Current session: 40% · runs out ~17:00')
})

test('without a reset time the week falls back to the pace of recent hours, which needs hours of history', () => {
  const hours: Sample[] = Array.from({ length: 6 }, (_, i) => ({ at: NOW - (6 - i) * HOUR, week: 14 + i }))
  // An empty reset time is no reset time: the week cannot say when it began
  const week = (h: Sample[]) => forecastLine(h, 'forecastWeek', { usage: usage({ rateLimits: limits({ seven_day: 20 }, '') }) })
  // Six points in six hours with 80 left: Thursday 20:00, said as the app says a far time
  expect(week(hours)?.value).toBe('20% · runs out ~Thu evening')
  expect(week(hours.slice(-2))).toBe(undefined)
})

test('a week run-out in the small hours after midnight says tonight, never a bare time that reads as today', () => {
  // 83% used 34 hours into a week that resets Monday 10:00: the pace runs out at 02:58 Wednesday, while it is Tuesday 20:00
  const now = Date.parse('2026-12-01T20:00:00Z')
  const flat: Sample[] = Array.from({ length: 6 }, (_, i) => ({ at: now - (6 - i) * HOUR, week: 83 }))
  const over = { now, usageAt: now, rows: [row('me', { lastReplyAt: now - MIN })], zone: UTC24, usage: usage({ rateLimits: limits({ seven_day: 83 }, '2026-12-07T10:00:00Z') }) }
  expect(forecastLine(flat, 'forecastWeek', over)?.value).toBe('83% · runs out ~tonight')
})

test('the week run-out agrees with the app: the pace of the week so far, not of the last hours', () => {
  // Seen beside Settings, Usage: 25% used 21 hours into a week that resets Monday 10:00, the app said "Thursday night".
  // The last hours were quiet (flat readings), and a recent pace saw no run-out at all.
  const now = Date.parse('2026-12-01T07:00:00Z')
  const quiet: Sample[] = Array.from({ length: 6 }, (_, i) => ({ at: now - (6 - i) * HOUR, week: 25 }))
  const over = { now, usageAt: now, rows: [row('me', { lastReplyAt: now - MIN })], history: quiet, usage: usage({ rateLimits: limits({ seven_day: 25 }, '2026-12-07T10:00:00Z') }) }
  const line = forecastLine(quiet, 'forecastWeek', over)
  expect(line?.value).toBe('25% · runs out ~Thu night')
  expect(line?.what).toContain('Pace of the last 21 h')
  expect(weekForecastOf(quiet, now, 25, Date.parse('2026-12-07T10:00:00Z'), 7 * 24 * HOUR, 6 * HOUR, 3 * HOUR)?.at).toBe(Date.parse('2026-12-03T22:00:00Z'))
  // A pace that lasts past the reset shows nothing, as the app shows no heads-up; nor does the first stretch of a week
  expect(forecastLine(quiet, 'forecastWeek', { ...over, usage: usage({ rateLimits: limits({ seven_day: 10 }, '2026-12-07T10:00:00Z') }) })).toBe(undefined)
  expect(weekForecastOf([], Date.parse('2026-11-30T11:00:00Z'), 5, Date.parse('2026-12-07T10:00:00Z'), 7 * 24 * HOUR, 6 * HOUR, 3 * HOUR)).toBe(undefined)
  // Within a percent step the time moves as the app's own does, and the day and its part hold
  expect(forecastLine(quiet, 'forecastWeek', { ...over, now: now + 20 * MIN, usageAt: now + 20 * MIN, rows: [row('me', { lastReplyAt: now + 19 * MIN })] })?.value).toContain('· runs out ~Thu night')
})

test('a predicted run-out keeps the limits group open, even days away', () => {
  // The live case: 25% used 21 hours into a week that resets Monday 10:00, a run-out on Thursday night
  const now = Date.parse('2026-12-01T07:00:00Z')
  const s = sheetOf({ now, usageAt: now, rows: [row('me', { lastReplyAt: now - MIN })], history: [], usage: usage({ rateLimits: limits({ five_hour: 10, seven_day: 25 }, '2026-12-07T10:00:00Z') }) })
  expect((s.limits ?? []).find(l => l.slot === 'week')?.value).toContain('· runs out ~Thu night')
  expect((s.limits ?? []).find(l => l.slot === 'week')?.tone).toBe('normal')
  expect(s.folds.limits.quiet).toBe(false)
  expect(s.folds.limits.open).toBe(true)
})

test('the week run-out takes the share before rounding, so it holds still over a whole percent step', () => {
  // The week began Monday 10:00 and use keeps the same pace: 25% at 21 hours, 25.95% about 49 minutes later.
  // A share rounded to 25 would slide the run-out later by about 4 minutes a minute and jump back at 26.
  const began = Date.parse('2026-11-30T10:00:00Z')
  const reset = '2026-12-07T10:00:00Z'
  const thuNight = Date.parse('2026-12-03T22:00:00Z')
  for (const extra of [0, 10, 25, 40, 49]) {
    const now = began + 21 * HOUR + extra * MIN
    const share = (25 * (now - began)) / (21 * HOUR)
    const over = { now, usageAt: now, rows: [row('me', { lastReplyAt: now - MIN })], history: [], usage: usage({ rateLimits: limits({ five_hour: 10, seven_day: share }, reset) }) }
    expect(forecastLine([], 'forecastWeek', over)?.value).toContain('· runs out ~Thu night')
    expect(Math.abs((modelOf(over).limits.forecastWeek?.at ?? 0) - thuNight)).toBeLessThan(MIN)
    expect(Math.abs((weekForecastOf([], now, share, Date.parse(reset), 7 * 24 * HOUR, 6 * HOUR, 3 * HOUR)?.at ?? 0) - thuNight)).toBeLessThan(MIN)
  }
  // Late in the week the basis is said in days and hours
  const late = began + 4 * 24 * HOUR + 14 * HOUR
  const lateLine = forecastLine([], 'forecastWeek', { now: late, usageAt: late, rows: [row('me', { lastReplyAt: late - MIN })], history: [], usage: usage({ rateLimits: limits({ five_hour: 10, seven_day: 80 }, reset) }) })
  expect(lateLine?.what).toContain('Pace of the last 4 days 14 h')
})

test('between two percent steps the run-out holds still: the pace is measured to the step, not to now', () => {
  // Readings rise a point every 5 min to 40 at NOW; three minutes on, still 40, the run-out must not move later
  const kept: Sample[] = [...rising(), { at: NOW, five: 40 }]
  const at0 = forecastOf(rising(), 'five', NOW, 40, undefined, 30 * MIN, 15 * MIN)?.at
  expect(at0).toBe(NOW + 300 * MIN)
  for (const later of [1, 3, 4]) expect(forecastOf(kept, 'five', NOW + later * MIN, 40, undefined, 30 * MIN, 15 * MIN)?.at).toBe(at0)
  // The next step comes late (slower use): the run-out moves later then, once, not minute by minute
  const slow = forecastOf([...kept, { at: NOW + 5 * MIN, five: 40 }], 'five', NOW + 10 * MIN, 41, undefined, 30 * MIN, 15 * MIN)?.at
  expect(slow).toBeGreaterThan(at0 as number)
})

test('the week run-out is a day and its part, the small hours the night before', () => {
  const at = (iso: string) => dayPart(Date.parse(iso), NOW, UTC24)
  expect(at('2026-12-02T02:00:00Z')).toEqual({ day: 'Tue', part: 'night' })
  expect(at('2026-12-01T02:00:00Z')).toEqual({ day: undefined, part: 'night' })
  expect(at('2026-11-30T22:00:00Z')).toEqual({ day: undefined, part: 'night' })
  expect(at('2026-11-30T18:00:00Z')).toEqual({ day: undefined, part: 'evening' })
  expect(at('2026-12-02T09:00:00Z')).toEqual({ day: 'Wed', part: 'morning' })
  expect(at('2026-12-03T13:00:00Z')).toEqual({ day: 'Thu', part: 'afternoon' })
})

test('thin, flat, falling or reset history shows no forecast', () => {
  const over = { usage: usage({ rateLimits: limits({}, '2026-11-30T20:00:00Z') }) }
  expect(forecastLine(rising(1), 'forecastFive', over)).toBe(undefined)
  expect(forecastLine(rising(2), 'forecastFive', over)).toBe(undefined)
  expect(forecastLine(rising().map(s => ({ ...s, five: 40 })), 'forecastFive', over)).toBe(undefined)
  expect(forecastLine(rising().map((s, i) => ({ ...s, five: 50 - i })), 'forecastFive', over)).toBe(undefined)
  const reset: Sample[] = [{ at: NOW - 30 * MIN, five: 10 }, { at: NOW - 25 * MIN, five: 90 }, { at: NOW - 20 * MIN, five: 5 }, { at: NOW - 10 * MIN, five: 6 }]
  expect(forecastOf(reset, 'five', NOW, 6, undefined, 30 * MIN, 15 * MIN)).toBe(undefined)
})

test('a run-out after the limit resets, a full limit and old figures show no forecast', () => {
  expect(forecastLine(rising())).toBe(undefined) // the default reset is at 17:00, the run-out at 17:00 too
  const over = { usage: usage({ rateLimits: limits({}, '2026-11-30T20:00:00Z') }) }
  expect(forecastLine(rising(), 'forecastFive', { ...over, usageAt: NOW - 5 * MIN })).toBe(undefined)
  expect(forecastLine(rising(), 'forecastFive', { usage: usage({ rateLimits: limits({ five_hour: 100 }, '2026-11-30T20:00:00Z') }) })).toBe(undefined)
  expect(forecastLine(rising(), 'forecastFive', { ...over, usage: undefined, usageAt: undefined })).toBe(undefined)
})

test('the history keeps readings five minutes apart, drops those older than a day and stays small', async () => {
  const mem = new Map<string, unknown>()
  const clock = { at: NOW - 30 * HOUR }
  const io = memoryIo(mem, clock)
  await recordUse(io, clock.at, { five: 1, week: 1 })
  clock.at = NOW - 2 * MIN
  expect((await recordUse(io, clock.at, { five: 2 })).length).toBe(1)
  for (let i = 0; i < 200; i += 1) {
    clock.at = NOW - 24 * HOUR + 1000 + i * 7 * MIN
    await recordUse(io, clock.at, { five: i % 100, week: i % 100 })
  }
  const kept = await loadHistory(io, NOW)
  expect(kept.length).toBeLessThanOrEqual(HISTORY_MAX)
  expect(kept.every(s => NOW - s.at <= 24 * HOUR)).toBe(true)
  expect(JSON.stringify(mem.get(USE_KEY)).length + USE_KEY.length).toBeLessThan(6000)
  expect(Object.keys(kept[0] ?? {}).sort()).toEqual(['at', 'five', 'week'])
  expect(await loadHistory(io, NOW + 2 * 24 * HOUR)).toEqual([])
})

test('a look records the reading and carries the forecast onto the sheet', async () => {
  const mem = new Map<string, unknown>([[USE_KEY, rising().map(s => ({ ...s, ends: endsOf('2026-11-30T20:00:00Z') }))]])
  const reach: Reach = { ...memoryIo(mem), usage: async () => usage({ rateLimits: limits({}, '2026-11-30T20:00:00Z') }), agents: async () => [] }
  const m = await look(reach, UTC24, false, { heard: NOW } as Memory)
  expect(m.limits.forecastFive?.readings).toBe(7)
  expect((mem.get(USE_KEY) as Sample[]).length).toBe(8)
})

test('a forecast is grey while the run-out is hours away and amber only within the hour', () => {
  const far = forecastLine(rising(), 'forecastFive', { usage: usage({ rateLimits: limits({}, '2026-11-30T20:00:00Z') }) })
  expect(far?.tone).toBe('normal')
  // 36 points in 30 min with 45 left runs out in 37 min
  const fast: Sample[] = Array.from({ length: 7 }, (_, i) => ({ at: NOW - (7 - i) * 5 * MIN, five: 55 - (7 - i) * 6 }))
  const near = forecastLine(fast, 'forecastFive', { usage: usage({ rateLimits: limits({ five_hour: 55 }, '2026-11-30T20:00:00Z') }) })
  expect(near?.tone).toBe('warn')
})

test('a one point dip from rounding does not restart the run, a real drop does', () => {
  const dipped = rising().map((s, i) => (i === 3 ? { ...s, five: (s.five as number) - 1 } : s))
  const over = { usage: usage({ rateLimits: limits({}, '2026-11-30T20:00:00Z') }) }
  expect(forecastLine(dipped, 'forecastFive', over)?.what).toContain('Last 30 min, 7 readings')
  const dropped = rising().map((s, i) => (i === 3 ? { ...s, five: 20 } : s))
  expect(forecastLine(dropped, 'forecastFive', over)?.what, 'the run starts again after a real drop').toContain('Last 20 min, 5 readings')
})

test('99.5 percent is not a reached limit, only a real 100 percent is', () => {
  const at = (p: number) => (sheetOf({ usage: usage({ rateLimits: limits({ five_hour: p }, '2026-11-30T20:00:00Z') }) }).limits ?? []).find(l => l.slot === 'five')
  expect(at(99.5)?.value).toBe('Only 1% left')
  expect(at(99.5)?.bar).toBe(99)
  expect(at(100)?.value).toBe('Limit reached · resets 20:00')
})

test('with both run-outs shown, each joins its own limit row and adds no row', () => {
  // The session rises 6 points in 30 min; the week is 30% used one day into a week that resets in six days
  const rate = [{ kind: 'five_hour', percentUsed: 40, resetsAt: '2026-11-30T20:00:00Z' }, { kind: 'seven_day', percentUsed: 30, resetsAt: '2026-12-06T12:00:00Z' }]
  const s = sheetOf({ history: rising(), usage: usage({ rateLimits: rate }), zone: UTC24 })
  expect((s.limits ?? []).map(l => l.slot)).toEqual(['five', 'week'])
  expect((s.limits ?? []).find(l => l.slot === 'five')?.value).toBe('40% · runs out ~17:00')
  expect((s.limits ?? []).find(l => l.slot === 'week')?.value).toMatch(/^30% · runs out ~/)
})

test('a quiet session takes the newest week share another session wrote in the same window', () => {
  const resets = NOW + 2 * 24 * HOUR
  const week = 7 * 24 * HOUR
  // This session last heard 42%; another session since wrote 43% in the same week
  const shared: Sample[] = [{ at: NOW - 40 * MIN, week: 42 }, { at: NOW - 5 * MIN, week: 43 }]
  expect(freshestShare(shared, 'week', 42, NOW - 40 * MIN, resets, week)).toBe(43)
  // The age of its own figure unknown, a reading of the window is taken as newer
  expect(freshestShare(shared, 'week', 42, undefined, resets, week)).toBe(43)
  // A higher share from before this window began is the last week's, so it is left out
  expect(freshestShare([{ at: resets - week - HOUR, week: 97 }], 'week', 42, NOW - 40 * MIN, resets, week)).toBe(42)
  // The newest wins, not the highest: the app can give back a part of the week, and an older high reading never holds it up
  expect(freshestShare([{ at: NOW - MIN, week: 30 }], 'week', 42, NOW - 40 * MIN, resets, week)).toBe(30)
  expect(freshestShare([{ at: NOW - 40 * MIN, week: 97 }], 'week', 83, NOW - MIN, resets, week)).toBe(83)
  // With no reset time the own figure stands
  expect(freshestShare(shared, 'week', 42, undefined, undefined, week)).toBe(42)
})

const WEEK_A = '2026-12-01T11:00:00Z'
const WEEK_B = '2026-12-06T09:00:00Z'
const plan = (week: number, resetsAt: string) => usage({ rateLimits: [{ kind: 'seven_day', percentUsed: week, resetsAt }] })

test('a week that falls inside its window, and a second account, show the figure the app gives', async () => {
  const mem = new Map<string, unknown>([[USE_KEY, [{ at: NOW - 10 * MIN, week: 97, ends: endsOf(WEEK_A) }]]])
  const clock = { at: NOW }
  let said = plan(97, WEEK_A)
  const r: Reach = { ...memoryIo(mem, clock), usage: async () => said, agents: async () => [] }
  const own = {} as Memory
  expect((await look(r, UTC24, false, own)).limits.week?.percent).toBe(97)
  // The app gives a part of the week back
  clock.at += MIN
  said = plan(83, WEEK_A)
  expect((await look(r, UTC24, false, own)).limits.week?.percent).toBe(83)
  expect((mem.get(USE_KEY) as Sample[]).map(s => s.week)).toEqual([97, 83])
  // A quiet chat that still holds 97 takes the newer 83, and its looks never write 97 back
  const quiet = { givenAt: NOW - 10 * MIN } as Memory
  const q: Reach = { ...r, usage: async () => plan(97, WEEK_A) }
  for (let i = 0; i < 3; i += 1) {
    clock.at += 6 * MIN
    expect((await look(q, UTC24, false, quiet)).limits.week?.percent).toBe(83)
  }
  expect((mem.get(USE_KEY) as Sample[]).map(s => s.week)).toEqual([97, 83])
  // The same computer signed in to another account: its own 7%, not the first account's share
  const other = {} as Memory
  const o: Reach = { ...r, usage: async () => plan(7, WEEK_B) }
  other.heard = clock.at
  expect((await look(o, UTC24, false, other)).limits.week?.percent).toBe(7)
  expect((await look(q, UTC24, false, quiet)).limits.week?.percent).toBe(83)
})

test('readings are one account by the time of the week it resets, whole weeks apart too', () => {
  const a = endsOf(WEEK_A) as number
  const all: Sample[] = [{ at: 1, week: 1 }, { at: 2, week: 2, ends: a - 7 * 24 * 60 }, { at: 3, week: 3, ends: a + 1 }, { at: 4, week: 4, ends: endsOf(WEEK_B) as number }]
  expect(ofAccount(all, a).map(s => s.week)).toEqual([2, 3])
  // No week of its own yet: with two accounts here nothing tells which is its own, so it takes neither
  expect(ofAccount(all, undefined)).toEqual([])
  expect(ofAccount(all.slice(1, 3), undefined).map(s => s.week)).toEqual([2, 3])
})

test('one big jump is no pace: a run-out needs two rises', () => {
  const flat = [10, 10, 10, 10, 10].map((five, i) => ({ at: NOW - (5 - i) * 5 * MIN, five }))
  const run = (history: Sample[]) => forecastOf(history, 'five', NOW, 60, undefined, 30 * MIN, 15 * MIN)
  expect(run(flat)).toBe(undefined)
  expect(run([...flat.slice(0, 4), { at: NOW - 5 * MIN, five: 35 }])).toBeDefined()
})

test('a run-out left out because its figure is old does not hold the group open', () => {
  const over = (lastReplyAt: number) => sheetOf({ history: rising(), rows: [row('me', { lastReplyAt })], usage: usage({ rateLimits: limits({}, '2026-11-30T20:00:00Z') }) })
  const said = (s: ReturnType<typeof sheetOf>) => [(s.limits ?? []).find(l => l.slot === 'five')?.value, s.folds.limits.quiet]
  expect(said(over(NOW - MIN))).toEqual(['40% · runs out ~17:00', false])
  const old = sheetOf({ history: [...rising(), { at: NOW - 12 * MIN, five: 40 }].sort((a, b) => a.at - b.at), rows: [row('me', { lastReplyAt: NOW - 12 * MIN })], usage: usage({ rateLimits: limits({}, '2026-11-30T20:00:00Z') }) })
  expect(said(old)).toEqual(['40% · 12 min ago', true])
})

test('a window that ended never shows its old share, and its share is never written for the new one', async () => {
  const ended = limits({ five_hour: 100, seven_day: 20 }, '2026-11-30T11:30:00Z').map(l => (l.kind === 'seven_day' ? { ...l, resetsAt: '2026-12-04T10:00:00Z' } : l))
  const five = (history: Sample[]) => (sheetOf({ history, usage: usage({ rateLimits: ended }) }).limits ?? []).find(l => l.slot === 'five')
  expect([five([])?.value, five([])?.tone]).toEqual(['Was reset 11:30', 'normal'])
  // the old window's last reading does not stand in; one another session wrote since the reset does
  expect(five([{ at: NOW - 40 * MIN, five: 98 }])?.value).toBe('Was reset 11:30')
  expect(five([{ at: NOW - 40 * MIN, five: 98 }, { at: NOW - 10 * MIN, five: 4, fiveEnds: endsOf('2026-11-30T16:30:00Z') as number }])?.value).toBe('4% · 10 min ago')
  // a look after a reply writes the week and leaves the ended 5-hour share out
  const mem = new Map<string, unknown>()
  const r: Reach = { ...memoryIo(mem), usage: async () => usage({ rateLimits: ended }), agents: async () => [] }
  await look(r, UTC24, false, {} as Memory)
  expect(mem.get(USE_KEY)).toBe(undefined)  // figures of an unknown age are not written
  await look(r, UTC24, false, { heard: NOW } as Memory)
  expect(mem.get(USE_KEY)).toEqual([{ at: NOW, week: 20, ends: endsOf('2026-12-04T10:00:00Z') }])
})
