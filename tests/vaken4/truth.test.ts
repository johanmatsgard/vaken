// What the pane may claim: ages on old figures, "Not reported" instead of a guess, estimates marked, the cache rule per login, clock and zone.
import { expect } from 'claude-code/testing'
import { test } from './slow'

import { clockTime, dayTime, spanWords, zoneOfComputer } from '../hooks/format'
import { look } from '../hooks/look'
import type { Memory, Reach } from '../hooks/look'
import { buildModel } from '../hooks/model'
import type { UsageIn } from '../hooks/model'
import { buildSheet, plainName } from '../hooks/sheet'
import { cacheState, loginOf } from '../hooks/rules'
import { USE_KEY } from '../hooks/history'
import { ROW_PREFIX, welcomeOf } from '../hooks/store'
import { textOf } from '../hooks/text'
import { CLOSED, HOUR, MIN, NOW, SEC, UTC24, agents, facts, limits, modelOf, row, sheetOf, usage } from './kit'
import type { Zone } from '../hooks/format'

const val = (s: ReturnType<typeof sheetOf>, key: string) => [...s.chat, ...(s.limits ?? [])].find(l => l.slot === key)?.value

test('a hover answer never says read within 30 seconds while the figures are stale', () => {
  const whats = (s: ReturnType<typeof sheetOf>) => [...s.chat, ...(s.limits ?? [])].filter(l => ['size', 'five', 'week', 'credits'].includes(l.slot)).map(l => l.what)
  const fresh = whats(sheetOf({ usage: usage({ rateLimits: [...limits(), { kind: 'spend_limit', percentUsed: 10 }] }) }))
  expect(fresh.every(w => /(Read at most 30 seconds ago|The app gave it at most 5 minutes ago)\.$/.test(w))).toBe(true)
  const old = whats(sheetOf({ usage: usage({ rateLimits: [...limits(), { kind: 'spend_limit', percentUsed: 10 }] }), usageAt: NOW - 3 * MIN }))
  expect(old.length).toBe(4)
  expect(old.filter(w => !/(Read 3 min ago|The app gave it 3 min ago, with a reply)\.$/.test(w) || /30 seconds|at most/.test(w))).toEqual([])
})

test('the cache hover says the cloud is not seen, so the figure may be too long there', () => {
  expect(sheetOf().chat.find(l => l.slot === 'cheap')?.what).toContain('vaken cannot see the cloud')
})

test('a figure older than 30 seconds says its age', () => {
  const s = sheetOf({ usageAt: NOW - 3 * MIN })
  expect(val(s, 'size')).toBe('20% full · 3 min ago')
  expect(val(s, 'five')).toBe('40% · 3 min ago')
  expect(val(s, 'week')).toBe('20% · 3 min ago')
})

test('a figure at 30 seconds is fresh and at 31 seconds says 31 s', () => {
  expect(val(sheetOf({ usageAt: NOW - 30 * SEC }), 'size')).toBe('20% full')
  expect(val(sheetOf({ usageAt: NOW - 31 * SEC }), 'size')).toBe('20% full · 31 s ago')
})

test('an old figure is not amber, so it never shouts a number that may have changed', () => {
  const s = sheetOf({ usageAt: NOW - 3 * MIN, usage: usage({ rateLimits: limits({ five_hour: 90 }) }) })
  const five = (s.limits ?? [])[0]
  expect([five?.value, five?.tone]).toEqual(['90% · 3 min ago', 'normal'])
})

test('credits and the other rows age together', () => {
  const s = sheetOf({ usageAt: NOW - 2 * HOUR, usage: usage({ rateLimits: limits({ spend_limit: 10 }) }) })
  expect(val(s, 'credits')).toBe('10% · 2 h ago')
})

test('a read that fails keeps the last good figures and they age', async () => {
  const mem = new Map<string, unknown>()
  let at = NOW
  let ok = true
  const reach: Reach = {
    now: async () => at,
    sessionId: async () => 'me',
    get: async k => mem.get(k),
    set: async (k, v) => void mem.set(k, v),
    del: async k => void mem.delete(k),
    keys: async () => [...mem.keys()],
    usage: async () => {
      if (!ok) throw new Error('no usage')
      return usage()
    },
    agents: async () => [],
  }
  const memory: Memory = {}
  const first = await look(reach, UTC24, false, memory)
  expect(buildSheet(first, CLOSED).chat[0]?.value).toBe('20% full')
  ok = false
  at = NOW + 4 * MIN
  const second = await look(reach, UTC24, false, memory)
  expect(buildSheet(second, CLOSED).chat[0]?.value).toBe('20% full · 4 min ago')
})

test('a store that cannot be read gives no session list, never an empty one', async () => {
  const reach: Reach = {
    now: async () => NOW,
    sessionId: async () => 'me',
    get: async () => undefined,
    set: async () => undefined,
    del: async () => undefined,
    keys: async () => {
      throw new Error('store locked')
    },
    usage: async () => usage(),
    agents: async () => [],
  }
  const m = await look(reach, UTC24, false, {})
  expect(m.sessionsRead).toBe(false)
  expect(buildSheet(m, CLOSED).sessions.empty).toBe('Could not read the list')
})

test('no usage at all says Not reported and hides the limits', () => {
  const s = sheetOf({ usage: undefined, usageAt: undefined })
  expect(val(s, 'size')).toBe('Not reported')
  expect(s.limits).toBeUndefined()
  expect(s.chat[0]?.bar).toBeUndefined()
  expect(val(s, 'cheap')).toBe('known after a reply')
})

test('a context with no size says Not reported, not zero', () => {
  const s = sheetOf({ usage: usage({ context: { window: 200_000 } }) })
  expect([val(s, 'size'), s.chat[0]?.detail, s.chat[0]?.bar]).toEqual(['Not reported', undefined, undefined])
})

test('a limit with no figure says Not reported, and one with no reset time has no detail', () => {
  const none = sheetOf({ usage: usage({ rateLimits: [{ kind: 'five_hour', percentUsed: Number.NaN }, { kind: 'seven_day', percentUsed: 20 }] }) })
  expect(val(none, 'five')).toBe('Not reported')
  // With no reset time there is nothing to show under the pointer
  expect((none.limits ?? []).map(l => l.detail)).toEqual([undefined, undefined])
})

test('the helper count is hidden when the agent list cannot be read', () => {
  expect(modelOf({ agents: undefined }).helpers).toBeUndefined()
})

test('cache on a plan lasts an hour, to the minute', () => {
  const at = (ago: number) => cacheState('plan', NOW - ago, NOW)
  expect(at(59 * MIN)).toEqual({ kind: 'warm', minutes: 1 })
  expect(at(59 * MIN + 1)).toEqual({ kind: 'warm', minutes: 1 })
  expect(at(60 * MIN - 1)).toEqual({ kind: 'warm', minutes: 1 })
  expect(at(60 * MIN)).toEqual({ kind: 'cold' })
  expect(at(0)).toEqual({ kind: 'warm', minutes: 60 })
})

test('cache lasts five minutes in overage and with an API key, to the minute (and in the cloud, which no call tells the pane of today)', () => {
  for (const login of ['overage', 'api', 'cloud'] as const) {
    expect(cacheState(login, NOW - 4 * MIN, NOW)).toEqual({ kind: 'warm', minutes: 1 })
    expect(cacheState(login, NOW - 5 * MIN + 1, NOW)).toEqual({ kind: 'warm', minutes: 1 })
    expect(cacheState(login, NOW - 5 * MIN, NOW)).toEqual({ kind: 'cold' })
  }
})

test('the login type follows what the limits say', () => {
  expect(loginOf(limits(), false)).toBe('plan')
  expect(loginOf([], false)).toBe('api')
  expect(loginOf(undefined, false)).toBe('api')
  expect(loginOf(limits({ five_hour: 100 }), false)).toBe('overage')
  // Credit spent earlier says nothing while the plan's own windows have room
  expect(loginOf(limits({ spend_limit: 5 }), false)).toBe('plan')
  expect(loginOf(limits(), true)).toBe('cloud')
})

test('the model picks the cache rule from the login', () => {
  const reply = [row('me', { lastReplyAt: NOW - 10 * MIN })]
  expect(modelOf({ rows: reply }).chat.cache).toEqual({ kind: 'warm', minutes: 50 })
  expect(modelOf({ rows: reply, heard: true, usage: usage({ rateLimits: [] }) }).chat.cache, 'a reply brought no limits: an API key').toEqual({ kind: 'cold' })
  expect(modelOf({ rows: reply, usage: usage({ rateLimits: limits({ five_hour: 100 }) }) }).chat.cache).toEqual({ kind: 'cold' })
  expect(modelOf({ rows: reply, cloud: true }).chat.cache).toEqual({ kind: 'cold' })
})

test('estimates are marked about or at an estimate', () => {
  expect(sheetOf().chat[1]?.value.startsWith('about')).toBe(true)
  expect(sheetOf().chat[1]?.what).toContain('estimate')
})

test('no session state, however many sessions wait, opens a group above This chat', () => {
  const rows = [row('me', { state: 'waiting', lastReplyAt: NOW - MIN }), row('s1', { state: 'waiting', title: 'Other' }), row('s2', { state: 'new' })]
  const s = sheetOf({ rows })
  expect(Object.keys(s)).not.toContain('needs')
  expect(s.sessions.lines.map(l => l.title).sort()).toEqual(['Other', 'app-s2'])
})

test('edge no sessions at all draws the groups that need none', () => {
  const s = sheetOf({ rows: [], self: '' })
  expect([s.sessions.lines.length, s.sessions.empty]).toEqual([0, 'No other sessions yet'])
  expect(s.chat.length).toBe(2)
})

test('edge one other session', () => {
  const s = sheetOf({ rows: [row('me', { lastReplyAt: NOW - MIN }), row('s1', { state: 'working' })] })
  expect([s.sessions.label, s.sessions.lines.length, s.sessions.more, s.sessions.empty]).toEqual(['Sessions 1', 1, undefined, undefined])
})

test('edge twenty sessions show five and Show more', () => {
  const many = Array.from({ length: 20 }, (_, i) => row(`s${String(i).padStart(2, '0')}`, { state: 'done', at: NOW - i * SEC }))
  const s = sheetOf({ rows: [row('me', { lastReplyAt: NOW - MIN }), ...many] })
  expect([s.sessions.label, s.sessions.lines.length, s.sessions.more]).toEqual(['Sessions 20', 5, 'Show more'])
})

test('edge a missing 5 hour row leaves the others', () => {
  const s = sheetOf({ usage: usage({ rateLimits: [{ kind: 'seven_day', percentUsed: 20, resetsAt: '2026-11-30T17:00:00Z' }] }) })
  expect((s.limits ?? []).map(l => [l.label, l.value])).toEqual([['Current session', 'Not reported'], ['Weekly limits', '20% used']])
})

test('edge the clock moves back and nothing goes negative or wrong', () => {
  const s = sheetOf({ usageAt: NOW + 10 * MIN, rows: [row('me', { lastReplyAt: NOW + 5 * MIN })] })
  expect(val(s, 'size')).toBe('20% full')
  expect(val(s, 'cheap')).toBe('known after a reply')
})

test('edge a broken store row shows one line and the rest still draws', () => {
  const m = buildModel(facts({ rows: [row('me', { lastReplyAt: NOW - MIN }), { id: 'x', bad: true }, row('s1', { state: 'done' })] }))
  const s = buildSheet(m, CLOSED)
  expect(s.sessions.lines.map(l => [l.title, l.bad]).sort()).toEqual([['Could not draw this part', true], ['app-s1', false]])
})

test('edge a broken row shows as one line in Sessions', () => {
  const s = sheetOf({ rows: [row('me', { lastReplyAt: NOW - MIN }), { id: 'x', bad: true }] })
  expect(s.sessions.lines.map(l => [l.title, l.bad])).toEqual([['Could not draw this part', true]])
})

test('a welcome back counts only what finished and what failed', () => {
  const rows = [row('a', { state: 'new', at: NOW - MIN }), row('b', { state: 'waiting', at: NOW - MIN })]
  expect(Object.keys(welcomeOf(rows, NOW - 2 * HOUR, NOW)).sort()).toEqual(['failed', 'finished', 'since', 'span'])
  expect(welcomeOf(rows, NOW - 2 * HOUR, NOW).finished).toBe(0)
})

const NY: Zone = { hour12: false, timeZone: 'America/New_York' }
const STO: Zone = { hour12: false, timeZone: 'Europe/Stockholm' }

test('times follow the zone, in the 24 hour form the pane uses and in 12 hour form were it asked for', () => {
  expect(clockTime(Date.parse('2026-11-30T14:05:00Z'), UTC24)).toBe('14:05')
  expect(clockTime(Date.parse('2026-11-30T14:05:00Z'), { hour12: true, timeZone: 'UTC' })).toBe('2:05 PM')
  expect(clockTime(Date.parse('2026-11-30T14:05:00Z'), NY)).toBe('09:05')
  expect(clockTime(Date.parse('2026-11-30T00:05:00Z'), { hour12: true, timeZone: 'UTC' })).toBe('12:05 AM')
})

test('daylight saving ending repeats an hour and the clock times show it', () => {
  expect(clockTime(Date.parse('2026-11-01T05:30:00Z'), NY)).toBe('01:30')
  expect(clockTime(Date.parse('2026-11-01T06:30:00Z'), NY)).toBe('01:30')
  expect(clockTime(Date.parse('2026-10-25T00:30:00Z'), STO)).toBe('02:30')
  expect(clockTime(Date.parse('2026-10-25T01:30:00Z'), STO)).toBe('02:30')
  expect(clockTime(Date.parse('2026-10-25T02:30:00Z'), STO)).toBe('03:30')
})

test('daylight saving starting skips an hour and a break across it is counted in real time', () => {
  expect(clockTime(Date.parse('2026-03-08T06:59:00Z'), NY)).toBe('01:59')
  expect(clockTime(Date.parse('2026-03-08T07:00:00Z'), NY)).toBe('03:00')
  expect(spanWords(Date.parse('2026-03-08T08:00:00Z') - Date.parse('2026-03-08T06:00:00Z'))).toBe('2 h')
  // From a day on, days and hours: never "110 h 20 min"
  expect([spanWords(24 * HOUR), spanWords(25 * HOUR + 20 * MIN), spanWords(110 * HOUR + 20 * MIN)]).toEqual(['1 day', '1 day 1 h', '4 days 14 h'])
})

test('a day name appears for another day and not for today across a zone change', () => {
  const now = Date.parse('2026-11-01T12:00:00Z')
  expect(dayTime(Date.parse('2026-11-01T14:00:00Z'), now, NY)).toBe('09:00')
  expect(dayTime(Date.parse('2026-11-03T14:00:00Z'), now, NY)).toBe('Tue 09:00')
})

test('the model reads the fixed zone it is given', () => {
  const s = sheetOf({ zone: NY, usage: usage({ rateLimits: limits({ five_hour: 100 }, '2026-11-30T15:00:00Z') }) })
  expect(s.chat.concat(s.limits ?? []).some(l => l.value === 'Limit reached · resets 10:00')).toBe(true)
  expect(agents('running').length).toBe(1)
})

test('a Team or Enterprise login reports windows like any subscription and follows the hour rule until a limit is reached', () => {
  const seven = [{ kind: 'seven_day', percentUsed: 12 }]
  expect(loginOf(seven, false)).toBe('plan')
  expect(cacheState(loginOf(seven, false), NOW - 10 * MIN, NOW)).toEqual({ kind: 'warm', minutes: 50 })
  expect(loginOf([...seven, { kind: 'spend_limit', percentUsed: 3 }], false)).toBe('plan')
  expect(loginOf([{ kind: 'seven_day', percentUsed: 100 }], false)).toBe('overage')
})

test('a gateway that reports only an unspent spend limit follows the short rule, not the plan rule', () => {
  expect(loginOf([{ kind: 'spend_limit', percentUsed: 0 }], false)).toBe('api')
  expect(loginOf([{ kind: 'spend_limit', percentUsed: 4 }], false)).toBe('overage')
})

test('a missing 5 hour figure shows the last one the app gave in the window, with its age', () => {
  const week = [{ kind: 'seven_day', percentUsed: 20, resetsAt: '2026-11-30T17:00:00Z' }]
  const s = sheetOf({ usage: usage({ rateLimits: week }), history: [{ at: NOW - 3 * HOUR, five: 5, fiveEnds: (NOW + HOUR) / MIN }, { at: NOW - 40 * MIN, five: 12, week: 20, fiveEnds: (NOW + HOUR) / MIN }] })
  const five = (s.limits ?? [])[0]
  expect([five?.label, five?.value, five?.bar, five?.tone]).toEqual(['Current session', '12% · 40 min ago', 12, 'normal'])
  expect(five?.detail).toBe('Resets 13:00')
})

test('a kept 5 hour figure whose window ended, or may have, is not shown', () => {
  const week = [{ kind: 'seven_day', percentUsed: 20, resetsAt: '2026-11-30T17:00:00Z' }]
  for (const fiveEnds of [(NOW - MIN) / MIN, undefined]) {
    const s = sheetOf({ usage: usage({ rateLimits: week }), history: [{ at: NOW - 4.5 * HOUR, five: 80, ...(fiveEnds === undefined ? {} : { fiveEnds }) }] })
    expect((s.limits ?? [])[0]?.value).toBe('Not reported')
  }
})

test('a chat with no limit figures since the app started shows the week another session wrote, with its age', () => {
  const s = sheetOf({ usage: usage({ rateLimits: [] }), history: [{ at: NOW - 2 * HOUR, week: 30 }, { at: NOW - 20 * MIN, week: 41 }] })
  const week = (s.limits ?? []).find(l => l.label === 'Weekly limits')
  expect(week?.value).toBe('41% · 20 min ago')
  expect(s.folds.limits.summary).not.toBe('Not reported')
})

test('a kept week figure from before the week ended is not shown', () => {
  const s = sheetOf({ usage: usage({ rateLimits: [] }), history: [{ at: NOW - 2 * HOUR, week: 80, ends: (NOW - HOUR) / MIN }] })
  expect((s.limits ?? []).find(l => l.label === 'Weekly limits')?.value).toBe('Not reported')
})

test('a reported 5 hour figure wins over a kept one', () => {
  const s = sheetOf({ history: [{ at: NOW - 40 * MIN, five: 3 }] })
  expect((s.limits ?? [])[0]?.value).not.toContain('ago')
})

test('chat size uses the window the app measures this chat against, read again only after a while', async () => {
  const mem = new Map<string, unknown>()
  let at = NOW
  const asked: boolean[] = []
  const reach: Reach = {
    now: async () => at,
    sessionId: async () => 'me',
    get: async k => mem.get(k),
    set: async (k, v) => void mem.set(k, v),
    del: async k => void mem.delete(k),
    keys: async () => [...mem.keys()],
    usage: async window => {
      asked.push(window)
      return usage({ context: { tokens: 82_000, window: 1_000_000, percent: 8, ...(window ? { real: 200_000 } : {}) } })
    },
    agents: async () => [],
  }
  const memory: Memory = {}
  const first = buildSheet(await look(reach, UTC24, false, memory), CLOSED).chat[0]
  expect([first?.value, first?.detail]).toEqual(['41% full', '82k of 200k'])
  at = NOW + MIN
  expect(buildSheet(await look(reach, UTC24, false, memory), CLOSED).chat[0]?.value).toBe('41% full')
  at = NOW + 6 * MIN
  await look(reach, UTC24, false, memory)
  expect(asked).toEqual([true, false, true])
})

test('without a real window the model window stands', () => {
  const s = sheetOf({ usage: usage({ context: { tokens: 82_000, window: 1_000_000, percent: 8 } }) })
  expect(val(s, 'size')).toBe('8% full')
})

test('a limit figure the app gave more than five minutes ago says its age on its row, and a newer share or a helper that got further keeps it plain', () => {
  // The app gives limit figures only with a reply: a chat quiet for 12 minutes shows figures 12 minutes old
  const quiet = [row('me', { state: 'done', lastReplyAt: NOW - 12 * MIN })]
  const week = (s: ReturnType<typeof sheetOf>) => (s.limits ?? []).find(l => l.slot === 'week')?.value
  expect(week(sheetOf({ rows: quiet }))).toBe('20% · 12 min ago')
  // At five minutes it is still plain
  expect(week(sheetOf({ rows: [row('me', { state: 'done', lastReplyAt: NOW - 5 * MIN })] }))).toBe('20% used')
  // Another session wrote this share a minute ago, so it is new
  expect(week(sheetOf({ rows: quiet, history: [{ at: NOW - MIN, week: 20 }] }))).toBe('20% used')
  // A share written long ago dates the figure no later than this chat's own reply
  expect(week(sheetOf({ rows: quiet, history: [{ at: NOW - HOUR, week: 20 }] }))).toBe('20% · 12 min ago')
  // The look dates the figures by a helper's reply too; a turn that only just began has brought none
  expect(week(sheetOf({ rows: quiet, givenAt: NOW - MIN }))).toBe('20% used')
  expect(week(sheetOf({ rows: [row('me', { state: 'working', lastReplyAt: NOW - 12 * MIN })] }))).toBe('20% · 12 min ago')
  // With no reply yet only the shared history can date them
  expect(week(sheetOf({ rows: [row('me', { state: 'new' })], history: [{ at: NOW - 4 * HOUR, week: 20 }] }))).toBe('20% · 4 h ago')
  // Nothing dates it: it is never shown as a new one, open or closed, and no run-out is drawn from it
  const unknown = sheetOf({ rows: [row('me', { state: 'new' })] })
  expect([week(unknown), unknown.folds.limits.age]).toEqual(['20% · may be old', '\u00a0· old?'])
})

test('/vaken gives each limit its reset time and the age of the figure itself, never the age of the look', () => {
  const text = (s: ReturnType<typeof sheetOf>) => textOf(s).split('\n').filter(l => /^(Current session|Weekly limits)/.test(l))
  expect(text(sheetOf()).every(l => l.includes('Resets 17:00.') && l.includes('The app gave it at most 5 minutes ago.'))).toBe(true)
  const old = text(sheetOf({ rows: [row('me', { state: 'done', lastReplyAt: NOW - 3 * HOUR })] }))
  expect(old.every(l => l.includes('Resets 17:00.') && l.includes('The app gave it 3 h ago') && !l.includes('30 seconds'))).toBe(true)
  // Nothing tells how old a figure is before this chat's first reply, so it claims nothing
  expect(text(sheetOf({ rows: [row('me', { state: 'new' })] })).every(l => l.includes('its age is not known'))).toBe(true)
})

test('a model week and Extra usage say their age too, and an old high one still needs the person while its window runs', () => {
  const s = sheetOf({ rows: [row('me', { state: 'done', lastReplyAt: NOW - 3 * HOUR })], usage: usage({ rateLimits: limits({ seven_day_opus: 90, spend_limit: 80 }) }) })
  const of = (key: string) => s.limits?.find(l => l.slot === key)
  expect([of('seven_day_opus')?.value, of('seven_day_opus')?.tone]).toEqual(['90% · 3 h ago', 'warn'])
  expect([of('credits')?.value, of('credits')?.tone]).toEqual(['80% · 3 h ago', 'warn'])
})

test('times are in 24-hour form', () => {
  expect(zoneOfComputer().hour12).toBe(false)
})

test('a chat that had replies vaken never saw is not a new one', () => {
  const s = sheetOf({ rows: [row('me', { state: 'new' })], usage: usage({ context: { tokens: 130_000, window: 200_000, percent: 65 } }) })
  expect(s.presses.map(p => p.slot)).toEqual([])
  expect(s.chat.find(l => l.slot === 'cheap')?.value).toBe('known after a reply')
})

test('a date at the end of a folder name is kept, a worktree code is not', () => {
  expect(['report-202412', 'invoice-123456', 'the-facade', 'tidy-notes-1c413a'].map(plainName)).toEqual(['report-202412', 'invoice-123456', 'the-facade', 'tidy-notes'])
})

// One computer's store, read and written by looks of several sessions
const shared = () => {
  const mem = new Map<string, unknown>()
  const clock = { at: NOW }
  const reachOf = (id: string, read: (window: boolean) => UsageIn): Reach => ({
    now: async () => clock.at, sessionId: async () => id, get: async k => mem.get(k), set: async (k, v) => void mem.set(k, JSON.parse(JSON.stringify(v))),
    del: async k => void mem.delete(k), keys: async () => [...mem.keys()], usage: async w => read(w), agents: async () => [],
  })
  return { mem, clock, reachOf }
}

test('a reached limit stays reached, amber and open until it resets, however old the figure is', () => {
  const s = sheetOf({ rows: [row('me', { state: 'done', lastReplyAt: NOW - 3 * HOUR })], usage: usage({ rateLimits: limits({ five_hour: 100 }) }) })
  expect([val(s, 'five'), s.folds.limits.open]).toEqual(['Limit reached · resets 17:00', true])
})

test('99.6% in one session is never a reached limit in another', async () => {
  const { clock, reachOf } = shared()
  await look(reachOf('a', () => usage({ rateLimits: limits({ five_hour: 99.6 }) })), UTC24, false, { heard: NOW })
  clock.at += MIN
  const b = await look(reachOf('b', () => usage({ rateLimits: limits({ five_hour: 90 }) })), UTC24, false, {})
  expect([b.limits.five?.percent, b.chat.login]).toEqual([99, 'plan'])
})

test('a chat that had a reply and got no limits takes none from another login', async () => {
  const { reachOf } = shared()
  await look(reachOf('plan', () => usage()), UTC24, false, { heard: NOW })
  const before = await look(reachOf('new', () => usage({ rateLimits: [] })), UTC24, false, {})
  expect(before.limits.week?.kept, 'before its first reply it shows the newest reading on this computer').toBe(true)
  const after = await look(reachOf('key', () => usage({ rateLimits: [] })), UTC24, false, { heard: NOW })
  expect([after.limits.five, after.limits.week]).toEqual([undefined, undefined])
})

test('a helper dates the limits only when it got further, and after a sleep no later than the look before it', async () => {
  const { clock, reachOf } = shared()
  const memory: Memory = { heard: NOW, repliedAt: NOW }
  let tokens = 1
  const r: Reach = { ...reachOf('me', () => usage()), agents: async () => [{ id: 'h', status: 'running', description: 'x', tokenCount: tokens }] }
  const week = async () => val(buildSheet(await look(r, UTC24, false, memory), CLOSED), 'week')
  const go = async (ms: number) => {
    for (let left = ms; left > 0; left -= 30_000) {
      clock.at += 30_000
      await look(r, UTC24, false, memory)
    }
  }
  await week()
  await go(HOUR)
  expect(await week(), 'it stood still').toBe('20% · 1 h ago')
  tokens = 2
  clock.at += 30_000
  expect(await week(), 'it got further').toBe('20% used')
  tokens = 3
  clock.at += 3 * HOUR
  expect(await week(), 'the computer slept').toBe('20% · 3 h ago')
})

test('after a switch of model the chat is measured against the new window at the next look', async () => {
  const { clock, reachOf } = shared()
  let window = 200_000
  const r = reachOf('me', ask => usage({ context: { tokens: 150_000, window, ...(ask ? { real: window } : {}) } }))
  const memory: Memory = {}
  expect((await look(r, UTC24, false, memory)).chat.percent).toBe(75)
  window = 1_000_000
  clock.at += 30_000
  expect((await look(r, UTC24, false, memory)).chat.percent).toBe(15)
})

test('one model\'s full week leaves the cheap time as it is', () => {
  expect(modelOf({ usage: usage({ rateLimits: limits({ seven_day_opus: 100 }) }) }).chat.login).toBe('plan')
})

test('this chat is never called another session', () => {
  expect(sheetOf({ agents: agents('running', 'completed') }).sessions.lines[0]?.what).not.toContain('Another session')
})

test('a chat opened again on a plan keeps its cheap hour before its first reply', async () => {
  const { mem, clock, reachOf } = shared()
  const id = `${ROW_PREFIX}me`
  mem.set(id, row('me', { state: 'done', lastReplyAt: NOW }))
  await look(reachOf('me', () => usage()), UTC24, false, { heard: NOW })
  clock.at += 10 * MIN
  const again = await look(reachOf('me', () => usage({ context: { tokens: 120_000, window: 200_000, percent: 60 }, rateLimits: [] })), UTC24, false, {})
  expect(again.chat.cache).toEqual({ kind: 'warm', minutes: 50 })
  expect(buildSheet(again, CLOSED).presses).toEqual([])
  // With no figure from any chat nothing tells a plan from an API key: it waits for a reply, until an hour has passed
  mem.delete(USE_KEY)
  const alone = async () => (await look(reachOf('me', () => usage({ rateLimits: [] })), UTC24, false, {})).chat.cache.kind
  expect(await alone()).toBe('unknown')
  clock.at += HOUR
  expect(await alone()).toBe('cold')
})

test('a reached limit taken from another chat gives the short cheap time too', () => {
  const m = modelOf({ rows: [row('me', { lastReplyAt: NOW - 10 * MIN })], usage: usage({ rateLimits: [] }), history: [{ at: NOW - 10 * MIN, five: 100, week: 50, fiveEnds: (NOW + HOUR) / MIN }] })
  expect([m.limits.five?.percent, m.chat.login, m.chat.cache.kind]).toEqual([100, 'overage', 'cold'])
})

test('a store that cannot be read, or that dropped the row, takes no age away', async () => {
  const { mem, clock, reachOf } = shared()
  const all = usage({ rateLimits: limits({ seven_day: 60, seven_day_opus: 70, spend_limit: 30 }, '2026-12-03T12:00:00Z') })
  const r = reachOf('me', () => all)
  const memory: Memory = { heard: NOW, repliedAt: NOW }
  await look(r, UTC24, false, memory)
  const fail = async () => { throw new Error('no store') }
  const said = async (x: Reach) => {
    const s = buildSheet(await look(x, UTC24, false, memory), CLOSED)
    return [...['week', 'seven_day_opus', 'credits', 'cheap'].map(k => val(s, k)), s.folds.limits.age]
  }
  clock.at += 3 * HOUR
  expect(await said({ ...r, get: fail, set: fail, keys: fail })).toEqual(['60% · 3 h ago', '70% · 3 h ago', '30% · 3 h ago', 'Full cost now', '\u00a0· 3h ago'])
  clock.at += 22 * HOUR
  mem.clear()
  expect(await said(r)).toEqual(['60% · 25 h ago', '70% · 25 h ago', '30% · 25 h ago', 'Full cost now', '\u00a0· 1d ago'])
})

test('when the figures cannot be read the closed lines say their age too', async () => {
  const { clock, reachOf } = shared()
  const memory: Memory = { heard: NOW, repliedAt: NOW }
  await look(reachOf('me', () => usage()), UTC24, false, memory)
  clock.at += 2 * MIN
  const s = buildSheet(await look(reachOf('me', () => { throw new Error('no usage') }), UTC24, false, memory), CLOSED)
  expect([s.folds.chat.summary, s.folds.chat.age, s.folds.limits.summary, s.folds.limits.age]).toEqual(['20% full', '\u00a0· 2m ago', '40%', '\u00a0· 2m ago'])
})

test('limits read long after the reply they came with are dated by the reply, here and in the history', async () => {
  const { mem, clock, reachOf } = shared()
  const memory: Memory = { heard: NOW, repliedAt: NOW }
  await look(reachOf('me', () => { throw new Error('no usage') }), UTC24, false, memory)
  clock.at += 40 * MIN
  const s = buildSheet(await look(reachOf('me', () => usage()), UTC24, false, memory), CLOSED)
  expect(val(s, 'week')).toBe('20% · 40 min ago')
  expect((mem.get(USE_KEY) as { at: number }[]).map(x => x.at)).toEqual([NOW])
})

test('a closed line with an age says the share alone, as its open row does, so nothing is cut or read as time left', () => {
  const s = sheetOf({ rows: [row('me', { state: 'done', lastReplyAt: NOW - 12 * HOUR })], usage: usage({ rateLimits: limits({ five_hour: 5, seven_day: 22 }) }) })
  expect([s.folds.limits.summary, s.folds.limits.age]).toEqual(['22%', '\u00a0· 12h ago'])
})
