// The shortest form of faults the made-up days (tests/days) found: each is what a person would have seen go wrong.
import { expect } from 'claude-code/testing'
import { test } from './slow'

import { USE_KEY } from '../hooks/history'
import { look } from '../hooks/look'
import type { Memory, Reach } from '../hooks/look'
import type { AgentIn, RateLimit, UsageIn } from '../hooks/model'
import { LOOK_MS } from '../hooks/rules'
import { buildSheet } from '../hooks/sheet'
import { ROW_PREFIX, shareRow } from '../hooks/store'
import type { Row } from '../hooks/store'
import { CLOSED, HOUR, MIN, NOW, SEC, UTC24, clockAt, engine, row, sheetOf, usage } from './kit'

const WEEK_A = '2026-12-03T10:00:00Z'
const WEEK_B = '2026-12-05T22:30:00Z'
const FIVE = '2026-11-30T16:00:00Z'
const plan = (five: number | undefined, week: number, ends = WEEK_A): RateLimit[] => [
  ...(five === undefined ? [] : [{ kind: 'five_hour', percentUsed: five, resetsAt: FIVE }]),
  { kind: 'seven_day', percentUsed: week, resetsAt: ends },
]

// A chat looked at by hand: what the app says, the clock and the store are the test's
function chat(limits: RateLimit[]) {
  const c = { at: NOW, limits, asked: undefined as number | undefined, agents: [] as AgentIn[], reads: true, mem: {} as Memory, store: new Map<string, unknown>() }
  const said = (): UsageIn => usage({ rateLimits: c.limits, ...(c.asked === undefined ? {} : { promptCache: { ttl: '1h', expiresAt: c.asked + HOUR } }) })
  const r: Reach = {
    now: async () => c.at,
    sessionId: async () => 'me',
    get: async k => c.store.get(k),
    set: async (k, v) => void c.store.set(k, v),
    del: async k => void c.store.delete(k),
    keys: async () => [...c.store.keys()],
    usage: async () => {
      if (!c.reads) throw new Error('no usage')
      return said()
    },
    agents: async () => c.agents,
  }
  const see = async (after = 0) => {
    c.at += after
    const sheet = buildSheet(await look(r, UTC24, false, c.mem), CLOSED)
    return Object.fromEntries([...sheet.chat, ...(sheet.limits ?? [])].map(l => [l.slot, l.value]))
  }
  return { c, see }
}

test("the app's own time of the last request dates the limits, in the middle of a turn too", async () => {
  const { c, see } = chat(plan(40, 20))
  c.asked = NOW - 12 * MIN
  expect((await see()).five).toBe('40% · 12 min ago')
  c.asked = NOW + 10 * SEC
  expect((await see(LOOK_MS)).five).toBe('40% used')
})

test("until when a reply is cheap is the app's own time, whatever the login's rule says", async () => {
  const { c, see } = chat(plan(40, 20))
  c.asked = NOW - 20 * MIN
  expect((await see()).cheap).toBe('about 40 min left')
  expect((await see(41 * MIN)).cheap).toBe('Full cost now')
})

test('after a switch of account a look that cannot read the figures never goes back to the old account', async () => {
  const { c, see } = chat(plan(2, 27))
  c.asked = NOW
  expect((await see()).five).toBe('2% used')
  c.limits = plan(undefined, 56, WEEK_B)
  c.asked = NOW + 10 * SEC
  expect((await see(LOOK_MS)).five).toBe('Not reported')
  c.reads = false
  const later = await see(2 * MIN)
  expect(later.five).toBe('Not reported')
  expect(later.week).toBe('56% · 2 min ago')
})

test('a chat that goes on with an API key in the middle of a turn shows no plan figures', async () => {
  const { c, see } = chat(plan(40, 20))
  c.asked = NOW - MIN
  expect((await see()).five).toBe('40% used')
  c.limits = []
  c.asked = NOW + 10 * SEC
  expect((await see(LOOK_MS)).five).toBe('Not reported')
})

test('a helper that only started makes no old limit look new; one that got an answer does', async () => {
  const { c, see } = chat(plan(40, 20))
  c.store.set(`${ROW_PREFIX}me`, row('me', { lastReplyAt: NOW - 20 * MIN }))
  expect((await see()).five).toBe('40% · 20 min ago')
  c.agents = [{ id: 'h', status: 'running', tokenCount: 0 }]
  expect((await see(LOOK_MS)).five).toBe('40% · 20 min ago')
  c.agents = [{ id: 'h', status: 'running', tokenCount: 900 }]
  expect((await see(LOOK_MS)).five).toBe('40% used')
})

test('a 5-hour figure the app leaves out is the last one this chat got, with its age', async () => {
  const { c, see } = chat(plan(40, 20))
  c.asked = NOW
  await see()
  c.limits = plan(44, 21)
  c.asked = NOW + MIN
  expect((await see(MIN)).five).toBe('44% used')  // too soon after the first to be kept in the history
  c.limits = plan(undefined, 22)
  c.asked = NOW + 4 * MIN
  expect((await see(3 * MIN)).five).toBe('44% · 3 min ago')
})

test('a share of the 5-hour window before is never taken for one of the new window, though it was read after that one began', async () => {
  const { c, see } = chat([{ kind: 'five_hour', percentUsed: 4, resetsAt: '2026-11-30T16:50:00Z' }, { kind: 'seven_day', percentUsed: 20, resetsAt: WEEK_A }])
  const min = (t: string) => Date.parse(t) / MIN
  c.store.set(USE_KEY, [{ at: NOW - 7 * MIN, five: 90, week: 20, ends: min(WEEK_A), fiveEnds: min('2026-11-30T11:55:00Z') }])
  expect((await see()).five).toMatch(/^4%/)
})

test('a clock that was set back leaves the figures without a date, never with a wrong one, until the next reply', async () => {
  const { c, see } = chat(plan(40, 20))
  c.store.set(`${ROW_PREFIX}me`, row('me', { lastReplyAt: NOW }))
  expect((await see()).five).toBe('40% used')
  expect((await see(-2 * HOUR)).five).toBe('40% · may be old')
})

test('a size the app does not give has no age', () => {
  expect(sheetOf({ usage: usage({ context: { window: 200_000 } }), usageAt: NOW - 3 * MIN }).chat.find(l => l.slot === 'size')?.value).toBe('Not reported')
})

test('a session at work whose row was dropped after a day is listed again, a quiet one is not', async () => {
  const store = new Map<string, unknown>()
  const io = { now: async () => NOW, sessionId: async () => 'me', get: async (k: string) => store.get(k), set: async (k: string, v: unknown) => void store.set(k, v), del: async (k: string) => void store.delete(k), keys: async () => [...store.keys()] }
  await shareRow(io, 'me', { working: false, counts: undefined }, 'done', NOW, 'my-app')
  expect(store.size).toBe(0)
  await shareRow(io, 'me', { working: true, turn: true, counts: undefined }, 'done', NOW, 'my-app')
  expect((store.get(`${ROW_PREFIX}me`) as Row).state).toBe('working')
})

for (const [name, kept, after] of [['a turn', undefined, 'working'], ['only its helpers', 'done', 'done']] as const) {
  test(`an update of the plugin while ${name} ran leaves the right state`, async ($, on) => {
    const clock = clockAt(on)
    const world = engine(on, { [`${ROW_PREFIX}me`]: row('me', { state: 'working', ...(kept === undefined ? {} : { rest: kept }) }) })
    const mine = () => (world.mem.get(`${ROW_PREFIX}me`) as Row).state
    // The app has a cheap time only for a chat that got a reply since it was opened
    world.usage.value = usage({ promptCache: { ttl: '1h', expiresAt: NOW + HOUR } })
    await $.session.start({ cwd: '/work/my-app', surface: 'desktop', isInteractive: true })
    await clock.advance(LOOK_MS)
    await clock.settle()
    expect(mine()).toBe(after)
    if (kept !== undefined) return
    await $.turn.complete({ answer: '', durationMs: 1000, isAborted: false, turnId: 't1', reason: 'answer' } as never)
    await clock.settle()
    expect(mine()).toBe('done')
  })
}

test('a chat closed in the middle of a turn and opened again was stopped', async ($, on) => {
  const clock = clockAt(on)
  const world = engine(on, { [`${ROW_PREFIX}me`]: row('me', { state: 'working' }) })
  await $.session.start({ cwd: '/work/my-app', surface: 'desktop', isInteractive: true })
  await clock.settle()
  expect((world.mem.get(`${ROW_PREFIX}me`) as Row).state).toBe('waiting')
})

test('after /clear a pane that is drawn before the next look still knows how old the limits are', async ($, on) => {
  const clock = clockAt(on)
  const world = engine(on)
  await $.session.start({ cwd: '/work/my-app', surface: 'desktop', isInteractive: true })
  world.usage.value = usage({ rateLimits: plan(40, 20), promptCache: { ttl: '1h', expiresAt: NOW + HOUR } })
  await clock.advance(LOOK_MS)
  await clock.settle()
  const five = async () => ((await $.command.run({ command: 'vaken', args: '' })) as unknown as { text: string }).text.split('\n').find(l => l.startsWith('Current session')) ?? ''
  world.mem.delete(USE_KEY)
  world.failSets.value = true  // the history is of no help
  world.id.value = 'next'
  world.usage.value = usage({ rateLimits: plan(40, 20) })
  await five()
  await clock.advance(2 * LOOK_MS)
  await clock.settle()
  expect(await five()).toContain('40% used')
  await clock.advance(10 * MIN)
  await clock.settle()
  expect(await five()).toMatch(/40% · 1[12] min ago/)
})

test('after /clear the last 5-hour figure this window got stands in, not an older one from the history', async ($, on) => {
  const clock = clockAt(on)
  const world = engine(on)
  const five = async () => ((await $.command.run({ command: 'vaken', args: '' })) as unknown as { text: string }).text.split(String.fromCharCode(10)).find(l => l.startsWith('Current session')) ?? ''
  const gives = async (limits: RateLimit[], asked: number) => {
    world.usage.value = usage({ rateLimits: limits, promptCache: { ttl: '1h', expiresAt: asked + HOUR } })
    await clock.advance(LOOK_MS)
    await clock.settle()
  }
  await $.session.start({ cwd: '/work/my-app', surface: 'desktop', isInteractive: true })
  await gives(plan(40, 20), NOW)
  await gives(plan(44, 21), NOW + LOOK_MS)  // too soon after the first to be kept in the history
  world.id.value = 'next'
  world.usage.value = usage({ rateLimits: plan(undefined, 21) })
  await clock.advance(2 * LOOK_MS)
  await clock.settle()
  expect(await five()).toContain('44%')
})

test('a store that takes no writes neither keeps the pane away nor stops its figures', async ($, on) => {
  const clock = clockAt(on)
  const world = engine(on)
  world.failSets.value = true
  world.usage.value = usage({ rateLimits: plan(40, 20) })
  await $.session.start({ cwd: '/work/my-app', surface: 'desktop', isInteractive: true })
  await clock.settle()
  const five = async () => ((await $.command.run({ command: 'vaken', args: '' })) as unknown as { text: string }).text.split('\n').find(l => l.startsWith('Current session')) ?? ''
  expect(await five()).toContain('40%')
  world.usage.value = usage({ rateLimits: plan(47, 21) })
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect(await five()).toContain('47%')
  expect(world.mem.has(USE_KEY)).toBe(false)
  // What it owes is written once the store takes writes again
  world.failSets.value = false
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect((world.mem.get(`${ROW_PREFIX}me`) as Row).title).toBe('my-app')
})
