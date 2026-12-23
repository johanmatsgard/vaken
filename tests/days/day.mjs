// One made-up day: what happens in it and when, all from one number, so a day that fails can be played again and cut to its shortest form.
import { makeCheck } from './check.mjs'
import { DAY, HOUR, MIN, SEC, makeWorld } from './world.mjs'

function dice(seed) {
  let a = seed * 2654435761
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// How often each thing happens, against the others
const OFTEN = { turn: 16, reply: 10, end: 14, ask: 2, helper: 5, helperReply: 6, helperEnd: 4, open: 4, reopen: 5, clear: 2, model: 2, compact: 1, close: 3, crash: 2, update: 2, sleep: 3, clock: 1, fail: 3, login: 2, elsewhere: 3, show: 7, command: 4, wait: 6 }
const TOTAL = Object.values(OFTEN).reduce((a, b) => a + b, 0)

export function findDay(seed) {
  const r = dice(seed)
  const kind = () => {
    let n = r() * TOTAL
    for (const [k, v] of Object.entries(OFTEN)) if ((n -= v) < 0) return k
    return 'wait'
  }
  // Days around the turn of the clock to summer and winter time, and plain ones; started in the evening more often, so midnight comes
  const dates = ['2026-12-08', '2026-10-24', '2027-03-27', '2026-11-01', '2026-12-31']
  const start = Date.parse(`${dates[Math.floor(r() * dates.length)]}T${String(Math.floor(r() * 24)).padStart(2, '0')}:00:00Z`) + Math.round(r() * HOUR)
  const plan = off => ({ kind: 'plan', week: { used: r() * r() * 100, end: Math.ceil((start + (r() * r() * 7 + off) * DAY) / (10 * MIN)) * 10 * MIN }, ...(r() < 0.2 ? { opus: r() * 100 } : {}), ...(r() < 0.3 ? { spend: r() * 50 } : {}) })
  const accounts = [r() < 0.92 ? plan(0) : { kind: 'api' }]
  if (r() < 0.25) accounts.push(plan(0.37))
  // Two accounts whose weeks end at the same time of the week cannot be told apart: the README says so
  const [one, two] = accounts
  if (one.week !== undefined && two?.week !== undefined && Math.abs(one.week.end - two.week.end) % (7 * DAY) < 10 * MIN) two.week.end += 30 * MIN
  if (r() < 0.15) accounts.push({ kind: 'api' })
  const setup = { start, accounts, old: r() < 0.1, frac: r() < 0.4, fast: r() < 0.5, omits: r() < 0.3, gives: r() < 0.1, clockMoves: r() < 0.12, fails: r() < 0.35 }
  const n = 12 + Math.floor(r() * 50)
  const events = [{ kind: 'open', x: r(), y: r(), z: r(), after: 0 }]
  for (let i = 0; i < n; i += 1) {
    const g = r()
    const after = g < 0.35 ? r() * 50 * SEC : g < 0.7 ? r() * 8 * MIN : g < 0.95 ? r() * 35 * MIN : r() * 3 * HOUR
    events.push({ kind: kind(), x: r(), y: r(), z: r(), after: Math.round(after) })
  }
  return { seed, setup, events }
}

// What the pane says is held against the truth before and after each thing that happens, and at looks between
export async function playDay(mod, day, log = false) {
  const world = makeWorld(mod, structuredClone(day.setup))
  const { w } = world
  w.welcomes = new Map()
  const check = makeCheck(w)
  let found
  let looks = 0
  const see = () => {
    found ??= check.all()
    return found === undefined
  }
  const told = []
  for (const e of day.events) {
    await world.pass(e.after, () => ((looks += 1) % 5 === 0 ? see() : true))
    if (!see()) break
    if (log) told.push(`${new Date(w.wall()).toISOString().slice(5, 19)} ${e.kind}`)
    await world.happen(e)
    if (!see()) break
  }
  if (found === undefined) {
    await world.pass(2 * MIN, () => true)
    see()
  }
  return found === undefined ? undefined : { ...found, at: new Date(w.wall()).toISOString().slice(5, 19), told }
}

// Leaves out what happened without a part in the fault, then shortens the waits
export async function shorten(mod, day, found) {
  let best = day
  const fails = async d => (await playDay(mod, d))?.what === found.what
  for (let size = Math.ceil(best.events.length / 2); size >= 1; ) {
    let cut = false
    for (let i = 1; i < best.events.length; i += size) {
      const gone = best.events.slice(i, i + size)
      const rest = [...best.events.slice(0, i), ...best.events.slice(i + size)]
      const waited = gone.reduce((a, e) => a + e.after, 0)
      const kept = rest.map((e, j) => (j === i ? { ...e, after: e.after + waited } : e))
      for (const events of [rest, kept]) {
        if (await fails({ ...best, events })) {
          best = { ...best, events }
          cut = true
          break
        }
      }
    }
    if (!cut) size = size === 1 ? 0 : Math.floor(size / 2)
  }
  for (const key of ['frac', 'fast', 'omits', 'gives', 'clockMoves', 'fails', 'old']) {
    const setup = { ...best.setup, [key]: false }
    if (best.setup[key] && (await fails({ ...best, setup }))) best = { ...best, setup }
  }
  for (let i = 0; i < best.events.length; i += 1) {
    for (const after of [0, SEC, MIN, 10 * MIN, HOUR]) {
      if (after >= best.events[i].after) break
      const events = best.events.map((e, j) => (j === i ? { ...e, after } : e))
      if (await fails({ ...best, events })) {
        best = { ...best, events }
        break
      }
    }
  }
  return best
}

export const tell = (day, found) => [
  Object.entries(day.setup).filter(([k, v]) => v === true || k === 'accounts').map(([k, v]) => (v === true ? k : `accounts ${v.map(a => a.kind).join(' ')}`)).join(', '),
  ...found.told,
  `${found.at} seen`,
].join('\n')
