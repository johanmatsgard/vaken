// The store: small rows with no chat text, rows that expire, the upgrade from the old version, and one welcome back for two windows.
import { expect } from 'claude-code/testing'
import { test } from './slow'

import { limitReset, look } from '../hooks/look'
import { buildModel } from '../hooks/model'
import type { Memory, Reach } from '../hooks/look'
import { ROWS_MAX, ROW_KEEP_MS } from '../hooks/rules'
import { buildSheet } from '../hooks/sheet'
import {
  BACK_PREFIX, LOOK_KEY, ROW_PREFIX, claimWelcome, dropOldClaims, isBad, loadRows, needOf, parseRow, removeOldKeys, titleOf, welcomeOf, writeRow,
} from '../hooks/store'
import type { Io } from '../hooks/store'
import { CLOSED, HOUR, MIN, NOW, UTC24, limits, row, usage } from './kit'

const memoryIo = (mem: Map<string, unknown>, id = 'me', clock: { at: number } = { at: NOW }): Io => ({
  now: async () => clock.at,
  sessionId: async () => id,
  get: async k => mem.get(k),
  set: async (k, v) => void mem.set(k, JSON.parse(JSON.stringify(v))),
  del: async k => void mem.delete(k),
  keys: async () => [...mem.keys()],
})

const windowOf = (mem: Map<string, unknown>, id: string, clock: { at: number }) => {
  const io = memoryIo(mem, id, clock)
  const reach: Reach = { ...io, usage: async () => usage(), agents: async () => [] }
  const memory: Memory = {}
  return { reach, memory, look: () => look(reach, UTC24, false, memory) }
}

test('a row holds a title, a state, counts and times and nothing else', async () => {
  const mem = new Map<string, unknown>()
  const io = memoryIo(mem)
  await writeRow(io, 'me', { title: 'app', state: 'done', done: 2, total: 4, lastReplyAt: NOW }, NOW)
  const stored = mem.get(`${ROW_PREFIX}me`) as Record<string, unknown>
  expect(Object.keys(stored).sort()).toEqual(['at', 'done', 'id', 'lastReplyAt', 'since', 'state', 'title', 'total'])
})

test('a stored value with chat text in it is not kept when read back', () => {
  const r = parseRow('x', { title: 'app', state: 'done', at: NOW, text: 'secret words', answer: 'more secret words' })
  expect(JSON.stringify(r)).not.toContain('secret')
})

test('rows older than a day are deleted when read', async () => {
  const mem = new Map<string, unknown>()
  const io = memoryIo(mem)
  await writeRow(io, 'old', { title: 'old', state: 'done' }, NOW - 25 * HOUR)
  await writeRow(io, 'new', { title: 'new', state: 'done' }, NOW - 23 * HOUR)
  const rows = await loadRows(io, NOW)
  expect(rows.map(r => r.id)).toEqual(['new'])
  expect([...mem.keys()]).toEqual([`${ROW_PREFIX}new`])
})

test('twenty sessions stay small and a hundred are cut to the cap', async () => {
  const mem = new Map<string, unknown>()
  const io = memoryIo(mem)
  for (let i = 0; i < 20; i += 1) await writeRow(io, `s${i}`, { title: `a-long-folder-name-number-${i}`, state: 'working', done: 3, total: 5, lastReplyAt: NOW }, NOW - i * 1000)
  const bytes = [...mem.entries()].reduce((n, [k, v]) => n + k.length + JSON.stringify(v).length, 0)
  expect(mem.size).toBe(20)
  expect(bytes).toBeLessThan(6000)
  for (let i = 20; i < 100; i += 1) await writeRow(io, `s${i}`, { title: 't', state: 'done' }, NOW - i * 1000)
  expect((await loadRows(io, NOW)).length).toBe(ROWS_MAX)
  expect([...mem.keys()].length).toBe(ROWS_MAX)
})

test('a row that cannot be read is marked bad and the others load', async () => {
  const mem = new Map<string, unknown>([[`${ROW_PREFIX}x`, 'garbage'], [`${ROW_PREFIX}y`, { title: 3, state: 'done', at: NOW }]])
  await writeRow(memoryIo(mem), 'ok', { title: 'ok', state: 'done' }, NOW)
  const rows = await loadRows(memoryIo(mem), NOW)
  expect(rows.map(r => [r.id, isBad(r)]).sort()).toEqual([['ok', false], ['x', true], ['y', true]])
})

test('a row that cannot be read but has an old time is deleted after a day', async () => {
  const mem = new Map<string, unknown>([[`${ROW_PREFIX}old`, { title: 3, state: 'done', at: NOW - ROW_KEEP_MS - 1 }], [`${ROW_PREFIX}new`, { title: 3, state: 'done', at: NOW }]])
  const rows = await loadRows(memoryIo(mem), NOW)
  expect(rows.map(r => r.id)).toEqual(['new'])
  expect(mem.has(`${ROW_PREFIX}old`)).toBe(false)
})

test('counts that do not add up are dropped, not shown', () => {
  const r = parseRow('x', { title: 'a', state: 'done', at: NOW, done: 9, total: 4 })
  expect(isBad(r) ? undefined : [r.done, r.total]).toEqual([4, 4])
  const none = parseRow('x', { title: 'a', state: 'done', at: NOW, done: 1, total: 0 })
  expect(isBad(none) ? undefined : none.total).toBeUndefined()
})

test('a title is the last part of the folder path and is cut', () => {
  expect(titleOf('/work/my-app')).toBe('my-app')
  expect(titleOf('C:\\work\\my-app\\')).toBe('my-app')
  expect(titleOf('x'.repeat(100)).length).toBe(60)
})

test('a new state sets the time it began and the same state keeps it', async () => {
  const mem = new Map<string, unknown>()
  const io = memoryIo(mem)
  await writeRow(io, 'me', { title: 'a', state: 'waiting' }, NOW)
  const again = await writeRow(io, 'me', { state: 'waiting' }, NOW + MIN)
  expect(again.since).toBe(NOW)
  const changed = await writeRow(io, 'me', { state: 'done' }, NOW + 2 * MIN)
  expect(changed.since).toBe(NOW + 2 * MIN)
})

test('a start removes the old version keys, also those a chat still on the old version wrote back, and keeps the rest', async () => {
  const mem = new Map<string, unknown>([['cockpit:session:a', 1], ['cockpit:setting:b', 2], ['other:keep', 3]])
  const io = memoryIo(mem)
  expect(await removeOldKeys(io)).toBe(2)
  expect([...mem.keys()].sort()).toEqual(['other:keep'])
  mem.set('cockpit:later', 4)
  expect(await removeOldKeys(io)).toBe(1)
  expect([...mem.keys()]).toEqual(['other:keep'])
})

test('a fresh store upgrades with nothing to remove', async () => {
  const mem = new Map<string, unknown>()
  expect(await removeOldKeys(memoryIo(mem))).toBe(0)
  expect(mem.size).toBe(0)
})

test('welcome back counts what changed since the last look', () => {
  const rows = [row('a', { state: 'done', at: NOW - MIN }), row('b', { state: 'done', at: NOW - 2 * MIN }), row('c', { state: 'waiting', at: NOW - 3 * MIN, since: NOW - 40 * MIN }), row('d', { state: 'failed', at: NOW - 4 * MIN }), row('e', { state: 'done', at: NOW - MIN, since: NOW - 3 * HOUR })]
  const w = welcomeOf(rows, NOW - 2 * HOUR, NOW)
  expect([w.span, w.finished, w.failed]).toEqual([2 * HOUR, 2, 1])
})

test('two windows side by side show one welcome back, even after a two hour jump', async () => {
  const mem = new Map<string, unknown>([[LOOK_KEY, NOW - 2 * HOUR]])
  const clock = { at: NOW }
  await writeRow(memoryIo(mem, 'a', clock), 'a', { title: 'a', state: 'done' }, NOW - HOUR)
  const one = windowOf(mem, 'a', clock)
  const two = windowOf(mem, 'b', clock)
  const first = await one.look()
  const second = await two.look()
  const shown = [first, second].filter(m => m.welcome !== undefined)
  expect(shown.length).toBe(1)
  expect(buildSheet(shown[0] as typeof first, CLOSED).welcome).toMatch(/^Back after 2 h \(since \d\d:\d\d\): 1\u00a0done$/)
})

test('the welcome back does not come again at the next look', async () => {
  const mem = new Map<string, unknown>([[LOOK_KEY, NOW - 2 * HOUR]])
  const clock = { at: NOW }
  const one = windowOf(mem, 'a', clock)
  const first = await one.look()
  expect(first.welcome).toBeDefined()
  clock.at = NOW + 30_000
  expect((await one.look()).welcome).toBeDefined()
  clock.at = NOW + 6 * MIN
  expect((await one.look()).welcome).toBeUndefined()
  const other = windowOf(mem, 'b', clock)
  expect((await other.look()).welcome).toBeUndefined()
})

test('a short break earns no welcome back', async () => {
  const mem = new Map<string, unknown>([[LOOK_KEY, NOW - 10 * MIN]])
  expect((await windowOf(mem, 'a', { at: NOW }).look()).welcome).toBeUndefined()
})

test('the first look ever shows no welcome back', async () => {
  expect((await windowOf(new Map(), 'a', { at: NOW }).look()).welcome).toBeUndefined()
})

test('one window wins a claim and old claims are dropped', async () => {
  const mem = new Map<string, unknown>()
  const io = memoryIo(mem)
  expect(await claimWelcome(io, 5, 'a')).toBe(true)
  expect(await claimWelcome(io, 5, 'b')).toBe(false)
  mem.set(`${BACK_PREFIX}${NOW - 2 * 24 * HOUR}`, 'z')
  mem.set(`${BACK_PREFIX}${NOW - MIN}`, 'y')
  await dropOldClaims(io, NOW)
  expect([...mem.keys()].filter(k => k.startsWith(BACK_PREFIX)).sort()).toEqual([`${BACK_PREFIX}${NOW - MIN}`])
})

// A store whose every call lets the other windows run first, and whose clock moves on at each read
const busyIo = (mem: Map<string, unknown>, id: string, clock: { at: number }): Io => {
  const turn = async (): Promise<void> => {
    for (let i = 0; i < 3; i += 1) await Promise.resolve()
  }
  return {
    now: async () => {
      await turn()
      clock.at += 1
      return clock.at
    },
    sessionId: async () => id,
    get: async k => (await turn(), mem.get(k)),
    set: async (k, v) => (await turn(), void mem.set(k, JSON.parse(JSON.stringify(v)))),
    del: async k => (await turn(), void mem.delete(k)),
    keys: async () => (await turn(), [...mem.keys()]),
  }
}

test('two windows and three sessions write at once and no row is lost or doubled', async () => {
  const mem = new Map<string, unknown>()
  const clock = { at: NOW }
  const one = busyIo(mem, 'a', clock)
  const two = busyIo(mem, 'b', clock)
  const run = async (io: Io, id: string, steps: Array<Partial<Parameters<typeof writeRow>[2]>>) => {
    for (const s of steps) await writeRow(io, id, s, await io.now())
  }
  await Promise.all([
    run(one, 'a', [{ title: 'a', state: 'new' }, { state: 'working' }, { state: 'done' }]),
    run(two, 'b', [{ title: 'b', state: 'new' }, { state: 'working' }, { state: 'failed' }]),
    run(one, 'c', [{ title: 'c', state: 'new' }, { state: 'waiting' }]),
    loadRows(two, clock.at).then(() => loadRows(one, clock.at)),
  ])
  const rows = await loadRows(one, clock.at)
  expect(rows.map(r => r.id).sort()).toEqual(['a', 'b', 'c'])
  expect([...mem.keys()].filter(k => k.startsWith(ROW_PREFIX)).length).toBe(3)
  const states = Object.fromEntries(rows.map(r => [r.id, isBad(r) ? 'bad' : r.state]))
  expect(states).toEqual({ a: 'done', b: 'failed', c: 'waiting' })
})

test('a restart loads the code again and the store alone carries the rows, the look time and the claim', async () => {
  const mem = new Map<string, unknown>()
  const clock = { at: NOW - 3 * HOUR }
  const first = windowOf(mem, 'a', clock)
  await writeRow(memoryIo(mem, 'a', clock), 'a', { title: 'a', state: 'done', lastReplyAt: clock.at }, clock.at)
  await first.look()
  clock.at = NOW
  // the first run is gone: a new Memory, a new reach, the same store
  const second = windowOf(mem, 'a', clock)
  const model = await second.look()
  expect(model.welcome, 'the break is welcomed once after the restart').toBeDefined()
  expect((mem.get(`${ROW_PREFIX}a`) as { lastReplyAt: number }).lastReplyAt).toBe(NOW - 3 * HOUR)
  expect(mem.get(LOOK_KEY)).toBe(NOW)
  const third = windowOf(mem, 'a', clock)
  expect((await third.look()).welcome, 'a second restart a moment later shows no second welcome').toBeUndefined()
})

test('windows that look at the same moment give one of them the welcome back', async () => {
  for (const windows of [2, 3, 5]) {
    const mem = new Map<string, unknown>()
    const clock = { at: NOW }
    const ids = Array.from({ length: windows }, (_, i) => `w${i}`)
    const won = await Promise.all(ids.map(id => claimWelcome(busyIo(mem, id, clock), NOW - 2 * HOUR, id)))
    expect(won.filter(Boolean).length, `${windows} windows`).toBe(1)
    // asking again changes nothing: the same one still wins
    const again = await Promise.all(ids.map(id => claimWelcome(busyIo(mem, id, clock), NOW - 2 * HOUR, id)))
    expect(again).toEqual(won)
  }
})

test('the welcome back says the 5-hour limit reset only when it was low at the last look and started again since', () => {
  const last = NOW - 3 * HOUR
  const ends = (at: number) => Math.round(at / MIN)
  const low = [{ at: last - 10 * MIN, five: 90, fiveEnds: ends(last + HOUR) }]
  const restarted = usage({ rateLimits: [{ kind: 'five_hour', percentUsed: 5, resetsAt: '2026-11-30T16:30:00Z' }] })
  expect(limitReset(low, last, restarted)).toBe(true)
  expect(limitReset([{ at: last - 10 * MIN, five: 40, fiveEnds: ends(last + HOUR) }], last, restarted)).toBe(false)
  // A window that had ended by the last look was seen to be over already
  expect(limitReset([{ at: last - 10 * MIN, five: 90, fiveEnds: ends(last - MIN) }], last, restarted)).toBe(false)
  // The same window as before the break: nothing started again
  expect(limitReset(low, last, usage({ rateLimits: [{ kind: 'five_hour', percentUsed: 95, resetsAt: '2026-11-30T13:00:00Z' }] }))).toBe(false)
  expect(limitReset(undefined, last, restarted)).toBe(false)
  const m = { ...welcomeOf([], last, NOW), reset: true }
  expect(buildSheet(buildModel({ now: NOW, self: 'me', zone: UTC24, cloud: false, usage: usage(), usageAt: NOW, rows: [], agents: [], welcome: m }), CLOSED).welcome).toContain('session limit reset')
})

test('after the computer slept, a session that waited through the sleep still needs you at the first look, and the welcome back says so', async () => {
  const mem = new Map<string, unknown>()
  const clock = { at: NOW }
  const b = windowOf(mem, 'b', clock)
  await b.look()
  clock.at = NOW + MIN
  await writeRow(memoryIo(mem, 'a', clock), 'a', { title: 'a', state: 'working', needs: 'ok', needsAt: NOW + MIN }, NOW + MIN)
  // the computer sleeps: no window looks and no session writes
  clock.at = NOW + MIN + 3 * HOUR
  const m = await b.look()
  const s = buildSheet(m, CLOSED)
  expect(s.sessions.lines[0]?.right).toBe('Needs you 3h')
  expect(s.welcome).toContain('1\u00a0needs you')
  // half a minute after it woke every session has looked: a row still that old belongs to a session that is gone
  clock.at += 30_000
  expect(buildSheet(await b.look(), CLOSED).sessions.lines[0]?.mark).toBe('working')
})

test('a break with the app running is no sleep: a row not written for hours is a closed session, and needs nobody', async () => {
  const mem = new Map<string, unknown>()
  const clock = { at: NOW }
  const b = windowOf(mem, 'b', clock)
  await writeRow(memoryIo(mem, 'a', clock), 'a', { title: 'a', state: 'working', needs: 'ok', needsAt: NOW }, NOW)
  // the window goes on looking every half minute for an hour
  for (let t = 0; t < HOUR; t += 30_000) {
    clock.at = NOW + t
    await b.look()
  }
  clock.at = NOW + HOUR
  expect(buildSheet(await b.look(), CLOSED).sessions.lines[0]?.mark).toBe('working')
})

test('a row written at a time that lies ahead, from before the clock was set back, needs nobody until its session writes again', () => {
  const ahead = row('a', { state: 'working', needs: 'ok', needsAt: NOW + 3 * HOUR, at: NOW + 3 * HOUR })
  expect(needOf(ahead, NOW)).toBeUndefined()
  expect(needOf({ ...ahead, at: NOW + 20_000 }, NOW)).toBeDefined()
})

test('figures that changed while they could not be read, first read after the clock was set back, say that their age is unknown', async () => {
  const mem = new Map<string, unknown>()
  const clock = { at: NOW }
  const app = { fails: false, five: 3 }
  const reach: Reach = { ...memoryIo(mem, 'a', clock), usage: async () => {
    if (app.fails) throw new Error('no usage')
    return usage({ rateLimits: limits({ five_hour: app.five }) })
  }, agents: async () => [] }
  const memory: Memory = {}
  await look(reach, UTC24, false, memory)
  // a reply changes the share while the figures cannot be read
  app.fails = true
  app.five = 9
  clock.at = NOW + 10 * MIN
  await look(reach, UTC24, false, memory)
  // the clock is set back, and the figures still cannot be read at the first look after it
  clock.at = NOW - 3 * HOUR
  await look(reach, UTC24, false, memory)
  clock.at += 5 * MIN
  app.fails = false
  const five = (await look(reach, UTC24, false, memory)).limits.five
  expect(five?.percent).toBe(9)
  // never "5 min ago", which would count from the first look after the clock moved
  expect(five?.undated).toBe(true)
  expect(five?.readAt).toBeUndefined()
})
