// The two read-only extras: a working session that stands still, and a quiet helper of this chat.
import { expect } from 'claude-code/testing'
import { test } from './slow'

import { forgetIdle, trackHelpers } from '../hooks/look'
import type { HelperSeen } from '../hooks/look'
import type { Line, Sheet } from '../hooks/sheet'
import { textOf } from '../hooks/text'
import { wordsThatFit } from '../hooks/view'
import { W } from '../hooks/words'
import { MIN, HOUR, NOW, row, sheetOf, usage } from './kit'

const helperLine = (s: Sheet) => s.chat.find(l => l.slot === 'helper')

test('a working session whose row has not changed for 20 minutes says how long it has been quiet', () => {
  const at = (ago: number) => sheetOf({ rows: [row('me', { lastReplyAt: NOW - MIN }), row('s1', { state: 'working', at: NOW - ago })] }).sessions.lines.find(l => l.id === 's1')
  expect(at(19 * MIN)?.right).toBe('Working')
  expect(at(20 * MIN)?.right).toBe('Stuck? 20m')
  expect(at(35 * MIN)?.right).toBe('Stuck? 35m')
  expect(at(2 * HOUR)?.right).toBe('Stuck? 2h')
  expect(at(35 * MIN)?.what).toContain(W.w8QuietWhat)
})

test('a quiet working session keeps its step count and counts as needing a look', () => {
  const s = sheetOf({ rows: [row('me', { lastReplyAt: NOW - MIN }), row('s1', { state: 'working', at: NOW - 30 * MIN, done: 1, total: 4 })] })
  expect(s.sessions.lines.find(l => l.id === 's1')?.right).toBe('1/4 · Stuck? 30m')
  expect(s.folds.sessions).toMatchObject({ quiet: false, open: true })
  const calm = sheetOf({ rows: [row('me', { lastReplyAt: NOW - MIN }), row('s1', { state: 'working', at: NOW - 5 * MIN })] })
  expect(calm.folds.sessions.quiet).toBe(true)
})

test('only a Working row is quiet: a done one keeps its word, and this chat itself is not listed', () => {
  const s = sheetOf({ rows: [row('me', { state: 'working', at: NOW - HOUR, lastReplyAt: NOW - HOUR }), row('s2', { state: 'done', at: NOW - HOUR })], agents: [{ status: 'running', description: 'x' }] })
  expect(s.sessions.lines.map(l => l.right)).toEqual(['Done'])
})

test('a quiet working session is not hidden behind Show more', () => {
  const rest = Array.from({ length: 6 }, (_, i) => row(`d${i}`, { state: 'done', at: NOW - (i + 1) * MIN }))
  const s = sheetOf({ rows: [row('me', { lastReplyAt: NOW - MIN }), ...rest, row('old', { state: 'working', at: NOW - 3 * HOUR })] })
  expect(s.sessions.lines.map(l => l.id)).toContain('old')
})

test('a helper quiet for 10 minutes shows one line in This chat, with as much of its task as fits', () => {
  const quiet = { status: 'running', description: 'Check every page for broken links', changedAt: NOW - 12 * MIN }
  const s = sheetOf({ agents: [quiet] })
  const l = helperLine(s)
  expect([l?.label, l?.value, l?.tone]).toEqual(['Helper stuck? 12m', 'Check every page for broken links', 'warn'])
  expect(s.folds.chat.open).toBe(true)
  expect(textOf(s)).toContain('Helper stuck? 12m: Check every page for broken links')
  expect(wordsThatFit(l as Line, 28), 'the narrowest pane').toBe('Check every…')
  expect(helperLine(sheetOf({ agents: [{ ...quiet, changedAt: NOW - 9 * MIN }] }))).toBeUndefined()
})

test('the quietest helper is named and the others are counted; finished helpers are never quiet', () => {
  const s = sheetOf({ agents: [
    { status: 'running', description: 'Fix login', changedAt: NOW - 15 * MIN },
    { status: 'running', description: 'Write docs', changedAt: NOW - 40 * MIN },
    { status: 'pending', description: 'Run tests', changedAt: NOW - 11 * MIN },
    { status: 'completed', description: 'Old job', changedAt: NOW - 3 * HOUR },
  ] })
  expect([helperLine(s)?.label, helperLine(s)?.value]).toEqual(['Helper stuck? 40m', 'Write docs +2'])
  expect(helperLine(sheetOf({ agents: [{ status: 'completed', description: 'Old job', changedAt: NOW - 3 * HOUR }] }))).toBeUndefined()
})

test('a helper with no name is said so, and the longest quiet row fits the narrowest pane', () => {
  expect(helperLine(sheetOf({ agents: [{ status: 'running', changedAt: NOW - 10 * MIN }] }))?.value).toBe('no name')
  const narrowest = 28  // Text columns; a row holds two letters more
  const worst = sheetOf({ agents: [
    { status: 'running', description: 'x'.repeat(60), changedAt: NOW - 50 * HOUR },
    ...Array.from({ length: 10 }, () => ({ status: 'running', description: 'z', changedAt: NOW - 20 * HOUR })),
  ] })
  const l = helperLine(worst)
  expect(`${l?.label}${wordsThatFit(l as Line, narrowest)}`.length).toBeLessThanOrEqual(narrowest + 2)
})

test('helpers are watched in memory: a change restarts the quiet time, no change keeps it, a new one counts from now', () => {
  const a = (tokenCount: number) => ({ id: 'a1', status: 'running', description: 'task', tokenCount, label: 'reading files' })
  const first = trackHelpers(undefined, [a(100)], NOW)
  expect(first.agents[0]?.changedAt).toBe(NOW)
  const same = trackHelpers(first.seen, [a(100)], NOW + 12 * MIN)
  expect(same.agents[0]?.changedAt).toBe(NOW)
  const moved = trackHelpers(same.seen, [a(180)], NOW + 13 * MIN)
  expect(moved.agents[0]?.changedAt).toBe(NOW + 13 * MIN)
  const words = trackHelpers(moved.seen, [{ ...a(180), label: 'reading the many files' }], NOW + 14 * MIN)
  expect(words.agents[0]?.changedAt).toBe(NOW + 14 * MIN)
  const gone = trackHelpers(words.seen, [], NOW + 15 * MIN)
  expect([...gone.seen.keys()]).toEqual([])
  // the memory holds a fingerprint, never the words
  const kept = JSON.stringify([...first.seen.values()] as HelperSeen[])
  expect(kept).not.toContain('reading')
  expect(kept).not.toContain('task')
})

test('a session quiet for longer than its row is kept is forgotten and its timer stopped, a recent one never', () => {
  let stopped = 0
  const timer = { cancel: () => { stopped += 1 } }
  const owns = new Map([['old', { activeAt: NOW - 25 * HOUR, timer: undefined }], ['ticking', { activeAt: NOW - 25 * HOUR, timer }], ['recent', { activeAt: NOW - HOUR, timer }]])
  forgetIdle(owns, NOW, 24 * HOUR)
  expect([...owns.keys()]).toEqual(['recent'])
  expect(stopped).toBe(1)
})

test('on hover the cost of a reply is said as a share of the limit, not money, and with no known time nothing is', () => {
  const said = (ago: number | undefined) => sheetOf({ rows: [row('me', ago === undefined ? {} : { lastReplyAt: NOW - ago })] }).chat.find(l => l.slot === 'cheap')
  expect([said(10 * MIN)?.detail, said(3 * HOUR)?.detail]).toEqual(['Saves your limit', 'Uses more limit'])
  expect(said(undefined)?.detail).toBeUndefined()
})

test('with an API key there is no plan limit, so the hover on Cheap to reply says nothing of one', () => {
  const s = sheetOf({ usage: usage({ rateLimits: [] }), rows: [row('me', { lastReplyAt: NOW - MIN })] })
  expect(s.chat.find(l => l.slot === 'cheap')?.detail).toBeUndefined()
})
