// The call list of a mod, read three ways: from docs/CALLS.md, from the mod's README, and from the mod's code.
// A call is written noun.verb (agent.list, prompt.fill); store, clock and ui are one call each, whatever the verb. A hook is hook:event.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const WHOLE = new Set(['store', 'clock', 'ui'])
const keyOf = (noun, verb) => (WHOLE.has(noun) || !verb ? noun : `${noun}.${verb}`)

// Every `$.noun(.verb)` written in code or in backticks.
export function callsIn(text) {
  const out = new Set()
  for (const m of text.matchAll(/\$\.([a-z]+)(?:\.([a-zA-Z]+))?/g)) out.add(keyOf(m[1], m[2]))
  return out
}
export function hooksIn(text) {
  const out = new Set()
  for (const m of text.matchAll(/\bon\(\s*['"]([a-z]+\.[a-z.]+)['"]/g)) out.add(`hook:${m[1]}`)
  return out
}

// CALLS.md: the backticked calls in the first column of the table, and the "Never" line.
export function readCallsTable(md) {
  const allowed = new Set(), never = new Set()
  for (const line of md.split('\n')) {
    if (line.startsWith('**Never:**')) { for (const c of line.matchAll(/`([^`]+)`/g)) never.add(c[1]); continue }
    if (!line.startsWith('|') || /^\|\s*(Call|-)/.test(line)) continue
    const first = line.split('|')[1] ?? ''
    for (const c of first.matchAll(/`([^`]+)`/g)) {
      if (c[1].startsWith('$.')) for (const k of callsIn(c[1])) allowed.add(k)
    }
    const hook = /`([a-z]+\.[a-z.]+)`\s+hook/.exec(first)
    if (hook) allowed.add(`hook:${hook[1]}`)
    // "and its own `command.run`" is the mod's own command, not the call $.command.run, so it is not read.
  }
  return { allowed, never }
}

export function codeFiles(modDir) {
  const out = []
  const walk = d => {
    for (const n of readdirSync(d)) {
      const p = join(d, n)
      if (statSync(p).isDirectory()) { if (n !== 'node_modules') walk(p) } else if (/\.(ts|tsx)$/.test(n) && !/\.test\./.test(n)) out.push(p)
    }
  }
  if (existsSync(join(modDir, 'hooks'))) walk(join(modDir, 'hooks'))
  return out
}
export function readCode(modDir) {
  const calls = new Set(), where = new Map()
  for (const f of codeFiles(modDir)) {
    const text = readFileSync(f, 'utf8')
    for (const k of [...callsIn(text), ...hooksIn(text)]) { calls.add(k); if (!where.has(k)) where.set(k, f) }
  }
  return { calls, where }
}
export const readReadmeCalls = modDir => {
  const p = join(modDir, 'README.md')
  return existsSync(p) ? callsIn(readFileSync(p, 'utf8')) : new Set()
}
// CALLS.md: the "When" cell of each row, by the first backticked call of its first column.
export function readWhen(md) {
  const out = new Map()
  for (const line of md.split('\n')) {
    if (!line.startsWith('|') || /^\|\s*(Call|-)/.test(line)) continue
    const cells = line.split('|')
    const first = /`([^`]+)`/.exec(cells[1] ?? '')
    if (first) out.set(first[1], (cells[3] ?? '').trim())
  }
  return out
}
export const diff =(a, b) => ({ onlyA: [...a].filter(x => !b.has(x)).sort(), onlyB: [...b].filter(x => !a.has(x)).sort() })

// 6.3: a toast or notification call in the code.
export function notifyCalls(modDir) {
  const hits = []
  for (const f of codeFiles(modDir)) {
    readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (/\$\.ui\.(toast|notify|notice|notification)|\bui\.notify\b|\.toast\(/.test(l)) hits.push(`${f}:${i + 1}`) })
  }
  return hits
}

// Why a mod folder is skipped, or '' when it is read.
export function skipReason(modDir) {
  if (process.env.MOD_FORCE === '1') return ''
  const p = join(modDir, '.claude-plugin', 'plugin.json')
  if (!existsSync(p)) return `no plugin.json in ${modDir}`
  const v = JSON.parse(readFileSync(p, 'utf8')).version ?? ''
  if (/^3\./.test(v)) return `${modDir} is version ${v}: it still has the old calls and README, which this check does not describe (set MOD_FORCE=1 to run anyway)`
  return ''
}

// Comparing names alone is blind to how a call is made: a new argument or a new timing would pass. These read both.
// The verbs of store, clock and ui, by noun, as the code uses them. Every other call carries its verb in its name
// (agent.list, session.usage), so readCode already compares those verbs one by one; only these three need a second look.
export function verbsIn(text) {
  const out = new Map()
  for (const m of text.matchAll(/\$\.(store|clock|ui)\.([a-zA-Z]+)/g)) {
    if (!out.has(m[1])) out.set(m[1], new Set())
    out.get(m[1]).add(m[2])
  }
  return out
}
// The fixed arguments a call is made with: each key given a word in quotes, true or false, as `key: value` by call.
export function argsIn(text) {
  const out = new Map()
  for (const m of text.matchAll(/\$\.([a-z]+)\.([a-zA-Z]+)\(\s*\{([^}]*)\}/g)) {
    const key = keyOf(m[1], m[2])
    for (const a of m[3].matchAll(/([a-zA-Z]+)\s*:\s*('[^']*'|"[^"]*"|true|false)/g)) {
      if (!out.has(key)) out.set(key, new Set())
      out.get(key).add(`${a[1]}: ${a[2].replace(/"/g, "'")}`)
    }
  }
  return out
}
// The times the code waits on, as milliseconds: the *_MS names used (not imported) in a file that makes calls, valued from the mod's rules.
export function timingsIn(modDir) {
  const rules = join(modDir, 'hooks', 'rules.ts')
  if (!existsSync(rules)) return new Map()
  const value = new Map()
  for (const m of readFileSync(rules, 'utf8').matchAll(/export const ([A-Z_]+) = ([0-9_ *A-Z]+?)\s*(?:\/\/|\n)/g)) {
    const expr = m[2].replace(/_(?=\d)/g, '').replace(/[A-Z_]{2,}/g, n => String(value.get(n) ?? NaN))
    if (/^[0-9 *]+$/.test(expr)) value.set(m[1], expr.split('*').reduce((a, b) => a * Number(b), 1))
  }
  const out = new Map()
  for (const f of codeFiles(modDir)) {
    const text = readFileSync(f, 'utf8')
    if (!/\$\.|\b(r|io)\.(usage|agents|get|set|del|keys)\(/.test(text)) continue
    for (const line of text.split('\n')) {
      if (/^\s*import\b/.test(line)) continue
      for (const n of line.matchAll(/\b([A-Z_]+_MS)\b/g)) if (value.has(n[1])) out.set(n[1], value.get(n[1]))
    }
  }
  return out
}
// The calls a time belongs to: those made in the files that use it, so its own row in CALLS.md, not any row, must say it.
// A file that reaches the host through the mod's own wrapper (`r.usage(`, `io.get(`) is read as making those calls.
const WRAPPED = { usage: 'session.usage', agents: 'agent.list', get: 'store', set: 'store', del: 'store', keys: 'store' }
export function timingCalls(modDir) {
  const out = new Map()
  for (const f of codeFiles(modDir)) {
    const text = readFileSync(f, 'utf8')
    const calls = new Set(callsIn(text))
    for (const m of text.matchAll(/\b(?:r|io)\.(usage|agents|get|set|del|keys)\(/g)) calls.add(WRAPPED[m[1]])
    for (const line of text.split('\n')) {
      if (/^\s*import\b/.test(line)) continue
      for (const n of line.matchAll(/\b([A-Z_]+_MS)\b/g)) {
        if (!out.has(n[1])) out.set(n[1], new Set())
        for (const c of calls) out.get(n[1]).add(c)
      }
    }
  }
  return out
}
const WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
// The ways a page may write a time: 30 s, 30 seconds, 30-second; 5 min, five minutes; 2 hours, two hours; a day; ten times a second.
export function timeSaid(ms) {
  const unit = [[3600000, 'h(?:ours?)?', 'hour'], [60000, 'min(?:utes?)?', 'minute'], [1000, 's(?:econds?)?', 'second']].find(([u]) => ms % u === 0)
  if (unit === undefined) {
    const n = 1000 / ms
    return new RegExp(String.raw`\b(?:${n}|${WORDS[n] ?? n}) (?:times )?a second\b|\b${ms} ?ms\b`, 'i')
  }
  const n = ms / unit[0]
  const day = { 86400000: String.raw`|\ba day\b|\b24 h`, 604800000: String.raw`|\ba week\b|\bseven days\b` }[ms] ?? ''
  return new RegExp(String.raw`\b(?:${n}|${WORDS[n] ?? n})(?: |-)(?:${unit[1]}|${unit[2]})\b${day}`, 'i')
}
// CALLS.md: the whole row of each call, by its first backticked call.
export function readRows(md) {
  const out = new Map()
  for (const line of md.split('\n')) {
    if (!line.startsWith('|') || /^\|\s*(Call|-)/.test(line)) continue
    const first = /`([^`]+)`/.exec(line.split('|')[1] ?? '')
    if (first) out.set(first[1], line)
  }
  return out
}
// The README bullet of a call, found by its name in backticks.
export const readmeBullet = (readme, call) => readme.split('\n').find(l => l.startsWith('- ') && l.includes('`' + call.replace(/\(\)$/, '')))
