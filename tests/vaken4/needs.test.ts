// Needs you: a session the app says waits on the person, as its row, the closed line, the welcome back and /vaken say it.
import { expect } from 'claude-code/testing'
import { test } from './slow'

import { LOOK_MS, NEED_ALIVE_MS, NEED_TOUCH_MS, QUIET_SESSION_MS } from '../hooks/rules'
import { ROW_PREFIX, needOf, parseRow, welcomeOf } from '../hooks/store'
import type { Row } from '../hooks/store'
import { textOf } from '../hooks/text'
import { wordsThatFit } from '../hooks/view'
import { MIN, NOW, SEC, clockAt, engine, modelOf, row, sheetOf, usage } from './kit'

const OPEN = { expanded: false, open: new Set<string>() }
const asks = (id: string, over: Partial<Row> = {}): Row => row(id, { state: 'working', needs: 'ok', needsAt: NOW - 3 * MIN, at: NOW - MIN, ...over })
const me = row('me', { lastReplyAt: NOW - MIN })

test('a session that waits on you says so, for how long, in amber, before every other', () => {
  const s = sheetOf({ rows: [me, row('stopped', { state: 'waiting', at: NOW - SEC }), row('failed', { state: 'failed', at: NOW - SEC }), asks('asks', { at: NOW - 2 * MIN })] }, OPEN)
  expect(s.sessions.lines.map(l => l.id)).toEqual(['asks', 'stopped', 'failed'])
  const l = s.sessions.lines[0]
  expect([l?.right, l?.mark]).toEqual(['Needs you 3m', 'needs'])
  expect(l?.what).toContain('Needs you 3 min. It waits for your OK before it goes on.')
})

test('an opened row says what it waits for, as far as the app names it', () => {
  const note = (needs: Row['needs']) => sheetOf({ rows: [me, asks('a', { needs })] }, { expanded: false, open: new Set(['a']) }).sessions.lines[0]?.note
  expect(note('ok')).toBe('It waits for your OK before it goes on. Open it from the sidebar.')
  expect(note('answer')).toBe('It has a question for you. Open it from the sidebar.')
  expect(note('you')).toBe('It waits for you. Open it from the sidebar.')
})

test('with helper agents counted it still says Needs you: the count gives way', () => {
  const l = sheetOf({ rows: [me, asks('a', { done: 2, total: 5 })] }, OPEN).sessions.lines[0]
  expect(l?.right).toBe('Needs you 3m')
})

test('the Sessions group opens for it, and its closed line counts it first', () => {
  const one = sheetOf({ rows: [me, asks('a'), row('f', { state: 'failed' })] }, OPEN)
  expect(one.folds.sessions.quiet).toBe(false)
  expect(one.folds.sessions.open).toBe(true)
  expect(one.folds.sessions.summary).toBe('1 needs you · 1 failed')
  expect(sheetOf({ rows: [me, asks('a'), asks('b')] }, OPEN).folds.sessions.summary).toBe('2 need you')
})

test('a wait that began again is a new call: it opens a group the person closed', () => {
  const first = sheetOf({ rows: [me, asks('a')] }, OPEN).folds.sessions.calls
  const again = sheetOf({ rows: [me, asks('a', { needsAt: NOW - MIN })] }, OPEN).folds.sessions.calls
  expect(first).not.toEqual(again)
})

test('it is never hidden behind Show more', () => {
  const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(id => row(id, { state: 'done', at: NOW - SEC }))
  const s = sheetOf({ rows: [me, ...many, asks('asks', { at: NOW - 4 * MIN })] }, OPEN)
  expect(s.sessions.lines.map(l => l.id)).toContain('asks')
})

test('a row that says it waits but was not written for longer than a waiting session leaves it reads as Working', () => {
  const old = asks('a', { at: NOW - NEED_ALIVE_MS - SEC })
  expect(needOf(old, NOW)).toBeUndefined()
  const l = sheetOf({ rows: [me, old] }, OPEN).sessions.lines[0]
  expect([l?.right, l?.mark]).toEqual(['Working', 'working'])
  // and once it has not changed for long enough it may be stuck, as any working row
  const stuck = sheetOf({ rows: [me, asks('a', { at: NOW - QUIET_SESSION_MS })] }, OPEN).sessions.lines[0]
  expect(stuck?.right).toBe('Stuck? 20m')
})

test('only a working row waits on you: one whose turn ended does not', () => {
  for (const state of ['done', 'waiting', 'failed', 'new'] as const) expect(needOf(asks('a', { state }), NOW)).toBeUndefined()
})

test('a need the row cannot name is not read, and one with no time counts from the row\'s own', () => {
  const read = (over: Record<string, unknown>) => parseRow('a', { title: 't', state: 'working', at: NOW, since: NOW, ...over }) as Row
  expect(read({ needs: 'coffee' }).needs).toBeUndefined()
  expect(read({ needs: 'answer' })).toMatchObject({ needs: 'answer', needsAt: NOW })
  expect(read({ needsAt: NOW }).needsAt).toBeUndefined()
})

test('a need whose time lies ahead (the clock was set back) counts from now, never a negative time', () => {
  const l = sheetOf({ rows: [me, asks('a', { needsAt: NOW + 10 * MIN })] }, OPEN).sessions.lines[0]
  expect(l?.right).toBe('Needs you 0s')
})

test('welcome back counts a session that began to wait in the break and still does', () => {
  const last = NOW - 60 * MIN
  expect(welcomeOf([asks('a', { needsAt: NOW - 10 * MIN })], last, NOW).needs).toBe(1)
  // one that waited before the break already is no news, and one that no longer waits is none
  expect(welcomeOf([asks('a', { needsAt: last - MIN })], last, NOW).needs).toBeUndefined()
  expect(welcomeOf([asks('a', { needsAt: NOW - 10 * MIN, at: NOW - NEED_ALIVE_MS - SEC })], last, NOW).needs).toBeUndefined()
  const s = sheetOf({ rows: [me, asks('a')], welcome: { span: 60 * MIN, since: last, finished: 2, failed: 0, needs: 1 } }, OPEN)
  expect(s.welcome).toContain('1\u00a0needs you, 2\u00a0done')
})

test('/vaken says it as the pane does', () => {
  const text = textOf(sheetOf({ rows: [me, asks('a', { needs: 'answer' })] }, OPEN))
  expect(text).toContain('app-a: Needs you 3m (Needs you 3 min. It has a question for you.')
})

test('the words fit the narrowest pane beside a long name', () => {
  const l = sheetOf({ rows: [me, asks('a', { needsAt: NOW - 59 * MIN })] }, OPEN).sessions.lines[0]
  expect((l?.right ?? '').length).toBeLessThanOrEqual('Stopped 59m'.length + 2)
  expect(wordsThatFit({ key: 'k', label: '', value: l?.right ?? '', what: '', tone: 'normal' }, 30)).toBe('Needs you 59m')
})

test('this chat\'s own wait is not listed in its own pane', () => {
  const m = modelOf({ rows: [row('me', { state: 'working', needs: 'ok', needsAt: NOW - MIN, at: NOW })] })
  expect(m.sessions).toEqual([])
})

async function open($: Parameters<Parameters<typeof test>[1]>[0], on: Parameters<Parameters<typeof test>[1]>[1], seed: Record<string, unknown> = {}) {
  const clock = clockAt(on)
  const world = engine(on, seed)
  await $.session.start({ cwd: '/work/my-app', surface: 'desktop', isInteractive: true })
  await clock.settle()
  return { clock, world }
}
type Stored = { state: string; needs?: string; needsAt?: number; at: number; rest?: string }

test('the app says the session waits: its row says so at once, and no longer when the person answered', async ($, on) => {
  const { world, clock } = await open($, on)
  const mine = () => world.mem.get(`${ROW_PREFIX}me`) as Stored
  await $.turn.start({ turnId: 't1', prompt: '' } as never)
  await clock.settle()
  expect(mine()).toMatchObject({ state: 'working' })
  expect(mine().needs).toBeUndefined()
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await clock.settle()
  expect(mine()).toMatchObject({ state: 'working', needs: 'ok', needsAt: NOW })
  await $.session.state({ status: 'busy' })
  await clock.settle()
  expect(mine().state).toBe('working')
  expect(mine().needs).toBeUndefined()
  expect(mine().needsAt).toBeUndefined()
})

test('a question is an answer it waits for; a kind the app does not name waits for you; an open dialog calls for nobody', async ($, on) => {
  const { world, clock } = await open($, on)
  const need = () => (world.mem.get(`${ROW_PREFIX}me`) as Stored).needs
  await $.turn.start({ turnId: 't1', prompt: '' } as never)
  await $.session.state({ status: 'waiting', waitingFor: 'input needed' })
  await clock.settle()
  expect(need()).toBe('answer')
  await $.session.state({ status: 'waiting', waitingFor: 'goal proposal' })
  await clock.settle()
  expect(need()).toBe('you')
  await $.session.state({ status: 'waiting', waitingFor: 'dialog open' })
  await clock.settle()
  expect(need()).toBeUndefined()
})

test('while it waits its row is written again every few minutes, and the time it began stays', async ($, on) => {
  const { world, clock } = await open($, on)
  const mine = () => world.mem.get(`${ROW_PREFIX}me`) as Stored
  await $.turn.start({ turnId: 't1', prompt: '' } as never)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await clock.settle()
  const began = mine().at
  for (let t = 0; t < NEED_TOUCH_MS + LOOK_MS; t += LOOK_MS) {
    await clock.advance(LOOK_MS)
    await clock.settle()
  }
  expect(mine().at).toBeGreaterThan(began)
  expect(mine()).toMatchObject({ needs: 'ok', needsAt: NOW })
  // so another window still reads it as waiting long after
  for (let t = 0; t < 4 * NEED_ALIVE_MS; t += LOOK_MS) {
    await clock.advance(LOOK_MS)
    await clock.settle()
  }
  const at = NOW + NEED_TOUCH_MS + LOOK_MS + 4 * NEED_ALIVE_MS
  expect(needOf(parseRow('me', world.mem.get(`${ROW_PREFIX}me`)), at)?.since).toBe(NOW)
})

test('a wait that goes on past the turn\'s end keeps the row working, and it rests where the turn left it when the person answers', async ($, on) => {
  const { world, clock } = await open($, on)
  const mine = () => world.mem.get(`${ROW_PREFIX}me`) as Stored
  await $.turn.start({ turnId: 't1', prompt: '' } as never)
  await $.session.state({ status: 'waiting', waitingFor: 'worker request' })
  await clock.settle()
  await $.turn.complete({ answer: '', durationMs: 1000, turnId: 't1', isAborted: false, reason: 'answer' } as never)
  await clock.settle()
  expect(mine()).toMatchObject({ state: 'working', needs: 'ok' })
  await $.session.state({ status: 'idle' })
  await clock.settle()
  expect(mine().state).toBe('done')
  expect(mine().needs).toBeUndefined()
})

test('a chat opened again does not keep the wait its row was left with', async ($, on) => {
  const seed = { [`${ROW_PREFIX}me`]: { id: 'me', title: 'my-app', state: 'working', at: NOW - 10 * SEC, since: NOW - MIN, needs: 'ok', needsAt: NOW - MIN } }
  const { world } = await open($, on, seed)
  const mine = world.mem.get(`${ROW_PREFIX}me`) as Stored
  expect(mine.needs).toBeUndefined()
  expect(mine.state).toBe('waiting')
})

test('the hook passes the app\'s word on unchanged and never fails the session when the store takes no writes', async ($, on) => {
  const { world, clock } = await open($, on)
  world.failSets.value = true
  const out = await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await clock.settle()
  expect(out).toEqual({ status: 'waiting' })
  world.failSets.value = false
  // the write that failed is made at the next look
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect((world.mem.get(`${ROW_PREFIX}me`) as Stored).needs).toBe('ok')
})

test('a plugin loaded anew in the middle of a wait: the app says the wait before the start, and the row never falls back to New', async ($, on) => {
  const seed = { [`${ROW_PREFIX}me`]: { id: 'me', title: 'my-app', state: 'working', at: NOW - 10 * SEC, since: NOW - 5 * MIN, needs: 'ok', needsAt: NOW - MIN } }
  const clock = clockAt(on)
  const world = engine(on, seed)
  // the app has a cheap time for the chat, so this start is the plugin's own and the turn goes on
  world.usage.value = usage({ promptCache: { expiresAt: NOW + 30 * MIN, ttl: '1h' } })
  const mine = () => world.mem.get(`${ROW_PREFIX}me`) as Stored
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await $.session.start({ cwd: '/work/my-app', surface: 'desktop', isInteractive: true })
  await clock.settle()
  expect(mine()).toMatchObject({ state: 'working', needs: 'ok' })
  await $.session.state({ status: 'busy' })
  await clock.settle()
  expect(mine().needs).toBeUndefined()
  expect(mine().state).toBe('working')
  await $.turn.complete({ answer: '', durationMs: 1000, turnId: 't1', isAborted: false, reason: 'answer' } as never)
  await clock.settle()
  expect(mine().state).toBe('done')
})

test('a helper list that cannot be read never keeps a wait from being written or taken back, and the count the row has stays', async ($, on) => {
  const { world, clock } = await open($, on)
  const mine = () => world.mem.get(`${ROW_PREFIX}me`) as Stored & { done?: number; total?: number }
  world.agents.value = [{ status: 'running', description: 'a' }, { status: 'completed', description: 'b' }]
  await $.turn.start({ turnId: 't1', prompt: '' } as never)
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect(mine()).toMatchObject({ state: 'working', done: 1, total: 2 })
  world.agents.value = 'throw'
  await $.session.state({ status: 'waiting', waitingFor: 'input needed' })
  await clock.settle()
  expect(mine()).toMatchObject({ state: 'working', needs: 'answer', done: 1, total: 2 })
  await $.session.state({ status: 'busy' })
  await clock.settle()
  expect(mine().needs).toBeUndefined()
  expect(mine()).toMatchObject({ state: 'working', done: 1, total: 2 })
})

test('a session that may be stuck sorts after the stopped and failed and before the rest, so Show more never changes the order', () => {
  const rows = [me, row('w1', { state: 'working', at: NOW - SEC }), row('w2', { state: 'working', at: NOW - 2 * SEC }), row('w3', { state: 'done', at: NOW - 3 * SEC }), row('w4', { state: 'done', at: NOW - 4 * SEC }), row('w5', { state: 'done', at: NOW - 5 * SEC }),
    row('stuck', { state: 'working', at: NOW - QUIET_SESSION_MS }), row('stopped', { state: 'waiting', at: NOW - 30 * MIN }), asks('asks')]
  const few = sheetOf({ rows }, OPEN).sessions.lines.map(l => l.id)
  const all = sheetOf({ rows }, { expanded: true, open: new Set<string>() }).sessions.lines.map(l => l.id)
  expect(few.slice(0, 3)).toEqual(['asks', 'stopped', 'stuck'])
  expect(all.slice(0, few.length)).toEqual(few)
})

// ---- the session ends: closed, archived, or the app quits ----

const ends = ($: Parameters<Parameters<typeof test>[1]>[0], reason = 'other') => $.session.end({ reason, sessionId: 'me', resume: { id: 'me' } } as never)

test('a chat closed while it waits on you stops saying so at once: its row says Stopped', async ($, on) => {
  const { world, clock } = await open($, on)
  const mine = () => world.mem.get(`${ROW_PREFIX}me`) as Stored
  await $.turn.start({ turnId: 't1', prompt: '' } as never)
  await $.session.state({ status: 'waiting', waitingFor: 'input needed' })
  await clock.settle()
  expect(mine()).toMatchObject({ state: 'working', needs: 'answer' })
  await ends($)
  expect(mine().state).toBe('waiting')
  expect(mine().needs).toBeUndefined()
  expect(mine().needsAt).toBeUndefined()
  // and nothing writes it back: the timer has stopped
  await clock.advance(NEED_TOUCH_MS + LOOK_MS)
  expect(mine().state).toBe('waiting')
  expect(mine().needs).toBeUndefined()
})

test('a chat closed in the middle of a turn says Stopped from then, never Working until its row grows old', async ($, on) => {
  const { world, clock } = await open($, on)
  const mine = () => world.mem.get(`${ROW_PREFIX}me`) as Stored & { since: number }
  await $.turn.start({ turnId: 't1', prompt: '' } as never)
  await clock.settle()
  await clock.advance(3 * MIN)
  expect(mine().state).toBe('working')
  await ends($)
  expect(mine()).toMatchObject({ state: 'waiting', since: NOW + 3 * MIN })
  expect(mine().rest).toBeUndefined()
})

test('a quiet chat that is closed keeps its row as it is, its time too', async ($, on) => {
  const { world, clock } = await open($, on)
  await $.turn.start({ turnId: 't1', prompt: '' } as never)
  await $.turn.complete({ turnId: 't1', reason: 'answer', answer: 'ok' } as never)
  await clock.settle()
  const before = JSON.stringify(world.mem.get(`${ROW_PREFIX}me`))
  await clock.advance(10 * MIN)
  const sets = world.counts.set
  await ends($)
  expect(JSON.stringify(world.mem.get(`${ROW_PREFIX}me`))).toBe(before)
  expect(world.counts.set).toBe(sets)
})

test('a cleared chat is not an ended one, and the end is passed on unchanged', async ($, on) => {
  const { world, clock } = await open($, on)
  await $.turn.start({ turnId: 't1', prompt: '' } as never)
  await clock.settle()
  const out = await ends($, 'clear')
  expect((world.mem.get(`${ROW_PREFIX}me`) as Stored).state).toBe('working')
  expect(out).toEqual({ sessionId: 'me' })
  world.failSets.value = true
  expect(await ends($)).toEqual({ sessionId: 'me' })
})
