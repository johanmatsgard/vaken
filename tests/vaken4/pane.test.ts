// The pane as the engine draws it: widths, names, hover, presses, motion, the thirty-second look, and the slash command.
import { expect } from 'claude-code/testing'
import { test } from './slow'

import { dotSvg } from '../hooks/draw'
import { wordsThatFit } from '../hooks/view'
import { LOOK_MS, REDRAW_GAP_MS } from '../hooks/rules'
import { textOf } from '../hooks/text'
import { BLANK_MAX_PT, COL_PT_WIN, DARK, INK, LIGHT, coverBlanks } from '../hooks/tokens'
import { HOUR, MIN, NOW, SEC, UNUSED, UTC24, agents, clockAt, engine, paneProps, row, sheetOf, usage } from './kit'
import { USE_KEY } from '../hooks/history'
import { LOOK_KEY, ROW_PREFIX } from '../hooks/store'
import type { Row } from '../hooks/store'

type Node = { type?: string; key?: string; props?: Record<string, unknown>; text?: string }
type Pane = {
  find: (q: unknown) => Promise<unknown>
  findAll: (q: unknown) => Promise<Node[]>
  press: (q: unknown) => Promise<void>
  redraw: () => Promise<void>
  drawn: () => Promise<unknown>
  unmount: () => Promise<void>
}

const COLUMN_PT = 8  // The width the test gives a text column when it turns a width in points into columns
const WIDTHS_PT = [844 / 3, 357, 400, 640]  // The narrowest docked pane, two wider ones, and the widest the app allows beside the chat

const stored = (id: string, over: Record<string, unknown> = {}) => [
  `${ROW_PREFIX}${id}`,
  { id, title: `app-${id}`, state: 'working', at: NOW - MIN, since: NOW - 5 * MIN, ...over },
] as const

async function open($: Parameters<Parameters<typeof test>[1]>[0], on: Parameters<Parameters<typeof test>[1]>[1], seed: Record<string, unknown> = {}, columns = 120) {
  const clock = clockAt(on)
  const world = engine(on, seed)
  await $.session.start({ cwd: '/work/my-app', surface: 'desktop', isInteractive: true })
  await clock.settle()
  const pane = (await $.ui.mount({ plugin: 'vaken', surface: 'desktop', component: 'Pane', requestId: 'vaken', props: paneProps(columns) })) as unknown as Pane
  await clock.settle()
  return { clock, world, pane }
}

const texts = async (pane: Pane): Promise<string[]> => (await pane.findAll({ type: 'Text' })).map(n => String(n.text ?? n.props?.children ?? ''))
const props = (n: Node): Record<string, unknown> => n.props ?? (n as unknown as Record<string, unknown>)

test('the pane draws the groups in the fixed order', async ($, on) => {
  const { pane } = await open($, on, Object.fromEntries([stored('other', { state: 'waiting' })]))
  const words = (await texts(pane)).join('\n')
  expect(words).not.toContain('Needs your input')
  const at = ['This chat', 'Plan usage limits', 'Sessions'].map(w => words.indexOf(w))
  expect(at.every(i => i >= 0)).toBe(true)
  expect([...at].sort((a, b) => a - b)).toEqual(at)
})

const LONG = 'a-rather-long-folder-name-for-a-session'  // A name no narrow pane can hold
const sizeOf = async (pane: Pane) => {
  const svgs = (await pane.findAll({ type: 'Svg' })).map(n => `${String(props(n).key ?? '')}:${String(props(n).width)}x${String(props(n).height)}`)
  // an unseen press is blanks and grows with the pane on purpose; every button a person sees keeps its size
  const presses = (await pane.findAll({ type: 'Button' })).map(n => String(props(n).label).trim())
  return { svgs, presses }
}

const holds: Array<Awaited<ReturnType<typeof sizeOf>>> = []
for (const pt of WIDTHS_PT) {
  test(`the pane holds together at ${Math.round(pt)} pt`, async ($, on) => {
    const { pane } = await open($, on, Object.fromEntries([stored('other', { title: LONG, state: 'waiting' })]), Math.round(pt / COLUMN_PT))
    const all = await pane.findAll({})
    expect(all.length).toBeGreaterThan(10)
    const w = (await texts(pane)).join('\n')
    expect(w).toContain('Plan usage limits')
    expect(w).toContain('Chat size')
    const widths = all.map(n => Number(props(n).width)).filter(n => Number.isFinite(n) && n > 0)
    for (const x of widths) expect(x).toBeLessThanOrEqual(pt)
    // names are cut with an ellipsis, in a box that may shrink to nothing
    const cut = (await pane.findAll({ type: 'Text' })).filter(n => props(n).wrap === 'truncate-end')
    expect(cut.length).toBeGreaterThan(0)
    expect((await texts(pane)).some(t => t.includes(LONG)), 'the long name is drawn whole and cut by the engine').toBe(true)
    for (const n of (await pane.findAll({ type: 'Text' })).filter(t => String(t.text ?? t.props?.children ?? '') === LONG)) {
      expect(props(n).wrap, 'a long name must be cut with an ellipsis').toBe('truncate-end')
    }
    // a row's value stays on one line, as the app's own rows: cut at its end, never wrapped into a taller row
    const figures = (await pane.findAll({ type: 'Text' })).filter(n => props(n).tabular === true)
    expect(figures.length).toBeGreaterThan(0)
    for (const n of figures) expect(props(n).wrap, `the value "${String(n.text ?? n.props?.children ?? "")}" can wrap into a taller row`).toBe('truncate-end')
    // buttons and drawings keep their size at every width
    holds.push(await sizeOf(pane))
    if (holds.length === WIDTHS_PT.length) {
      for (const h of holds) {
        expect(h.presses).toEqual(holds[0].presses)
        expect(h.svgs.filter(x => !x.includes('NaN') && !/^(?:cap|root)/.test(x))).toEqual(holds[0].svgs.filter(x => !x.includes('NaN') && !/^(?:cap|root)/.test(x)))
      }
    }
  })
}

test('every drawing and every press has a name: the app drops a drawing with no words, corners and spacers included', async ($, on) => {
  const { pane } = await open($, on, Object.fromEntries([stored('other', { state: 'waiting' }), stored('b'), stored('c')]))
  const svgs = await pane.findAll({ type: 'Svg' })
  expect(svgs.length).toBeGreaterThan(0)
  for (const s of svgs) expect(String(props(s).alt ?? '').trim(), `a picture has no alt: ${String(props(s).key ?? s.key)}`).not.toBe('')
  // a quiet heading's press is blanks laid over its own heading words, which a reader meets as plain text
  const cover = (b: Node) => /-(fold|toggle)$/.test(String(props(b).key ?? b.key)) && String(props(b).label ?? '').trim() === ''
  const buttons = (await pane.findAll({ type: 'Button' })).filter(b => !cover(b))
  expect(buttons.length).toBeGreaterThan(0)
  // the app draws a press's name, so a blank press is named by its arrow's unseen word, which says what a press does
  const folds = (await pane.findAll({ type: 'Button' })).filter(cover).length
  const hints = svgs.filter(x => /press the (heading|row)/.test(String(props(x).alt ?? ''))).length
  expect(hints, 'a blank heading press has no spoken hint beside it').toBe(folds)
  const names = buttons.map(b => String(props(b).label ?? '').trim())
  names.forEach((n, i) => expect(n, `a press has no name: ${String(props(buttons[i]).key ?? buttons[i].key)}`).not.toBe(''))
  // every press has a name of its own
  expect(new Set(names).size, 'two presses share a name').toBe(names.length)
})

test('under the pointer a figure with a detail shows it in its place, over the figure and never cut, and nothing is redrawn', async ($, on) => {
  const { pane, world, clock } = await open($, on)
  world.usage.value = usage()
  await clock.advance(LOOK_MS)
  await clock.settle()
  for (const [key, label] of [['l-chat-fold', 'Chat size'], ['l-limits-fold', 'Weekly limits']] as const) {
    await pane.redraw()
    if ((await texts(pane)).includes(label)) continue
    await pane.press({ key })
    await pane.redraw()
    await clock.settle()
  }
  const before = { ...world.counts }
  type Hid = Node & { type?: string; hover?: { display?: string }; children?: Hid[] }
  const flatten = (n: Hid): Hid[] => [n, ...(n.children ?? []).flatMap(flatten)]
  const tree = flatten((await pane.drawn()) as Hid)
  const said = (n: Hid) => flatten(n).filter(x => x.type === 'Text').map(x => (x.children ?? []).map(c => (typeof c === 'string' ? c : '')).join('')).join('')
  // a heading's brighter chevron is hidden too, a drawing with no words
  const hidden = tree.filter(n => n.type === 'Box' && props(n).display === 'none' && said(n) !== '')
  expect(hidden.map(said)).toEqual(['40k of 200k', expect.stringMatching(/^Resets \d\d:\d\d$/), expect.stringMatching(/^Resets (\w{3} )?\d\d:\d\d$/)])
  for (const n of hidden) {
    expect(n.hover).toMatchObject({ display: 'flex' })
    // laid over the figure from the right, as wide as it or wider, on a ground that hides it
    expect([props(n).position, props(n).right, props(n).minWidth]).toEqual(['absolute', 0, '100%'])
    expect(props(n).backgroundColor).toBeDefined()
    expect(props(n).left, 'a left edge would cut a detail longer than its figure').toBeUndefined()
  }
  // the detail follows the whole row: between the row's keyed box and it no other box has a key
  const keyOf = (n: Node) => String(props(n).key ?? n.key ?? '')
  const unkeyed = (n: Hid): Hid[] => (n.children ?? []).filter(c => c.type !== 'Box' || keyOf(c) === '').flatMap(c => [c, ...unkeyed(c)])
  for (const key of ['size', 'five', 'week']) expect(unkeyed(tree.find(n => n.type === 'Box' && keyOf(n) === key) as Hid).filter(n => hidden.includes(n)).length, key).toBe(1)
  // the long answers stay in /vaken
  const s = sheetOf()
  const all = await texts(pane)
  for (const what of [...s.chat.map(l => l.what), s.welcomeWhat]) expect(all).not.toContain(what)
  await pane.redraw()
  await clock.settle()
  expect(world.counts).toEqual(before)
})

test('a narrow pane says a limit in fewer words, a wide one in full', () => {
  const said = (columns: number): string => {
    const l = { key: 'week', label: 'Weekly limits', value: '62% · runs out ~Sat afternoon', short: ['62% · runs out ~Sat', 'Runs out ~Sat'] }
    return wordsThatFit({ ...l, what: '', tone: 'normal' }, columns)
  }
  expect([said(28), said(30), said(39), said(40), said(0)]).toEqual(['Runs out ~Sat', '62% · runs out ~Sat', '62% · runs out ~Sat', '62% · runs out ~Sat afternoon', '62% · runs out ~Sat afternoon'])
})

test('only what opens, closes or acts lights under the pointer: a heading does, a plain fact does not', async ($, on) => {
  const { pane } = await open($, on, Object.fromEntries([stored('other', { state: 'waiting' })]))
  // the drawn tree keeps a hover beside a node's props, not inside them (findAll leaves it out)
  type Drawn = Node & { type?: string; hover?: unknown; children?: Drawn[] }
  const walk = (n: Drawn): Drawn[] => [n, ...(n.children ?? []).flatMap(walk)]
  const boxes = walk((await pane.drawn()) as Drawn).filter(n => n.type === 'Box')
  const keyOf = (n: Node) => String(props(n).key ?? n.key ?? '')
  const hoverOf = (n: Node) => (n as unknown as { hover?: unknown }).hover
  const lit = (k: string) => boxes.some(n => keyOf(n) === k && hoverOf(n) !== undefined)
  // the app lights a box only while the pointer is on it or on something inside it, so a heading's press must lie INSIDE its lit box
  // (beside it, the press took the pointer and the heading never lit), and the brighter chevron must follow that same box
  for (const id of ['l-chat', 'l-limits', 'l-sessions']) {
    expect(lit(`${id}-lit`), `the heading ${id} lights`).toBe(true)
    const box = boxes.find(n => keyOf(n) === `${id}-lit`) as Drawn
    expect(walk(box).some(n => n.type === 'Button' && keyOf(n) === `${id}-fold`), `the press of ${id} lies inside its lit box`).toBe(true)
    const unkeyed = (n: Drawn): Drawn[] => (n.children ?? []).filter(c => c.type !== 'Box' || keyOf(c) === '').flatMap(c => [c, ...unkeyed(c)])
    const shown = unkeyed(box).filter(n => n.type === 'Box' && (hoverOf(n) as { display?: string } | undefined)?.display === 'flex')
    expect(shown.length, `the chevron of ${id} brightens with its heading`).toBe(1)
  }
  // a session row presses over its whole lit box too, not on its name alone
  const rowLit = boxes.find(n => keyOf(n) === 's-other-lit') as Drawn
  expect(lit('s-other-lit')).toBe(true)
  const press = walk(rowLit).find(n => n.type === 'Button')
  expect(press && keyOf(press)).toBe('s-other-toggle')
  expect(String(props(press as Node).label).trim()).toBe('')
  const s = sheetOf()
  const facts = [...s.chat, ...(s.limits ?? [])].map(l => boxes.find(n => keyOf(n) === l.slot)).filter((n): n is Node => n !== undefined)
  expect(facts.length).toBeGreaterThan(0)
  for (const box of facts) expect(hoverOf(box), `the fact ${keyOf(box)} lights`).toBeUndefined()
})

test('a refresh with nothing changed draws nothing', async ($, on) => {
  const { world, clock } = await open($, on)
  const first = world.drawn.count
  expect(first).toBeGreaterThan(0)
  const reads = world.counts.keys
  for (let i = 0; i < 4; i += 1) {
    await clock.advance(LOOK_MS)
    await clock.settle()
  }
  expect(world.drawn.count).toBe(first)
  expect(world.counts.keys).toBeGreaterThan(reads)
})

test('a look every thirty seconds redraws when a figure changed', async ($, on) => {
  const { world, clock } = await open($, on)
  const first = world.drawn.count
  world.usage.value = usage({ rateLimits: [{ kind: 'five_hour', percentUsed: 41, resetsAt: '2026-11-30T17:00:00Z' }] })
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect(world.drawn.count).toBeGreaterThan(first)
})

test('a change within a tenth of a second of the last draw is drawn after the gap, not lost', async ($, on) => {
  const { world, clock } = await open($, on)
  const first = world.drawn.count
  await $.turn.complete({ answer: '', durationMs: 1000, isAborted: false, turnId: 't1', reason: 'answer' })
  await clock.settle()
  expect(world.drawn.count).toBe(first)
  await clock.advance(REDRAW_GAP_MS)
  await clock.settle()
  expect(world.drawn.count).toBe(first + 1)
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect(world.drawn.count).toBe(first + 1)
})

test('the only motion is the pulse and a reduced-motion pane has none', () => {
  const moving = dotSvg(true)
  const still = dotSvg(false)
  expect(moving).toContain('<animate')
  expect(moving).toContain('prefers-reduced-motion')
  expect(moving, 'under the ask for no motion the pulsing dot is hidden and the still one shows').toMatch(/reduce\)\{[^}]*display:none\}[^}]*display:inline/)
  expect(still).not.toContain('<animate')
  expect(still).not.toContain('animateTransform')
})

test('the drawn pane holds no animation except the pulse', async ($, on) => {
  const { pane } = await open($, on, Object.fromEntries([stored('other', { state: 'working' })]))
  const sources = (await pane.findAll({ type: 'Svg' })).map(n => String(props(n).source ?? ''))
  const animated = sources.filter(s => s.includes('<animate'))
  for (const s of animated) {
    expect(s).toContain('prefers-reduced-motion')
    expect(s).not.toContain('animateTransform')
  }
})

test('a session that has not answered is never drawn as needing you, and no Answer press exists', async ($, on) => {
  const { pane, world, clock } = await open($, on)
  world.mem.set(`${ROW_PREFIX}me`, { id: 'me', title: 'my-app', state: 'waiting', at: NOW, since: NOW - MIN })
  await clock.advance(LOOK_MS)
  await clock.settle()
  await pane.redraw()
  const words = (await texts(pane)).join('\n')
  expect(words).not.toContain('Needs your input')
  expect(words).not.toContain('Answer')
  expect((await pane.findAll({ type: 'Button' })).some(b => String(props(b).label ?? '').includes('Answer'))).toBe(false)
})

test('a ready-made ask is added after a draft, never over it', async ($, on) => {
  const { pane, world, clock } = await open($, on)
  await pane.press({ key: 'p3' })
  await clock.settle()
  expect(world.modes).toEqual(['append'])
})

test('a ready-made ask fills the chat box with its full text and nothing is sent', async ($, on) => {
  const { pane, world, clock } = await open($, on)
  await pane.press({ key: 'p3' })
  await clock.settle()
  expect(world.filled.length).toBe(1)
  // a double click adds it once
  await pane.press({ key: 'p3' })
  expect(world.filled.length).toBe(1)
  expect(world.filled[0]).toBe(sheetOf({ rows: [row('me')], usage: UNUSED }).presses.find(p => p.slot === 'p3')?.fill)
})

test('a press is the own button of the app: a native chip, not a plain one and not a drawn pill', async ($, on) => {
  const { pane } = await open($, on)
  const buttons = (await pane.findAll({ type: 'Button' })).filter(b => /^p\d$/.test(String(props(b).key ?? b.key)))
  expect(buttons.length).toBeGreaterThan(0)
  for (const b of buttons) expect(props(b).plain).toBeUndefined()
  const boxes = (await pane.findAll({ type: 'Box' })).map(props)
  expect(boxes.filter(b => b.backgroundColor === DARK.button).length).toBe(0)
})

test('every group closes and opens by its heading, one that needs the person too, and a new need shows it open again', async ($, on) => {
  const { pane, clock, world } = await open($, on, Object.fromEntries([stored('other', { state: 'waiting' })]))
  const shown = async () => (await texts(pane)).some(x => x === 'app-other')
  const press = async () => {
    await pane.press({ key: 'l-sessions-fold' })
    await pane.redraw()
    await clock.settle()
  }
  // a waiting session needs the person: the group starts open
  expect(await shown()).toBe(true)
  await press()
  expect(await shown()).toBe(false)
  await press()
  expect(await shown()).toBe(true)
  // closed by the person, then calm, then needing again: the new need shows open
  await press()
  world.mem.set(`${ROW_PREFIX}other`, { id: 'other', title: 'app-other', state: 'done', at: NOW, since: NOW })
  await clock.advance(LOOK_MS)
  await clock.settle()
  world.mem.set(`${ROW_PREFIX}other`, { id: 'other', title: 'app-other', state: 'waiting', at: NOW, since: NOW })
  await clock.advance(LOOK_MS)
  await clock.settle()
  await pane.redraw()
  await clock.settle()
  expect(await shown()).toBe(true)
})

test('Show more and a session row open and close without a store write', async ($, on) => {
  const seed = Object.fromEntries(Array.from({ length: 9 }, (_, i) => stored(`s${i}`)))
  const { pane, world, clock } = await open($, on, seed)
  const writes = world.counts.set
  const shown = async () => (await texts(pane)).filter(x => x.startsWith('app-')).length
  // Nothing in it needs the person: the group is folded to its heading until it is pressed open
  expect(await shown()).toBe(0)
  await pane.press({ key: 'l-sessions-fold' })
  await pane.redraw()
  await clock.settle()
  const before = await shown()
  expect(before).toBeGreaterThan(0)
  await pane.press({ key: 'more' })
  await pane.redraw()
  await clock.settle()
  const wide = await shown()
  expect(wide).toBeGreaterThan(before)
  await pane.press({ key: 'more' })
  await pane.redraw()
  await clock.settle()
  expect(await shown()).toBe(before)
  await pane.press({ key: 's-s0-toggle' })
  await pane.redraw()
  await clock.settle()
  expect((await texts(pane)).join(' ')).toContain('Open it from the sidebar.')
  expect(world.counts.set).toBe(writes)
})

test('the turn that ends writes counts and times and never chat text', async ($, on) => {
  const { world, clock } = await open($, on)
  await $.turn.complete({ answer: 'SECRET words from the chat', durationMs: 1000, isAborted: false, turnId: 't1', reason: 'answer' })
  await clock.settle()
  expect(JSON.stringify([...world.mem.entries()])).not.toContain('SECRET')
  expect([...world.mem.keys()].some(k => k.startsWith(ROW_PREFIX))).toBe(true)
})

test('a new session is written as new, and a turn ends as done, waiting or failed', async ($, on) => {
  const { world, clock } = await open($, on)
  const stateOf = () => (world.mem.get(`${ROW_PREFIX}me`) as { state: string }).state
  expect(stateOf()).toBe('new')
  const base = { answer: '', durationMs: 1000, turnId: 't1' }
  await $.turn.complete({ ...base, isAborted: false, reason: 'answer' })
  await clock.settle()
  expect(stateOf()).toBe('done')
  await $.turn.complete({ ...base, isAborted: false, reason: 'refusal', refusal: { category: null, explanation: null } })
  await clock.settle()
  expect(stateOf()).toBe('waiting')
  await $.turn.complete({ ...base, isAborted: true, reason: 'aborted' })
  await clock.settle()
  expect(stateOf()).toBe('waiting')
  await $.turn.complete({ ...base, isAborted: false, reason: 'error' })
  await clock.settle()
  expect(stateOf()).toBe('failed')
})

test('helpers at work write Working and their steps to this session\'s row, so other windows show them, and the row rests when they are done', async ($, on) => {
  const { world, clock } = await open($, on)
  const mine = () => world.mem.get(`${ROW_PREFIX}me`) as { state: string; done?: number; total?: number; at: number }
  world.agents.value = agents('running', 'completed', 'completed')
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect(mine()).toMatchObject({ state: 'working', done: 2, total: 3 })
  const wroteAt = mine().at
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect(mine().at, 'a look with nothing new leaves the row alone').toBe(wroteAt)
  world.agents.value = []
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect(mine().state).toBe('new')
  expect(mine().done).toBeUndefined()
  await $.turn.complete({ answer: '', durationMs: 1000, isAborted: false, turnId: 't1', reason: 'answer' })
  await clock.settle()
  world.agents.value = agents('pending')
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect(mine().state).toBe('working')
  world.agents.value = []
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect(mine().state, 'back to the state the last turn left').toBe('done')
})

test('a draw the pane asks for itself is not a look: a counting-down pane still welcomes a break', async ($, on) => {
  const { world, clock, pane } = await open($, on, Object.fromEntries([stored('me', { state: 'done', lastReplyAt: NOW - MIN })]))
  expect(world.mem.get(LOOK_KEY)).toBe(NOW)
  let asked = world.drawn.count
  for (let i = 0; i < 40; i += 1) {
    await clock.advance(MIN)
    await clock.settle()
    // the app draws again each time the pane asks, as the real host does
    if (world.drawn.count > asked) {
      asked = world.drawn.count
      await pane.redraw()
      await clock.settle()
    }
  }
  expect(asked, 'the countdown asked for draws').toBeGreaterThan(1)
  expect(world.mem.get(LOOK_KEY), 'the pane\'s own draws wrote no look time').toBe(NOW)
})

test('the first draw already has the real figures: the pane opens after the first look', async ($, on) => {
  const { pane } = await open($, on, Object.fromEntries([stored('other', { state: 'waiting' })]))
  const words = (await texts(pane)).join('\n')
  expect(words).not.toContain('No other sessions yet')
  expect(words).toContain('Plan usage limits')
})

test('the timer\'s looks never move the look time, so a plain 40 minute break is welcomed back when the pane is drawn', async ($, on) => {
  const { world, clock, pane: first } = await open($, on)
  const lookAt = world.mem.get(LOOK_KEY)
  expect(lookAt).toBe(NOW)
  await clock.advance(40 * MIN)
  await clock.settle()
  expect(world.mem.get(LOOK_KEY), 'eighty ticks wrote no look time').toBe(lookAt)
  await first.unmount()
  const pane = (await $.ui.mount({ plugin: 'vaken', surface: 'desktop', component: 'Pane', requestId: 'vaken', props: paneProps(120) })) as unknown as Pane
  await clock.settle()
  expect((await texts(pane)).join('\n')).toContain('Back after 40 min')
  expect(world.mem.get(LOOK_KEY), 'the drawn pane is a look').toBe(NOW + 40 * MIN)
})

test('a pane nobody touched for hours still looks every 30 seconds, so another session that fails shows at once', async ($, on) => {
  const { world, clock } = await open($, on, Object.fromEntries([stored('other', { state: 'working' })]))
  for (let t = 0; t < 3 * HOUR; t += LOOK_MS) {
    await clock.advance(LOOK_MS)
    await clock.settle()
  }
  world.mem.set(`${ROW_PREFIX}other`, row('other', { state: 'failed', at: NOW + 3 * HOUR, since: NOW + 3 * HOUR }))
  const drawn = world.drawn.count
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect(world.drawn.count).toBeGreaterThan(drawn)
})

const said = async ($: Parameters<typeof open>[0], start: string): Promise<string> =>
  ((await $.command.run({ command: 'vaken', args: '' })) as unknown as { text: string }).text.split('\n').find(l => l.startsWith(start)) ?? ''
const end = ($: Parameters<typeof open>[0], reason: 'answer' | 'aborted' | 'error', turnId: string, over: Record<string, unknown> = {}) =>
  $.turn.complete({ answer: '', durationMs: 1000, isAborted: reason === 'aborted', turnId, reason, ...over } as never)

test('after a sleep the open pane gets its ages right at the first look, with nobody touching it', async ($, on) => {
  const { world, clock } = await open($, on)
  await end($, 'answer', 't1')
  await clock.settle()
  const drawn = world.drawn.count
  await clock.advance(3 * HOUR)
  await clock.settle()
  expect(world.drawn.count, 'the pane was asked to draw').toBeGreaterThan(drawn)
  expect(await said($, 'Cheap to reply')).toContain('Full cost now')
})

test('a turn that failed with no reply neither starts the cheap time again nor passes old limits for new', async ($, on) => {
  const { world, clock } = await open($, on, { [`${ROW_PREFIX}me`]: row('me', { state: 'done', at: NOW - 3 * HOUR, lastReplyAt: NOW - 3 * HOUR }) })
  const before = JSON.stringify(world.mem.get(USE_KEY) ?? null)
  await end($, 'error', 't1')
  await clock.settle()
  expect(await said($, 'Cheap to reply')).toContain('Full cost now')
  expect(JSON.stringify(world.mem.get(USE_KEY) ?? null), 'no reading is written').toBe(before)
  // One that failed after it had used tokens did get a reply, at some time in it: its start is the one time that is surely not too late
  await $.turn.start({ text: '', turnId: 't2' })
  await clock.advance(5 * MIN)
  await end($, 'error', 't2', { usage: { inputTokens: 1 } })
  await clock.settle()
  expect(await said($, 'Cheap to reply')).toContain('about 55 min left')
})

test('a session works from the start of its turn to its end, and only its own turns count', async ($, on) => {
  const { world, clock } = await open($, on)
  const mine = () => world.mem.get(`${ROW_PREFIX}me`) as Row
  await end($, 'aborted', 't1')
  await clock.settle()
  expect(mine().state).toBe('waiting')
  await $.turn.start({ text: 'a secret prompt', turnId: 'h1', agentId: 'helper' })
  expect(mine().state, "a helper's turn is not the chat's").toBe('waiting')
  await $.turn.start({ text: 'a secret prompt', turnId: 't2' })
  await clock.settle()
  expect(mine().state).toBe('working')
  await clock.advance(4 * LOOK_MS)
  await clock.settle()
  expect(mine().state, 'a look with no helpers leaves it working').toBe('working')
  expect(JSON.stringify([...world.mem.entries()]), 'the prompt is never stored').not.toContain('secret')
  await end($, 'answer', 't2')
  await clock.settle()
  expect(mine().state).toBe('done')
})

test('a long turn that gets further moves its row now and then, one that stands still does not', async ($, on) => {
  const { world, clock } = await open($, on)
  const mine = () => world.mem.get(`${ROW_PREFIX}me`) as Row
  await $.turn.start({ text: '', turnId: 't1' })
  for (let i = 1; i <= 60; i += 1) {
    world.usage.value = usage({ context: { tokens: 40_000 + i * 500, window: 200_000, percent: 20 } })
    await clock.advance(LOOK_MS)
    await clock.settle()
  }
  const at = mine().at
  expect(NOW + 30 * MIN - at, 'never half an hour behind').toBeLessThanOrEqual(6 * MIN)
  expect(mine().since, 'the state began once').toBe(NOW)
  await clock.advance(5 * MIN)  // one last mark for what moved since
  await clock.settle()
  const last = mine().at
  for (let i = 0; i < 60; i += 1) {
    await clock.advance(LOOK_MS)
    await clock.settle()
  }
  expect(mine().at, 'standing still moves nothing').toBe(last)
})

test('after /clear the chat keeps its folder as its name', async ($, on) => {
  const { world, clock } = await open($, on)
  const named = (world.mem.get(`${ROW_PREFIX}me`) as Row).title
  world.id.value = 'after-clear'
  await $.turn.start({ text: '', turnId: 't1' })
  await clock.settle()
  expect((world.mem.get(`${ROW_PREFIX}after-clear`) as Row).title).toBe(named)
})

test('after /clear the old timer ends and never writes over the chat that goes on', async ($, on) => {
  const { world, clock } = await open($, on)
  await $.turn.start({ text: '', turnId: 't1' })
  await end($, 'answer', 't1')
  await clock.settle()
  world.id.value = 'after-clear'
  await clock.advance(7 * SEC)
  await $.turn.start({ text: '', turnId: 't2' })
  await clock.settle()
  const state = (): string => (world.mem.get(`${ROW_PREFIX}after-clear`) as Row).state
  world.agents.value = agents('running')
  await clock.advance(72 * SEC)
  await clock.settle()
  world.agents.value = agents('completed')
  for (let i = 0; i < 120; i += 1) {
    await clock.advance(SEC)
    await clock.settle()
    expect(state()).toBe('working')
  }
})

test('after /clear the pane shows the new chat at the next look, and the old one leaves the list', async ($, on) => {
  const { world, clock, pane } = await open($, on)
  world.usage.value = usage({ context: { tokens: 164_000, window: 200_000, percent: 82 } })
  await clock.advance(LOOK_MS)
  await clock.settle()
  const title = (world.mem.get(`${ROW_PREFIX}me`) as Row).title
  const drawn = world.drawn.count
  world.id.value = 'after-clear'
  world.usage.value = usage({ context: { window: 200_000 } })
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect(world.drawn.count).toBeGreaterThan(drawn)
  await pane.redraw()
  expect((await texts(pane)).join('\n')).not.toContain('82%')
  expect([...world.mem.keys()].filter(x => x.startsWith(ROW_PREFIX))).toEqual([`${ROW_PREFIX}after-clear`])
  expect(world.mem.get(`${ROW_PREFIX}after-clear`)).toMatchObject({ title, state: 'new' })
  // The new chat has a timer of its own
  world.usage.value = usage({ context: { tokens: 60_000, window: 200_000, percent: 30 } })
  const before = world.drawn.count
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect(world.drawn.count).toBeGreaterThan(before)
})

test('a chat opened again drops the count of helpers that ended with it', async ($, on) => {
  const { world } = await open($, on, Object.fromEntries([stored('me', { state: 'working', done: 1, total: 4 })]))
  const mine = world.mem.get(`${ROW_PREFIX}me`) as Row
  expect([mine.state, mine.done, mine.total]).toEqual(['waiting', undefined, undefined])
})

test('the plugin started again in the middle of a turn leaves the chat working, and its end is still seen', async ($, on) => {
  const { world, clock } = await open($, on)
  const state = () => (world.mem.get(`${ROW_PREFIX}me`) as Row).state
  await $.turn.start({ text: '', turnId: 't1' })
  await $.session.start({ cwd: '/work/my-app', surface: 'desktop', isInteractive: true })
  await clock.settle()
  expect(state()).toBe('working')
  await end($, 'answer', 't1')
  await clock.settle()
  expect(state()).toBe('done')
})

test('a turn end the store would not take is written at the next look', async ($, on) => {
  const { world, clock } = await open($, on)
  await $.turn.start({ text: '', turnId: 't1' })
  await clock.advance(MIN)
  world.failSets.value = true
  await end($, 'answer', 't1')
  await clock.settle()
  expect((world.mem.get(`${ROW_PREFIX}me`) as Row).state).toBe('working')
  world.failSets.value = false
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect(world.mem.get(`${ROW_PREFIX}me`)).toMatchObject({ state: 'done', lastReplyAt: NOW + MIN })
})

test('a chat whose helpers get further is not called one with no change', async ($, on) => {
  const { world, clock } = await open($, on)
  await $.turn.start({ text: '', turnId: 't1' })
  for (let i = 0; i < 60; i += 1) {
    world.agents.value = [{ status: 'running', id: 'h', description: 'x', tokenCount: i * 1000 }]
    await clock.advance(LOOK_MS)
    await clock.settle()
  }
  const at = (world.mem.get(`${ROW_PREFIX}me`) as Row).at
  expect(NOW + 30 * MIN - at).toBeLessThanOrEqual(6 * MIN)
})

test('a chat opened again keeps its state, and one left in the middle of a turn is waiting', async ($, on) => {
  const { world } = await open($, on, Object.fromEntries([stored('me', { state: 'failed', lastReplyAt: NOW - MIN })]))
  expect((world.mem.get(`${ROW_PREFIX}me`) as Row).state).toBe('failed')
  world.mem.set(`${ROW_PREFIX}cut`, row('cut', { state: 'working' }))
  world.id.value = 'cut'
  await $.session.start({ cwd: '/work/my-app', surface: 'desktop', isInteractive: true })
  expect((world.mem.get(`${ROW_PREFIX}cut`) as Row).state).toBe('waiting')
})

test('a broken store row shows as Could not draw this part', async ($, on) => {
  const { pane } = await open($, on, { [`${ROW_PREFIX}x`]: 'garbage' })
  const words = (await texts(pane)).join('\n')
  expect(words).toContain('Could not draw this part')
})

test('a second session in the same process keeps its own look and its own timer', async ($, on) => {
  const { world, clock } = await open($, on)
  const first = (await $.command.run({ command: 'vaken', args: '' })) as unknown as { text: string }
  world.usage.value = usage({ context: { tokens: 150_000, window: 200_000, percent: 75 } })
  world.id.value = 'second'
  await $.session.start({ cwd: '/work/other-app', surface: 'desktop', isInteractive: true })
  await clock.settle()
  const second = (await $.command.run({ command: 'vaken', args: '' })) as unknown as { text: string }
  expect(second.text).not.toBe(first.text)
  expect(second.text).toContain('75')
  world.id.value = 'me'
  const back = (await $.command.run({ command: 'vaken', args: '' })) as unknown as { text: string }
  expect(back.text, 'the first session still shows its own last look').toBe(first.text)
  // each session's timer looks with its own session id: after a tick the second session's row is the one written to
  world.id.value = 'second'
  world.agents.value = agents('running')
  await clock.advance(LOOK_MS)
  await clock.settle()
  expect((world.mem.get(`${ROW_PREFIX}second`) as { state: string }).state, 'the helpers are written to the second row').toBe('working')
  expect((world.mem.get(`${ROW_PREFIX}me`) as { state: string }).state).not.toBe('working')
  expect(world.mem.has(`${ROW_PREFIX}second`)).toBe(true)
  expect(world.mem.has(`${ROW_PREFIX}me`)).toBe(true)
})

test('a pane started on a store an earlier run left keeps that run\'s rows and reply time', async ($, on) => {
  const seed = Object.fromEntries([stored('me', { state: 'done', lastReplyAt: NOW - 3 * MIN }), stored('other', { state: 'waiting' }), [LOOK_KEY, NOW - MIN]])
  const { world } = await open($, on, seed)
  const mine = world.mem.get(`${ROW_PREFIX}me`) as { lastReplyAt?: number }
  expect(mine.lastReplyAt, 'the reply time survives the restart').toBe(NOW - 3 * MIN)
  expect([...world.mem.keys()].filter(k => k.startsWith(ROW_PREFIX)).sort()).toEqual([`${ROW_PREFIX}me`, `${ROW_PREFIX}other`])
})

test('the slash command says the same facts as the pane', async ($, on) => {
  const { world } = await open($, on, Object.fromEntries([stored('other', { state: 'waiting' })]))
  const out = (await $.command.run({ command: 'vaken', args: '' })) as unknown as { text: string }
  expect((out as { isTextDisplayOnly?: boolean }).isTextDisplayOnly, 'the answer is for the person alone and goes to no request').toBe(true)
  expect(typeof out.text).toBe('string')
  const sheet = sheetOf({ rows: [row('me', { state: 'waiting' }), row('other', { title: 'app-other', state: 'waiting' })], usage: world.usage.value as never, zone: UTC24 })
  const mine = textOf(sheet).split('\n').filter(l => l.includes('Plan usage limits') || l.includes('Chat size'))
  for (const l of mine) expect(out.text).toContain(l.split(':')[0] as string)
  expect(out.text).not.toContain('Needs your input')
})

test('another command is left alone', async ($, on) => {
  await open($, on)
  const out = (await $.command.run({ command: 'other', args: '' }).catch(() => undefined)) as unknown
  expect(JSON.stringify(out ?? '')).not.toContain('Plan usage limits')
})

const lum = (hex: string): number => {
  const ch = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
}
const ratio = (a: string, b: string): number => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)

test('the pane follows the app look: its ground, greys and words are the app own colours, light and dark', async ($, on) => {
  const { pane } = await open($, on)
  const root = (await pane.findAll({ type: 'Box' })).find(n => String(n.key ?? props(n).key) === 'root')
  expect(root, 'the pane has a root box').toBeDefined()
  expect(props(root as Node).backgroundColor, 'the ground is the app colour name that is its pane ground in both looks').toBe(INK.ground)
  const colours = (await pane.findAll({ type: 'Text' })).map(n => String(props(n).color ?? ''))
  for (const c of colours) expect(['text', 'inactive', 'warning', 'error', '']).toContain(c)
  for (const look of [DARK, LIGHT]) {
    for (const c of [look.text, look.label, look.warnText, look.dangerText]) expect(ratio(c, look.ground)).toBeGreaterThanOrEqual(4.5)
    for (const c of [look.chevron, look.danger]) expect(ratio(c, look.ground)).toBeGreaterThanOrEqual(3)
  }
})

// A see-through grey laid over a ground, as the app blends it
const over = (rgba: string, under: string): number => {
  const [c, , , a] = (rgba.match(/[\d.]+/g) ?? []).map(Number) as [number, number, number, number]
  return a * c + (1 - a) * parseInt(under.slice(1, 3), 16)
}

test('each see-through grey lands within one level of the native grey in both looks', () => {
  const cases: [string, keyof typeof DARK, keyof typeof DARK][] = [[INK.fill, 'fill', 'ground'], [INK.hover, 'hover', 'ground'], [INK.track, 'track', 'ground'], [INK.fillHover, 'fillHover', 'fill']]
  for (const [ink, role, under] of cases) {
    for (const look of [DARK, LIGHT]) expect(Math.abs(over(ink, look[under]) - parseInt(look[role].slice(1, 3), 16)), `${role} over ${under}`).toBeLessThanOrEqual(1)
  }
})

test('every drawing carries both looks and shows the light one only when the app shows light', async ($, on) => {
  const { pane } = await open($, on, Object.fromEntries([stored('other', { state: 'working' })]))
  const sources = (await pane.findAll({ type: 'Svg' })).map(n => String(props(n).source ?? '')).filter(s => s.includes('fill=') || s.includes('stroke='))
  expect(sources.length).toBeGreaterThan(0)
  for (const s of sources) {
    expect(s).toContain('prefers-color-scheme: light')
    expect(s).toContain('class="d"')
    expect(s).toContain('class="l"')
  }
})

test('a quiet group is drawn as its heading and one line, and its heading opens and closes it', async ($, on) => {
  const { pane, clock } = await open($, on)
  const words = async () => (await texts(pane)).join('\n')
  expect(await words()).toContain('· old?')
  expect(await words()).not.toContain('Current session')
  await pane.press({ key: 'l-limits-fold' })
  await pane.redraw()
  await clock.settle()
  expect(await words()).toContain('Current session')
  expect(await words()).not.toContain('· old?')
  await pane.press({ key: 'l-limits-fold' })
  await pane.redraw()
  await clock.settle()
  expect(await words()).not.toContain('Current session')
})

test('a quiet heading is row-size words in the main colour with an unseen press over its row, never words inside the press', async ($, on) => {
  const { pane } = await open($, on)
  const fold = (await pane.findAll({ type: 'Button' })).find(n => String(props(n).key ?? n.key) === 'l-limits-fold')
  expect(fold).toBeDefined()
  expect(String(props(fold!).label ?? '').trim()).toBe('')
  expect(props(fold!).children).toBeUndefined()
  const head = (await pane.findAll({ type: 'Text' })).find(n => String(n.text ?? props(n).children ?? '') === 'Plan usage limits')
  expect(head).toBeDefined()
  expect(props(head!).size).toBeUndefined()
  expect(props(head!).color).toBe('text')
})

test('an unseen press grows with the pane, fills most of its row and never outgrows it', async ($, on) => {
  const columns = 70
  const { pane } = await open($, on, Object.fromEntries([stored('other', { state: 'waiting' })]), columns)
  const wide = async (key: string) => String(props((await pane.findAll({ type: 'Button' })).find(b => String(props(b).key ?? b.key) === key) as Node).label).length
  const room = columns * COL_PT_WIN
  for (const key of ['l-chat-fold', 's-other-toggle']) {
    expect((await wide(key)) * BLANK_MAX_PT).toBeLessThanOrEqual(room)
    expect((await wide(key)) * BLANK_MAX_PT).toBeGreaterThan(room * 0.9)
  }
  // the narrowest pane's own width is the least, whatever the app says
  expect(coverBlanks(0).length).toBe(coverBlanks(NaN).length)
  expect(coverBlanks(0).length).toBeGreaterThan(50)
})

test('a new need opens a group the person closed while it already needed them; an old one does not', async ($, on) => {
  const { pane, clock, world } = await open($, on, Object.fromEntries([stored('a', { state: 'failed' }), stored('b')]))
  const shown = async () => (await texts(pane)).includes('app-a')
  const later = async () => {
    await clock.advance(LOOK_MS)
    await clock.settle()
    await pane.redraw()
    await clock.settle()
  }
  expect(await shown()).toBe(true)
  await pane.press({ key: 'l-sessions-fold' })
  await later()
  expect(await shown(), 'the same need leaves it closed').toBe(false)
  const [key, value] = stored('b', { state: 'waiting', at: NOW + LOOK_MS, since: NOW + LOOK_MS })
  world.mem.set(key, value)
  await later()
  expect(await shown(), 'a new need opens it').toBe(true)
})
