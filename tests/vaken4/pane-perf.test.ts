// The cost of one draw of the pane, in counts: store reads, store writes, drawn elements, and the time of a warm redraw.
import { expect } from 'claude-code/testing'
import { test } from './slow'

import { ROW_PREFIX } from '../hooks/store'
import { MIN, NOW, clockAt, engine, paneProps, usage } from './kit'
import type { World } from './kit'

const TIMED_DRAWS = 12
const WARM_UP_DRAWS = 4
const MAX_ROUNDS = 8

type Budget = { reads: number; writes: number; elements: number }
const B = (reads: number, writes: number, elements: number): Budget => ({ reads, writes, elements })

// Each is about 15% above what was measured with this test. A warm redraw reads and writes nothing: the pane draws from what it holds.
export const BUDGET: Record<string, { cold: Budget; warm: Budget }> = {
  'one chat, no others': { cold: B(9, 5, 200), warm: B(0, 0, 200) },
  'five sessions': { cold: B(15, 5, 485), warm: B(0, 0, 485) },
  'twenty sessions, one opened': { cold: B(32, 5, 680), warm: B(0, 0, 680) },
}

const YARD_REF_MS = 16
const yardJob = (): number => {
  const t0 = performance.now()
  let n = 0
  for (let k = 0; k < 300_000; k += 1) n += JSON.stringify({ a: k, b: 'x', c: [k, k] }).length
  return n > 0 ? performance.now() - t0 : 0
}
const speedFactor = (): number => Math.max(1, Math.min(yardJob(), yardJob()) / YARD_REF_MS)
const MS_CEILING: Record<string, number> = {
  'one chat, no others': 10,
  'five sessions': 13,
  'twenty sessions, one opened': 20,
}

type Pane = { findAll: (q: unknown) => Promise<unknown[]>; redraw: () => Promise<void>; unmount: () => Promise<void> }
type Surface = { name: string; sessions: number; open?: string }

const SURFACES: Surface[] = [
  { name: 'one chat, no others', sessions: 0 },
  { name: 'five sessions', sessions: 5 },
  // s0 waits on the person, so it sorts to the top and is always shown
  { name: 'twenty sessions, one opened', sessions: 20, open: 's-s0-toggle' },
]

const seedOf = (n: number): Record<string, unknown> =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [`${ROW_PREFIX}s${i}`, { id: `s${i}`, title: `a-folder-name-${i}`, state: i % 3 === 0 ? 'waiting' : 'working', at: NOW - i * MIN, since: NOW - (i + 5) * MIN, done: 2, total: 5 }]))

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number
const reads = (w: World): number => w.counts.get + w.counts.keys
const writes = (w: World): number => w.counts.set + w.counts.del

test('every surface has a budget row and no row is left over', () => {
  expect(Object.keys(BUDGET).sort()).toEqual(SURFACES.map(s => s.name).sort())
  expect(Object.keys(MS_CEILING).sort()).toEqual(SURFACES.map(s => s.name).sort())
})

for (const s of SURFACES) {
  test(`perf ${s.name} stays inside its budget`, async ($, on) => {
    const clock = clockAt(on)
    const world = engine(on, seedOf(s.sessions))
    world.usage.value = usage()
    await $.session.start({ cwd: '/work/my-app', surface: 'desktop', isInteractive: true })
    await clock.settle()
    const startReads = reads(world)
    const startWrites = writes(world)
    const pane = (await $.ui.mount({ plugin: 'vaken', surface: 'desktop', component: 'Pane', requestId: 'vaken', props: paneProps(120) })) as unknown as Pane
    await clock.settle()
    if (s.open !== undefined) {
      const press = (pane as unknown as { press: (q: unknown) => Promise<void> }).press
      await press({ key: s.open })
      await pane.redraw()
    }
    const cold = { reads: reads(world), writes: writes(world), elements: (await pane.findAll({})).length }
    await pane.redraw()
    await clock.settle()
    const warm = { reads: reads(world) - cold.reads, writes: writes(world) - cold.writes, elements: (await pane.findAll({})).length }
    let best = Infinity
    const ceiling = (MS_CEILING[s.name] ?? 0) * speedFactor()
    for (let n = 0; n < WARM_UP_DRAWS; n += 1) await pane.redraw()
    for (let round = 0; round < MAX_ROUNDS && best > ceiling; round += 1) {
      const times: number[] = []
      for (let n = 0; n < TIMED_DRAWS; n += 1) {
        const t0 = performance.now()
        await pane.redraw()
        times.push(performance.now() - t0)
      }
      best = Math.min(best, median(times))
    }
    await pane.unmount()
    console.log(`perf: | ${s.name} | start reads ${startReads} writes ${startWrites} | cold reads ${cold.reads} writes ${cold.writes} elements ${cold.elements} | warm reads ${warm.reads} writes ${warm.writes} elements ${warm.elements} | ${Math.round(best * 10) / 10} ms`)
    const b = BUDGET[s.name]
    expect(b, `${s.name}: no budget row yet`).toBeDefined()
    if (b === undefined) return
    expect(cold.reads, `${s.name} cold store reads`).toBeLessThanOrEqual(b.cold.reads)
    expect(cold.writes, `${s.name} cold store writes`).toBeLessThanOrEqual(b.cold.writes)
    expect(cold.elements, `${s.name} cold drawn elements`).toBeLessThanOrEqual(b.cold.elements)
    expect(warm.reads, `${s.name} warm store reads`).toBeLessThanOrEqual(b.warm.reads)
    expect(warm.writes, `${s.name} warm store writes`).toBeLessThanOrEqual(b.warm.writes)
    expect(warm.elements, `${s.name} warm drawn elements`).toBeLessThanOrEqual(b.warm.elements)
    if (speedFactor() < 8) expect(best, `${s.name}: one warm draw took ${Math.round(best * 10) / 10} ms, ceiling ${Math.round(ceiling)} ms`).toBeLessThanOrEqual(ceiling)
  })
}
