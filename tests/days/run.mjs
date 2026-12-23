// Plays made-up days against the pane's real code and stops at the first day on which the pane says something that is not so.
// Usage: node tests/days/run.mjs [--days N] [--from SEED] [--jobs N] [--one SEED] [--all]
//   --one plays one day again and prints its shortest form; --all goes on after a failure and counts the kinds
import { fork } from 'node:child_process'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { findDay, playDay, shorten, tell } from './day.mjs'
import { changeOf } from './bugs.mjs'
import { loadMod, rememberFormatters } from './load.mjs'

const ZONES = ['Europe/Stockholm', 'America/New_York', 'UTC', 'Asia/Kolkata', 'Pacific/Auckland']
const BLOCK = 50 // days of one time zone, played by one process at a time
const arg = (name, or) => {
  const i = process.argv.indexOf(name)
  return i < 0 ? or : (process.argv[i + 1] ?? or)
}

// The pane's code as it is, or with an old bug put back (bugs.mjs)
const load = () => loadMod(process.env.DAYS_BUG === undefined ? undefined : changeOf(process.env.DAYS_BUG))
const zoneOf = seed => ZONES[Math.floor(seed / BLOCK) % ZONES.length]
// A time zone is a whole process's, so each is played in processes of its own
if (process.env.DAYS_PLAYER === '1') {
  rememberFormatters()
  const mod = load()
  process.on('message', async ({ from, to }) => {
    const bad = []
    for (let seed = from; seed < to; seed += 1) {
      const day = findDay(seed)
      const found = await playDay(mod, day)
      if (found !== undefined) bad.push({ seed, ...found })
    }
    process.send({ bad, n: to - from })
  })
} else if (process.argv.includes('--one')) {
  const seed = Number(arg('--one'))
  if (process.env.TZ !== zoneOf(seed)) {
    fork(fileURLToPath(import.meta.url), ['--one', String(seed)], { env: { ...process.env, TZ: zoneOf(seed) } }).on('exit', c => process.exit(c))
    await new Promise(() => undefined)
  }
  rememberFormatters()
  const mod = load()
  const day = findDay(seed)
  const found = await playDay(mod, day)
  if (found === undefined) console.log(`day ${seed} is right`)
  else {
    const short = await shorten(mod, day, found)
    const again = await playDay(mod, short, true)
    console.log(`day ${seed}, ${process.env.TZ}: ${again.what}: chat ${again.chat}: ${again.say}\n${tell(short, again)}`)
  }
} else {
  if (load() === undefined) {
    console.log('days: skipped: no typescript found')
    process.exit(0)
  }
  const days = Number(arg('--days', 500))
  const start = Number(arg('--from', 1))
  const jobs = Math.max(1, Number(arg('--jobs', Math.max(1, Math.floor(os.availableParallelism() / 2)))))
  const goOn = process.argv.includes('--all')
  const began = Date.now()
  let next = start
  let done = 0
  const bad = []
  const blocks = ZONES.map(() => [])
  for (; next < start + days; ) {
    const end = Math.min(start + days, (Math.floor(next / BLOCK) + 1) * BLOCK)
    blocks[Math.floor(next / BLOCK) % ZONES.length].push({ from: next, to: end })
    next = end
  }
  await new Promise(finish => {
    let live = 0
    const each = Math.max(1, Math.round(jobs / ZONES.length))
    for (const [z, zone] of ZONES.entries()) {
      for (let j = 0; j < each && blocks[z].length > 0; j += 1) {
        const k = fork(fileURLToPath(import.meta.url), [], { env: { ...process.env, TZ: zone, DAYS_PLAYER: '1' } })
        live += 1
        const give = () => {
          const b = bad.length > 0 && !goOn ? undefined : blocks[z].shift()
          if (b !== undefined) return k.send(b)
          live -= 1
          k.kill()
          if (live === 0) finish()
        }
        k.on('error', e => { throw e })
        k.on('message', m => {
          done += m.n
          bad.push(...m.bad)
          if (Math.floor(done / 5000) !== Math.floor((done - m.n) / 5000)) console.log(`days: ${done} played, ${bad.length} wrong, ${Math.round((Date.now() - began) / 1000)} s`)
          give()
        })
        give()
      }
    }
  })
  bad.sort((a, b) => a.seed - b.seed)
  const kinds = new Map()
  for (const b of bad) kinds.set(b.what, [...(kinds.get(b.what) ?? []), b])
  for (const [what, list] of kinds) console.log(`${what}: ${list.length} days, first ${list.slice(0, 5).map(b => b.seed).join(' ')}: ${list[0].say}`)
  console.log(`days: ${done} played in ${Math.round((Date.now() - began) / 1000)} s, ${bad.length} wrong${bad.length > 0 ? ` (see one: node tests/days/run.mjs --one ${bad[0].seed})` : ''}`)
  process.exit(bad.length > 0 ? 1 : 0)
}
