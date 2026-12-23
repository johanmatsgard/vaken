// Every row of the words table and every state of the states table, read from the model and the sheet.
import { expect } from 'claude-code/testing'
import { test } from './slow'

import { MARK_WORD, plainName } from '../hooks/sheet'
import { parseRow } from '../hooks/store'
import { textOf } from '../hooks/text'
import type { Sheet } from '../hooks/sheet'
import { W } from '../hooks/words'
import { repliesLeft } from '../hooks/model'
import { look } from '../hooks/look'
import type { Memory, Reach } from '../hooks/look'
import { CLOSED, HOUR, MIN, NOW, UNUSED, UTC12, agents, limits, row, sheetOf, usage, wordsOf } from './kit'
import type { Look } from '../hooks/sheet'

const line = (s: Sheet, key: string) => [...s.chat, ...(s.limits ?? [])].find(l => l.slot === key)
const BIG = usage({ context: { tokens: 160_000, window: 200_000, percent: 80 } })

test('W2 chat size says how full, with a bar and the tokens on hover', () => {
  const size = line(sheetOf(), 'size')
  expect([size?.label, size?.value, size?.detail, size?.bar, size?.tone]).toEqual(['Chat size', '20% full', '40k of 200k', 20, 'normal'])
})

test('W2 a high share turns amber and says it is long chat', () => {
  const size = line(sheetOf({ usage: BIG }), 'size')
  expect([size?.value, size?.tone]).toEqual(['80% full · long chat', 'warn'])
})

test('W2 a long chat in a large window stays calm: the words and the figure agree, and no handoff press shows', () => {
  const wide = usage({ context: { tokens: 140_000, window: 1_000_000, percent: 14 } })
  const size = line(sheetOf({ usage: wide }), 'size')
  expect([size?.value, size?.tone]).toEqual(['14% full · long chat', 'normal'])
  expect(sheetOf({ usage: wide }).presses.map(p => p.slot)).not.toContain('p5')
})

test('W8 a session with no readable title shows a plain word, never its id', () => {
  const s = sheetOf({ rows: [row('local_abc123', { title: 'local_abc123' })] })
  expect(s.sessions.lines[0]?.title).toBe('Session')
})

test('W3 cheap to reply counts the minutes left, about', () => {
  expect(line(sheetOf({ rows: [row('me', { lastReplyAt: NOW - 10 * MIN })] }), 'cheap')?.value).toBe('about 50 min left')
})

test('W3 cheap to reply is cold after the cache ran out and unknown before the first reply', () => {
  expect(line(sheetOf({ rows: [row('me', { lastReplyAt: NOW - 61 * MIN })] }), 'cheap')?.value).toBe('Full cost now')
  expect(line(sheetOf({ rows: [row('me')], usage: UNUSED }), 'cheap')?.value).toBe('starts after a reply')
})

test('W3 the hover says when it is an estimate', () => {
  expect(W.w3What).toContain('The time is the one the app gives; with none it is an estimate')
  expect(W.w3Left(5)).toContain('about')
})

test('W4 and W5 and W6 plan limit rows, with a bar and the reset on hover', () => {
  const s = sheetOf({ usage: usage({ rateLimits: limits({ seven_day_opus: 30 }) }) })
  const rows = (s.limits ?? []).map(l => [l.label, l.value, l.detail, l.bar])
  expect(rows).toEqual([
    ['Current session', '40% used', 'Resets 17:00', 40],
    ['Weekly limits', '20% used', 'Resets 17:00', 20],
    ['Week (Opus)', '30% used', 'Resets 17:00', 30],
  ])
})

test('W6 a high row turns amber and says how much is left', () => {
  const l = line(sheetOf({ usage: usage({ rateLimits: limits({ seven_day_opus: 84 }) }) }), 'seven_day_opus')
  expect([l?.value, l?.tone]).toEqual(['Only 16% left', 'warn'])
})

test('W6 a model name with a number keeps it', () => {
  const l = (sheetOf({ usage: usage({ rateLimits: limits({ seven_day_sonnet_4: 25 }) }) }).limits ?? []).find(x => x.slot === 'seven_day_sonnet_4')
  expect(l?.label).toBe('Week (Sonnet 4)')
})

test('W6 a model row stays out of the way while the whole week is tighter and it is not low', () => {
  const keys = (opus: number) => (sheetOf({ usage: usage({ rateLimits: limits({ seven_day: 40, seven_day_opus: opus }) }) }).limits ?? []).map(l => l.slot)
  expect(keys(10)).toEqual(['five', 'week'])
  expect(keys(40)).toContain('seven_day_opus')
})

test('W7 usage credits show the share used, hide on a plan without them, and say not reported when unreadable', () => {
  const some = sheetOf({ usage: usage({ rateLimits: limits({ spend_limit: 30 }) }) })
  expect([line(some, 'credits')?.label, line(some, 'credits')?.value]).toEqual(['Extra usage', '30% used'])
  expect(line(sheetOf(), 'credits')).toBeUndefined()
  const odd = sheetOf({ usage: usage({ rateLimits: limits({ spend_limit: Number.NaN }) }) })
  expect(line(odd, 'credits')?.value).toBe('Not reported')
})

test('W8 another session shows its state word, its count when it has one', () => {
  const s = sheetOf({ rows: [row('me', { lastReplyAt: NOW - MIN }), row('s1', { state: 'working', title: 'Fix login' }), row('s2', { state: 'done', done: 3, total: 5, at: NOW - 2 * MIN })] })
  expect(s.sessions.label).toBe('Sessions 2')
  expect(s.sessions.lines.map(l => [l.title, l.right, l.mark])).toEqual([
    ['Fix login', 'Working', 'working'],
    ['app-s2', '3/5', 'done'],
  ])
  // the short marks are said in full words in the row's description
  expect(s.sessions.lines[1]?.what.startsWith('3 of 5 helper agents done. ')).toBe(true)
})

test('W8 a session with helper agents never shows the empty New ring, and one reads agent', () => {
  const s = sheetOf({ rows: [row('s9', { state: 'new', done: 1, total: 1 })] })
  const line = s.sessions.lines.find(l => l.id === 's9')
  expect([line?.right, line?.mark]).toEqual(['1/1', 'working'])
  expect(line?.what.startsWith('1 of 1 helper agent done. ')).toBe(true)
})

test('this chat and its helper agents are not listed: the app\'s Background tasks shows them', () => {
  const s = sheetOf({ agents: agents('completed', 'running', 'waiting') })
  expect([s.sessions.lines.length, s.sessions.label, s.sessions.empty]).toEqual([0, 'Sessions 0', 'No other sessions yet'])
})

test('W10 many sessions get a limit and Show more, then Show less', () => {
  const many = Array.from({ length: 8 }, (_, i) => row(`s${i}`, { state: 'done', at: NOW - i * 1000 }))
  const closed = sheetOf({ rows: many })
  expect([closed.sessions.lines.length, closed.sessions.more]).toEqual([5, 'Show more'])
  const open: Look = { expanded: true, open: new Set<string>() }
  const wide = sheetOf({ rows: many }, open)
  expect([wide.sessions.lines.length, wide.sessions.more]).toEqual([8, 'Show less'])
  expect(sheetOf({ rows: many.slice(0, 3) }).sessions.more).toBeUndefined()
})

test('W11 welcome back says the break, what finished and what failed', () => {
  const w = { span: 2 * 60 * MIN, since: NOW - 120 * MIN, finished: 2, failed: 1 }
  expect(sheetOf({ welcome: w }).welcome).toBe('Back after 2 h (since 10:00): 2\u00a0done, 1\u00a0failed')
  expect(sheetOf({ welcome: { span: 45 * MIN, since: NOW, finished: 0, failed: 0 } }).welcome).toBe('Back after 45 min (since 12:00): nothing new')
  expect(sheetOf().welcome).toBeUndefined()
})

test('P2 compact shows only when big and cold, with the exact text', () => {
  const cold = sheetOf({ usage: BIG, rows: [row('me', { lastReplyAt: NOW - 90 * MIN })] }).presses
  expect(cold.map(p => p.slot)).toEqual(['p2', 'p5'])
  expect(cold[0]?.fill).toBe('/compact keep: goal, changed files, open steps')
  expect(sheetOf({ usage: BIG }).presses.map(p => p.slot)).toEqual(['p5'])
})

test('P2 compact also shows past the compact point in a large window, where the face says long chat', () => {
  const wide = usage({ context: { tokens: 140_000, window: 1_000_000, percent: 14 } })
  const s = sheetOf({ usage: wide, rows: [row('me', { lastReplyAt: NOW - 90 * MIN })] })
  expect(line(s, 'size')?.value).toContain('long chat')
  expect(s.presses.map(p => p.slot)).toEqual(['p2'])
  expect(sheetOf({ usage: wide, rows: [row('me', { lastReplyAt: NOW - 2 * MIN })] }).presses.map(p => p.slot)).toEqual([])
})

test('P3 plan first shows on a fresh chat with the full chat box text', () => {
  const p = sheetOf({ rows: [row('me')], usage: UNUSED }).presses
  expect(p.map(x => x.slot)).toEqual(['p3'])
  expect(p[0]?.fill).toBe('Plan first, then build: list the steps, name the files you will change and what could go wrong. Wait for my yes before you edit anything.')
  expect(p[0]?.says).toBe('New chat: plan the work')
})

test('P5 handoff shows on a long chat with the full chat box text', () => {
  const p = sheetOf({ usage: BIG }).presses.find(x => x.slot === 'p5')
  expect(p?.fill).toBe('Write a handoff note: what we set out to do, what is done, what is left, the files that changed and the next step. Keep it under 20 lines.')
  expect([p?.button, p?.says]).toEqual(['Draft a handoff request', 'Long chat: start fresh'])
})

test('no Answer press and no word of the old Needs your input group is left in the table', () => {
  expect(Object.keys(W).filter(k => /^(p1|w1)[A-Z]|altRing/.test(k))).toEqual([])
  expect(Object.values(W).filter(v => typeof v === 'string' && /needs your input/i.test(v))).toEqual([])
  expect(sheetOf().presses.map(p => p.slot)).not.toContain('p1')
})

test('state high use is amber and says how much is left, not colour alone', () => {
  const l = line(sheetOf({ usage: usage({ rateLimits: limits({ five_hour: 80 }) }) }), 'five')
  expect([l?.value, l?.tone]).toEqual(['Only 20% left', 'warn'])
})

test('state full says the limit is reached and when it resets', () => {
  expect(line(sheetOf({ usage: usage({ rateLimits: limits({ five_hour: 100 }, '2026-11-30T15:00:00Z') }) }), 'five')?.value).toBe('Limit reached · resets 15:00')
})

test('state not reported says Not reported and draws no bar', () => {
  const gone = sheetOf({ usage: usage({ rateLimits: [{ kind: 'seven_day', percentUsed: 20 }] }) })
  const five = line(gone, 'five')
  expect([five?.value, five?.detail, five?.bar]).toEqual(['Not reported', undefined, undefined])
})

test('state a reset on another day names the day', () => {
  const s = sheetOf({ usage: usage({ rateLimits: limits({}, '2026-12-03T09:00:00Z') }) })
  expect(line(s, 'week')?.detail).toBe('Resets Thu 09:00')
  // the 5-hour window ends within hours, so its time alone is plain
  expect(line(s, 'five')?.detail).toBe('Resets 09:00')
})

test('state session mark words are the screen reader words', () => {
  expect(MARK_WORD).toEqual({ new: 'New', working: 'Working', waiting: 'Stopped', done: 'Done', failed: 'Failed', needs: 'Needs you' })
  const s = sheetOf({ rows: [row('me', { lastReplyAt: NOW - MIN }), ...(['new', 'working', 'waiting', 'done', 'failed'] as const).map(st => row(st, { state: st }))] }, { expanded: true, open: new Set<string>() })
  // A waiting or failed row adds for how long (the kit's rows changed state five minutes ago)
  expect(s.sessions.lines.map(l => l.right).sort()).toEqual(['Done', 'Failed 5m', 'New', 'Stopped 5m', 'Working'])
  expect(s.sessions.lines.map(l => l.what.split('. ')[0]).sort()).toEqual(['Done', 'Failed 5 min', 'New', 'Stopped 5 min', 'Working'])
})

test('state an open session row says what its words mean and where to go', () => {
  const note = (over: Parameters<typeof row>[1]) => sheetOf({ rows: [row('me', { lastReplyAt: NOW - MIN }), row('s1', { at: NOW - 3 * MIN, ...over })] }, { expanded: false, open: new Set(['s1']) }).sessions.lines[0]
  expect(note({})?.open).toBe(true)
  expect(note({})?.note).toBe('You stopped it, or it ended without an answer. Open it from the sidebar.')
  expect(note({ state: 'working' })?.note).toBe('Last change 11:57. Open it from the sidebar.')
  expect(note({ state: 'working', at: NOW - 38 * MIN, done: 1, total: 6 })?.note).toBe('1 of 6 helper agents done. Nothing new since 11:22: a long step, or stuck. Open it from the sidebar.')
})

test('state a long title is cut to the length the store keeps', () => {
  const kept = parseRow('s1', { title: 'x'.repeat(200), state: 'done', at: NOW })
  expect(kept.id === 's1' && 'title' in kept ? kept.title.length : 0).toBe(60)
})

test('state no other sessions says so', () => {
  const s = sheetOf({ rows: [row('me', { lastReplyAt: NOW - MIN })] })
  expect([s.sessions.label, s.sessions.empty]).toEqual(['Sessions 0', 'No other sessions yet'])
})

test('state a part that fails to draw says Could not draw this part and the rest still draws', () => {
  const s = sheetOf({ rows: [row('me', { lastReplyAt: NOW - MIN }), row('bad', { at: Number.NaN }), row('good', { at: NOW - 1000 })] })
  expect(s.sessions.lines.map(l => [l.title, l.bad]).sort()).toEqual([['Could not draw this part', true], ['app-good', false]])
  expect(line(s, 'size')?.value).toBe('20% full')
})

test('every word the sheet holds is in the table or built from it', () => {
  const s = sheetOf({ usage: BIG, welcome: { span: MIN, since: NOW, finished: 1, failed: 0 }, agents: agents('running'), rows: [row('me', { state: 'waiting', lastReplyAt: NOW - 90 * MIN }), row('s1', { state: 'failed' })] })
  expect(wordsOf(s).every(x => x.length > 0)).toBe(true)
  expect(wordsOf(s)).toContain(W.groupSessions(1))
})

test('a 12 hour zone is written in 12 hour form (the pane itself always asks for 24 hour, see format.ts)', () => {
  const s = sheetOf({ zone: UTC12, usage: usage({ rateLimits: limits({ five_hour: 100 }, '2026-11-30T15:00:00Z') }) })
  expect(line(s, 'five')?.value).toBe('Limit reached · resets 3:00 PM')
  expect(CLOSED.expanded).toBe(false)
})

test('every line has a What is this answer, and /vaken prints it', () => {
  const variants = [
    sheetOf(),
    sheetOf({ usage: usage({ rateLimits: [] }) }),
    sheetOf({ usage: usage({ rateLimits: limits({ five_hour: 80, spend_limit: 3 }) }) }),
    sheetOf({ usage: usage({ credits: undefined }) }),
    sheetOf({ agents: agents('working', 'working') }),
    sheetOf({ usage: undefined }),
  ]
  for (const s of variants) {
    const lines = [...s.chat, ...(s.limits ?? [])]
    expect(lines.length).toBeGreaterThan(0)
    for (const l of lines) {
      expect(l.what.trim().length).toBeGreaterThan(0)
      expect(textOf(s)).toContain(l.what)
    }
  }
})

test('session rows and the welcome also have a What is this answer, printed by /vaken', () => {
  const s = sheetOf({ agents: agents('working', 'waiting'), rows: [row('me', { lastReplyAt: NOW - 10 * MIN }), row('other', { state: 'working', done: 1, total: 3 })], welcome: { span: 40 * MIN, since: NOW - 40 * MIN, finished: 1, failed: 0 } })
  const rows = s.sessions.lines
  expect(rows.length).toBe(1)
  expect(s.welcome).toBeDefined()
  const all = [s.welcomeWhat, ...rows.map(r => r.what)]
  for (const what of all) {
    expect(what.trim().length).toBeGreaterThan(0)
    expect(textOf(s)).toContain(what)
  }
})

test('W8 a worktree folder name reads without its six-character code', () => {
  expect(plainName('tidy-notes-1c413a')).toBe('tidy-notes')
  expect(plainName('Notes')).toBe('Notes')
  expect(plainName('build-2026')).toBe('build-2026')
})

test('quiet: when nothing needs the person, each group folds to its heading with one line of all is well', () => {
  const s = sheetOf({ rows: [row('me', { lastReplyAt: NOW - 10 * MIN }), row('s2', { state: 'done' })] })
  expect([s.folds.chat.quiet, s.folds.limits.quiet, s.folds.sessions.quiet]).toEqual([true, true, true])
  expect([s.folds.chat.open, s.folds.limits.open, s.folds.sessions.open]).toEqual([false, false, false])
  expect(s.folds.chat.summary).toBe('20% full')
  expect([s.folds.limits.summary, s.folds.limits.age], 'closed, an old figure says its age too').toEqual(['40%', '\u00a0· 10m ago'])
  expect(s.folds.sessions.summary).toBe('All quiet')
  expect(sheetOf({ rows: [row('me', { lastReplyAt: NOW - 10 * MIN }), row('s1', { state: 'working' }), row('s2', { state: 'done' })] }).folds.sessions.summary).toBe('1 working')
})

test('quiet: with no other session the group stays open and says so, never All quiet', () => {
  const s = sheetOf({ rows: [row('me', { lastReplyAt: NOW - 10 * MIN })] })
  expect([s.folds.sessions.quiet, s.folds.sessions.open, s.sessions.empty]).toEqual([false, true, 'No other sessions yet'])
})

test('a session list vaken could not read says so, with no count, never No other sessions yet', () => {
  const s = sheetOf({ rows: [], rowsRead: false })
  expect([s.sessions.label, s.sessions.empty, s.folds.sessions.open]).toEqual(['Sessions', 'Could not read the list', true])
  expect(sheetOf({ rows: [row('me')] }).sessions.empty).toBe('No other sessions yet')
})

test('quiet: a group the app gave no figure for says Not reported, never All quiet', () => {
  const s = sheetOf({ usage: usage({ rateLimits: [] }) })
  expect(s.folds.limits.summary).toBe('Not reported')
  expect(sheetOf({ usage: undefined }).folds.limits.summary).toBe('Not reported')
})

test('quiet: a group grows the moment something in it needs the person', () => {
  // A limit near the top opens the limits group
  expect(sheetOf({ usage: usage({ rateLimits: limits({ five_hour: 80 }) }) }).folds.limits).toMatchObject({ quiet: false, open: true })
  // A session that waits for the person, or failed, opens the sessions group
  for (const state of ['waiting', 'failed'] as const) {
    expect(sheetOf({ rows: [row('me', { lastReplyAt: NOW - 10 * MIN }), row('s1', { state })] }).folds.sessions).toMatchObject({ quiet: false, open: true })
  }
  // A press offered opens the chat group: a fresh chat offers Plan first, a long chat Handoff
  expect(sheetOf({ rows: [row('me')], usage: UNUSED }).folds.chat).toMatchObject({ quiet: false, open: true })
  expect(sheetOf({ usage: BIG }).folds.chat).toMatchObject({ quiet: false, open: true })
})

test('quiet: the person opens a quiet group by its heading, and a group that needs them cannot be folded away', () => {
  const open: Look = { expanded: false, open: new Set(['g-chat', 'g-limits', 'g-sessions']) }
  const s = sheetOf({}, open)
  expect([s.folds.chat.open, s.folds.limits.open, s.folds.sessions.open]).toEqual([true, true, true])
  expect(s.folds.chat.quiet).toBe(true)
  expect(sheetOf({ usage: usage({ rateLimits: limits({ five_hour: 80 }) }) }, CLOSED).folds.limits.open).toBe(true)
  // /vaken prints every fact whether a group is folded or not
  expect(textOf(sheetOf())).toContain('Chat size')
})

// Five things a person reads off the sheet, one test each
test('cost before you send: the chat says how long a reply stays cheap, and when it no longer is', () => {
  expect(line(sheetOf({ rows: [row('me', { lastReplyAt: NOW - 10 * MIN })] }), 'cheap')?.value).toBe('about 50 min left')
  expect(line(sheetOf({ rows: [row('me', { lastReplyAt: NOW - 61 * MIN })] }), 'cheap')?.value).toBe('Full cost now')
})

test('a session that needs you is never missed: a waiting or failed session is shown even past Show more, and opens its group', () => {
  const quiet = Array.from({ length: 7 }, (_, i) => row(`s${i}`, { state: 'done', at: NOW - i * MIN }))
  const late = row('late', { state: 'waiting', at: NOW - HOUR })
  const s = sheetOf({ rows: [row('me', { lastReplyAt: NOW - 10 * MIN }), ...quiet, late] })
  expect(s.sessions.lines.map(l => l.id)).toContain('late')
  expect(s.sessions.lines.find(l => l.id === 'late')?.right).toMatch(/^Stopped \d/)
  expect(s.sessions.more).toBe('Show more')
  expect(s.folds.sessions.open).toBe(true)
})

test('limits as a forecast: a rising pace says when the limit runs out, as an estimate', () => {
  // Five-hour readings every five minutes, rising a point each: the 60 points left run out at 17:00
  const history = Array.from({ length: 7 }, (_, i) => ({ at: NOW - (7 - i) * 5 * MIN, five: 40 - (7 - i) }))
  const s = sheetOf({ history, usage: usage({ rateLimits: limits({}, '2026-11-30T20:00:00Z') }) })
  expect(line(s, 'five')?.value).toBe('40% · runs out ~17:00')
})

test('welcome back with times: the break, the clock time it began, and what finished or failed', () => {
  expect(sheetOf({ welcome: { span: 2 * HOUR, since: NOW - 2 * HOUR, finished: 1, failed: 1 } }).welcome).toBe('Back after 2 h (since 10:00): 1\u00a0done, 1\u00a0failed')
})

test('presses that fit the moment: Plan first on a fresh chat, Compact on a big cold one, Handoff on a high one, none on a calm one', () => {
  const keys = (s: Sheet) => s.presses.map(p => p.slot)
  expect(keys(sheetOf({ rows: [row('me')], usage: UNUSED }))).toEqual(['p3'])
  expect(keys(sheetOf({ usage: BIG, rows: [row('me', { lastReplyAt: NOW - 90 * MIN })] }))).toContain('p2')
  expect(keys(sheetOf({ usage: BIG }))).toContain('p5')
  expect(keys(sheetOf())).toEqual([])
})

// The narrowest pane (279 pt, 28 text columns on a Mac) cut a row of 32 letters of label and value, so 30 is the fit. Each row has words
// that stay whole there, the longest limit names, shares and times among them
test('the longest limit rows stay whole in the narrowest pane', () => {
  const fit = 30
  const at = (over: Parameters<typeof sheetOf>[0]) => sheetOf(over).limits ?? []
  const old = { rows: [row('me', { state: 'done' as const, lastReplyAt: NOW - 11 * HOUR })] }
  const none = { rows: [row('me', { state: 'new' as const })] }
  const days = '2026-12-03T22:59:00Z'
  const climb = Array.from({ length: 7 }, (_, i) => ({ at: NOW - (7 - i) * 5 * MIN, five: 40 - (7 - i) }))
  const all = [
    at({ usage: usage({ rateLimits: limits({ five_hour: 99, seven_day: 99, seven_day_sonnet: 99, spend_limit: 99 }, days) }) }),
    at({ usage: usage({ rateLimits: limits({ five_hour: 100, seven_day: 100, seven_day_sonnet: 100, spend_limit: 100 }, days) }) }),
    at({ ...old, usage: usage({ rateLimits: limits({ seven_day_sonnet: 88, spend_limit: 88 }) }) }),
    at({ ...none, usage: usage({ rateLimits: limits({ seven_day_sonnet: 88, spend_limit: 88 }) }) }),
    at({ usageAt: NOW - 50 * MIN }),
    at({ history: climb, usage: usage({ rateLimits: limits({}, '2026-11-30T20:00:00Z') }) }),
    at({ usage: usage({ rateLimits: limits({ seven_day: 60 }, days) }) }),
  ].flat()
  expect(all.some(l => l.value.includes('runs out'))).toBe(true)
  for (const l of all) {
    const words = [l.value, ...(l.short ?? [])].at(-1) as string
    expect(l.label.length + words.length, `${l.label} ${words}`).toBeLessThanOrEqual(fit)
    if (l.detail !== undefined) expect(l.label.length + l.detail.length, `${l.label} ${l.detail}`).toBeLessThanOrEqual(fit)
  }
})

test('a long chat on a plan turns Cheap to reply amber in its last five minutes, so a reply still comes in time', () => {
  const big = usage({ context: { tokens: 120_000, window: 1_000_000, percent: 12 } })
  const at = (ago: number) => sheetOf({ usage: big, rows: [row('me', { lastReplyAt: NOW - ago * MIN })] })
  expect([line(at(56), 'cheap')?.value, line(at(56), 'cheap')?.tone]).toEqual(['about 4 min left', 'warn'])
  expect(at(56).folds.chat.quiet).toBe(false)
  expect(line(at(50), 'cheap')?.tone).toBe('normal')
  // A small chat costs little to read again: no warning
  expect(line(sheetOf({ rows: [row('me', { lastReplyAt: NOW - 56 * MIN })] }), 'cheap')?.tone).toBe('normal')
})

test('the folded limits line says the tighter limit, and names the week when it is that one', () => {
  const fold = (five: number, week: number) => sheetOf({ usage: usage({ rateLimits: limits({ five_hour: five, seven_day: week }, '2026-11-30T20:00:00Z') }) }).folds.limits.summary
  expect(fold(10, 70)).toBe('Week: 70% used')
  expect(fold(50, 20)).toBe('50% used')
  // a low one says what is left, as its open row does
  expect(fold(50, 80)).toBe('Week: 20% left')
  expect(fold(100, 80)).toBe('0% left')
  expect(`${W.groupLimits} ${W.foldUsed(W.foldWeek, 74)}`.length).toBeLessThanOrEqual(34)
})

test("a press's reason is short", () => {
  for (const k of ['p2Says', 'p3Says', 'p5Says'] as const) expect(W[k].length).toBeLessThanOrEqual(25)
})

test('a session that waits or failed says for how long and sorts first, then the latest', () => {
  const s = sheetOf({ rows: [row('me', { lastReplyAt: NOW - MIN }), row('new1', { state: 'working', at: NOW - MIN }), row('w1', { state: 'waiting', at: NOW - 30 * MIN, since: NOW - 25 * MIN }), row('f1', { state: 'failed', at: NOW - 3 * MIN, since: NOW - 3 * MIN })] })
  expect(s.sessions.lines.map(l => [l.id, l.right])).toEqual([['f1', 'Failed 3m'], ['w1', 'Stopped 25m'], ['new1', 'Working']])
})

test('replies left before the app compacts are said only when few are left, at the pace of the last few', () => {
  expect(repliesLeft([100_000, 110_000, 120_000], 120_000, 167_000)).toBe(4)
  expect(repliesLeft([100_000, 110_000], 110_000, 167_000)).toBeUndefined()
  expect(repliesLeft([10_000, 11_000, 12_000], 12_000, 167_000)).toBeUndefined()
  expect(repliesLeft([150_000, 160_000, 166_000], 166_000, 167_000)).toBe(1)
  expect(repliesLeft([100_000, 100_000, 100_000], 100_000, 167_000)).toBeUndefined()
  expect(repliesLeft([100_000, 110_000, 120_000], 120_000, undefined)).toBeUndefined()
  const s = sheetOf({ usage: usage({ context: { tokens: 128_000, window: 1_000_000, real: 200_000, compactAt: 167_000 } }), growth: [108_000, 118_000, 128_000] })
  expect(line(s, 'size')?.value).toBe('64% · ~3 replies left')
  expect(line(s, 'size')?.detail).toBe('128k of 200k')
  expect(`${W.w2Label} ${W.w2Replies(64, 10)}`.length).toBeLessThanOrEqual(34)
  expect(W.w2Replies(9, 1)).toBe('9% · ~1 reply left')
})

test('the growth steps are read only after a reply, and start again when the chat falls', async () => {
  const mem = new Map<string, unknown>()
  let tokens = 100_000
  const reach: Reach = {
    now: async () => NOW, sessionId: async () => 'me', get: async k => mem.get(k), set: async (k, v) => void mem.set(k, v), del: async k => void mem.delete(k), keys: async () => [...mem.keys()],
    usage: async () => usage({ context: { tokens, window: 200_000 } }), agents: async () => [],
  }
  const memory: Memory = {}
  await look(reach, UTC12, false, memory)
  expect(memory.growth).toBeUndefined()
  for (const t of [100_000, 110_000, 120_000, 130_000, 140_000, 150_000]) {
    tokens = t
    memory.replied = true
    await look(reach, UTC12, false, memory)
  }
  expect(memory.growth).toEqual([110_000, 120_000, 130_000, 140_000, 150_000])
  tokens = 30_000
  memory.replied = true
  await look(reach, UTC12, false, memory)
  expect(memory.growth).toEqual([30_000])
  expect(memory.replied).toBe(false)
})

// Closed groups, hidden rows, shared names and figures that are missing
const SHUT = { expanded: false, open: new Set<string>(), shut: new Set(['g-chat', 'g-limits', 'g-sessions']) }
const others = (...states: Array<'waiting' | 'failed' | 'working' | 'done'>) => [row('me', { lastReplyAt: NOW - 10 * MIN }), ...states.map((state, i) => row(`s${i}`, { state }))]

test('a sessions group the person closed says what waits or failed, never All quiet', () => {
  const said = (...states: Parameters<typeof others>) => {
    const f = sheetOf({ rows: others(...states) }, SHUT).folds.sessions
    expect(f.open).toBe(false)
    return f.summary
  }
  expect(said('failed', 'done')).toBe('1 failed')
  expect(said('waiting', 'waiting', 'working')).toBe('2 stopped')
  expect(said('failed', 'waiting')).toBe('1 failed · 1 stopped')
  // a working one with no change needs a look too, so it is named
  const still = sheetOf({ rows: [...others('failed'), row('old', { state: 'working', at: NOW - 30 * MIN })] }, SHUT).folds.sessions.summary
  expect(still).toBe('1 failed · 1 stuck?')
})

test('the closed sessions line counts every working session, not only the rows drawn', () => {
  expect(sheetOf({ rows: others(...Array.from({ length: 8 }, () => 'working' as const)) }).folds.sessions.summary).toBe('8 working')
})

test('a closed limits group names a model limit that is low and the tightest', () => {
  const said = (opus: number) => sheetOf({ usage: usage({ rateLimits: limits({ five_hour: 10, seven_day: 20, seven_day_opus: opus }) }) }, SHUT).folds.limits.summary
  expect(said(100)).toBe('Opus: 0% left')
  expect(said(50)).toBe('Week: 20% used')
})

test('Show more is offered only when it shows another row', () => {
  expect(sheetOf({ rows: others(...Array.from({ length: 6 }, () => 'waiting' as const)) }).sessions.more).toBeUndefined()
  expect(sheetOf({ rows: others(...Array.from({ length: 6 }, () => 'done' as const)) }).sessions.more).toBe('Show more')
})

test('two worktrees of one name keep their codes, and a row with no name is called Session', () => {
  const titles = (...t: string[]) => sheetOf({ rows: [row('me'), ...t.map((title, i) => row(`s${i}`, { title }))] }).sessions.lines.map(l => l.title)
  expect(titles('tidy-notes-1c413a', 'tidy-notes-9f0e21')).toEqual(['tidy-notes-1c413a', 'tidy-notes-9f0e21'])
  expect(titles('tidy-notes-1c413a', 'other')).toEqual(['tidy-notes', 'other'])
  expect(titles('')).toEqual(['Session'])
})

test('a chat share that is no number falls back to the tokens, and Extra usage is 100% only when it is spent', () => {
  for (const percent of [NaN, null as unknown as number]) {
    expect(line(sheetOf({ usage: usage({ context: { tokens: 40_000, window: 200_000, percent } }) }), 'size')?.value).toBe('20% full')
  }
  const extra = (p: number) => line(sheetOf({ usage: usage({ rateLimits: limits({ spend_limit: p }) }) }), 'credits')?.value
  expect([extra(74), extra(75), extra(99.6), extra(100)]).toEqual(['74% used', 'Only 25% left', 'Only 1% left', '100% used'])
})

test('no description ends a sentence twice', () => {
  const s = sheetOf({ rows: [row('me', { lastReplyAt: NOW - 10 * MIN }), row('s1', { state: 'working', at: NOW - 30 * MIN }), row('s2', { state: 'failed' })] })
  expect(s.sessions.lines.some(l => l.what.includes('look at it'))).toBe(true)
  for (const l of [...s.chat, ...(s.limits ?? []), ...s.sessions.lines]) expect(l.what).not.toContain('..')
})

test('Extra usage turns amber as the limits do, opens its group and is named when the person closes it', () => {
  const at = (p: number, look = CLOSED) => sheetOf({ usage: usage({ rateLimits: limits({ spend_limit: p }) }) }, look)
  expect([line(at(74), 'credits')?.tone, line(at(75), 'credits')?.tone, line(at(100), 'credits')?.tone]).toEqual(['normal', 'warn', 'warn'])
  expect([at(74).folds.limits.open, at(90).folds.limits.open]).toEqual([false, true])
  expect(at(90, SHUT).folds.limits.summary).toBe('Extra: 10% left')
})

test('closed by the person, an empty session list says None yet and an unread one Not reported, never All quiet', () => {
  expect(sheetOf({ rows: [row('me')] }).folds.sessions.summary).toBe('None yet')
  expect(sheetOf({ rows: [], rowsRead: false }).folds.sessions.summary).toBe('Not reported')
})
