// Shared pieces of the vaken 4 tests: a fixed clock, fact builders, and a fake engine that counts what the pane reads and writes.
import { mock } from 'claude-code/testing'
import type { On } from 'claude-code'

import type { Zone } from '../hooks/format'
import { buildModel } from '../hooks/model'
import type { AgentIn, Facts, Model, RateLimit, UsageIn } from '../hooks/model'
import { buildSheet } from '../hooks/sheet'
import type { Look, Sheet } from '../hooks/sheet'
import type { Row } from '../hooks/store'

export const NOW = Date.parse('2026-11-30T12:00:00Z')
export const SEC = 1000
export const MIN = 60_000
export const HOUR = 60 * MIN
export const UTC24: Zone = { hour12: false, timeZone: 'UTC' }
export const UTC12: Zone = { hour12: true, timeZone: 'UTC' }
export const CLOSED: Look = { expanded: false, open: new Set<string>() }

export const limits = (over: Partial<Record<string, number>> = {}, resets = '2026-11-30T17:00:00Z'): RateLimit[] =>
  Object.entries({ five_hour: 40, seven_day: 20, ...over }).map(([kind, percentUsed]) => ({ kind, percentUsed: percentUsed as number, resetsAt: resets }))

export const usage = (over: Partial<UsageIn> = {}): UsageIn => ({
  startedAt: NOW - 20 * MIN,
  context: { tokens: 40_000, window: 200_000, percent: 20 },
  rateLimits: limits(),
  ...over,
})

// A chat with no reply yet: the app gives no size
export const UNUSED: UsageIn = usage({ context: { window: 200_000 } })

export const row = (id: string, over: Partial<Row> = {}): Row => ({ id, title: `app-${id}`, state: 'waiting', at: NOW - MIN, since: NOW - 5 * MIN, ...over })

export const facts = (over: Partial<Facts> = {}): Facts => ({
  now: NOW,
  self: 'me',
  zone: UTC24,
  cloud: false,
  usage: usage(),
  usageAt: NOW,
  rows: [row('me', { lastReplyAt: NOW - MIN })],
  agents: [],
  welcome: undefined,
  ...over,
})

export const modelOf = (over: Partial<Facts> = {}): Model => buildModel(facts(over))
export const sheetOf = (over: Partial<Facts> = {}, look: Look = CLOSED): Sheet => buildSheet(modelOf(over), look)
export const agents = (...status: string[]): AgentIn[] => status.map((s, i) => ({ status: s, description: `step ${i + 1}` }))

// Every word the sheet holds, flat, for a search
export const wordsOf = (s: Sheet): string[] => {
  const out: string[] = [s.welcome ?? '']
  for (const l of [...s.chat, ...(s.limits ?? [])]) out.push(l.label, l.value, ...(l.short ?? []), l.detail ?? '', l.what)
  for (const p of s.presses) out.push(p.button, p.name, p.says, p.fill)
  out.push(s.sessions.label, s.sessions.more ?? '', s.sessions.empty ?? '')
  out.push(s.folds.chat.summary, s.folds.limits.summary, s.folds.sessions.summary)
  for (const l of s.sessions.lines) out.push(l.title, l.right, l.note)
  return out.filter(x => x !== '')
}

export type Counts = { get: number; keys: number; set: number; del: number }

export type World = {
  mem: Map<string, unknown>
  counts: Counts
  usage: { value: UsageIn | 'throw' }
  agents: { value: AgentIn[] | 'throw' }
  filled: string[]
  modes: (string | undefined)[]
  id: { value: string }
  drawn: { count: number }
  failSets: { value: boolean }  // the store takes no writes
}

// A fake engine for the pane: a store that counts, usage and agent reads, and the calls the pane makes
export function engine(on: On, seed: Record<string, unknown> = {}, id = 'me'): World {
  const w: World = { mem: new Map(Object.entries(seed)), counts: { get: 0, keys: 0, set: 0, del: 0 }, usage: { value: UNUSED }, agents: { value: [] }, filled: [], modes: [], id: { value: id }, drawn: { count: 0 }, failSets: { value: false } }
  on('session.id', () => ({ value: w.id.value }))
  on('command.register', () => ({ value: { command: 'vaken' } }))
  on('ui.invalidate', () => {
    w.drawn.count += 1
    return { value: undefined }
  })
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_$, e) => ({ text: (e as { answer?: string }).answer ?? '' }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.state', (_$, e) => ({ status: e.status }))
  on('session.end', (_$, e) => ({ sessionId: e.sessionId }) as never)
  on('session.usage', () => {
    if (w.usage.value === 'throw') throw new Error('no usage')
    return { value: w.usage.value } as never
  })
  on('agent.list', () => {
    if (w.agents.value === 'throw') throw new Error('no agents')
    return { value: w.agents.value } as never
  })
  on('prompt.fill', (_$, e) => {
    w.filled.push((e as { text: string }).text)
    w.modes.push((e as { mode?: string }).mode)
    return { isFilled: true } as never
  })
  on('store.get', (_$, e) => {
    w.counts.get += 1
    return { value: w.mem.get(e.key) } as never
  })
  on('store.set', (_$, e) => {
    if (w.failSets.value) return { deny: 'full' } as never
    w.counts.set += 1
    w.mem.set(e.key, JSON.parse(JSON.stringify(e.value)))
    return { value: undefined } as never
  })
  on('store.delete', (_$, e) => {
    w.counts.del += 1
    w.mem.delete(e.key)
    return { value: undefined } as never
  })
  on('store.keys', () => {
    w.counts.keys += 1
    return { value: [...w.mem.keys()] } as never
  })
  // The real engine completes every element table: an element a surface lacks is still a constructor
  on('ui.resolve', async (_$, e, next) => {
    const table = (await next(e)) as unknown as Record<string, (props: Record<string, unknown>) => unknown>
    const filled = { ...table }
    for (const name of ['Svg', 'Input', 'Select', 'Client']) filled[name] ??= () => table.Box?.({})
    return filled as never
  })
  return w
}

export const clockAt = (on: On, now = NOW) => mock.clock(on, { now })

export const paneProps = (bodyColumns = 120) => ({ title: 'Vaken', isFocused: false, bodyColumns, placement: 'inline' as const, scroll: { bodyRows: 60, offset: 0, total: 60 }, view: {} })
