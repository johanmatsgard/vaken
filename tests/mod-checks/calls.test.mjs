// The call list of a mod folder must agree between docs/CALLS.md, the README and the code. Plain node tests (the engine's tests cannot read the disk).
//   node --test tests/mod-checks/calls.test.mjs            reads mods/vaken4
//   MOD_DIR=path/to/mod node --test tests/mod-checks/*.test.mjs   reads that mod (an absolute path, or one from the repo root)
//   MOD_FORCE=1 ...                                         runs even on 3.x, to see the differences
// 1. docs/CALLS.md, the README's call list and the code use the same calls and hooks.
// 2. They name the same verbs of store, clock and ui, the same fixed arguments, and every time the code waits on.
// 3. The code has no toast or notify call.
// A mod still on the old 3.x calls is skipped with the reason printed. The helpers are checked with small fixtures that always run.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'
import { argsIn, codeFiles, diff, notifyCalls, readCallsTable, readCode, readmeBullet, readReadmeCalls, readRows, readWhen, skipReason, timeSaid, timingCalls, timingsIn, verbsIn } from './calls-lib.mjs'

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const MOD = resolve(ROOT, process.env.MOD_DIR ?? 'mods/vaken4')
const TABLE = readCallsTable(readFileSync(join(ROOT, 'docs/CALLS.md'), 'utf8'))
const skip = skipReason(MOD) || false
const show = d => `only in CALLS.md: ${d.onlyA.join(', ') || 'none'}; only in the other: ${d.onlyB.join(', ') || 'none'}`
const noHooks = set => new Set([...set].filter(x => !x.startsWith('hook:')))
const NL = '\n'

test('CALLS.md lists the calls it should and never the forbidden ones', () => {
  for (const k of ['session.usage', 'session.id', 'store', 'clock', 'ui', 'agent.list', 'prompt.fill', 'command.register', 'hook:turn.start', 'hook:turn.complete']) assert.ok(TABLE.allowed.has(k), `CALLS.md lacks ${k}`)
  for (const k of ['command.run', 'prompt.submit', 'mcp.call', 'fs.write', 'process.run', 'tool.check', 'env.get']) assert.ok(!TABLE.allowed.has(k), `CALLS.md allows ${k}`)
  assert.ok(TABLE.never.size > 0, 'the Never line is not read')
})

test('the README call list equals CALLS.md', { skip }, () => {
  const d = diff(noHooks(TABLE.allowed), readReadmeCalls(MOD))
  assert.deepEqual(d, { onlyA: [], onlyB: [] }, `the README of ${MOD}: ${show(d)}`)
})

test('the code makes exactly the calls and hooks in CALLS.md', { skip }, () => {
  const code = readCode(MOD)
  const d = diff(TABLE.allowed, code.calls)
  assert.deepEqual(d, { onlyA: [], onlyB: [] }, `the code of ${MOD}: ${show(d)}${d.onlyB.map(k => `${NL}  ${k} in ${code.where.get(k)}`).join('')}`)
})

test('every CALLS.md row says when, and a call looked at every 30 s says so in the README', { skip }, () => {
  const when = readWhen(readFileSync(join(ROOT, 'docs/CALLS.md'), 'utf8'))
  const readme = readFileSync(join(MOD, 'README.md'), 'utf8').split(NL)
  for (const [call, w] of when) {
    assert.ok(w.length > 0, `CALLS.md gives no "when" for ${call}`)
    if (!/30 s/.test(w)) continue
    const bullet = readme.find(l => l.includes(call.replace(/\(\)$/, '')))
    assert.ok(bullet !== undefined && /30/.test(bullet), `the README does not say ${call} runs every 30 seconds`)
  }
})

const codeText = dir => codeFiles(dir).map(f => readFileSync(f, 'utf8')).join(NL)
const CALLS_MD = readFileSync(join(ROOT, 'docs/CALLS.md'), 'utf8')
const word = v => new RegExp(String.raw`\b${v}\b`)
// What the README and CALLS.md fail to say about how the code calls: verbs, fixed arguments and times. Empty when they say it all.
function unsaid(dir, callsMd) {
  const code = codeText(dir), readme = readFileSync(join(dir, 'README.md'), 'utf8'), rows = readRows(callsMd), out = []
  const rowOf = call => [...rows].find(([k]) => k.replace(/\(\)$/, '') === `$.${call}` || k.startsWith(`$.${call}(`))?.[1]
  for (const [noun, verbs] of verbsIn(code)) {
    const row = rowOf(noun) ?? '', bullet = readmeBullet(readme, `$.${noun}`) ?? ''
    for (const v of verbs) {
      if (!word(v).test(row.split('|')[1] ?? '')) out.push(`CALLS.md: $.${noun} does not name ${v}`)
      if (!word(v).test(bullet)) out.push(`README: $.${noun} does not name ${v}`)
    }
  }
  for (const [call, args] of argsIn(code)) {
    const row = rowOf(call) ?? '', bullet = readmeBullet(readme, `$.${call}`) ?? ''
    for (const a of args) {
      if (!row.includes(a)) out.push(`CALLS.md: $.${call} does not say it is called with ${a}`)
      if (!bullet.includes(a)) out.push(`README: $.${call} does not say it is called with ${a}`)
    }
  }
  // A time is said in the row of a call made in the file that waits on it, not just anywhere in the table
  const owners = timingCalls(dir)
  for (const [name, ms] of timingsIn(dir)) {
    const calls = [...(owners.get(name) ?? [])].sort()
    if (!calls.some(c => timeSaid(ms).test(rowOf(c) ?? ''))) out.push(`CALLS.md: no row of ${calls.join(', ') || 'its calls'} says the time of ${name} (${ms} ms)`)
    if (!timeSaid(ms).test(readme)) out.push(`README: does not say the time of ${name} (${ms} ms)`)
  }
  return out
}

test('the README and CALLS.md name every verb, fixed argument and time the code calls with', { skip }, () => {
  assert.deepEqual(unsaid(MOD, CALLS_MD), [])
})

test('the code has no toast or notify call', { skip }, () => {
  assert.deepEqual(notifyCalls(MOD), [], 'a notification call in the code')
})

// The helpers, on fixtures: a good mod passes and each fault is seen.
const fixture = (code, readme) => {
  const d = mkdtempSync(join(tmpdir(), 'modcalls-'))
  mkdirSync(join(d, 'hooks'), { recursive: true })
  writeFileSync(join(d, 'hooks', 'a.ts'), code)
  writeFileSync(join(d, 'README.md'), readme)
  return d
}
const GOOD = "$.session.usage(); $.store.get('k'); $.clock.now(); $.ui.pane(x); $.agent.list(); $.session.id(); $.prompt.fill('a'); $.command.register(c); on('turn.start', f); on('turn.complete', f); on('session.start', f); on('session.state', f); on('session.end', f); on('command.run', f); on('ui.render', f)"
const GOOD_README = '`$.session.usage()` `$.session.id()` `$.store` `$.clock` `$.ui` `$.agent.list()` `$.prompt.fill()` `$.command.register`'
test('helpers: a mod that matches CALLS.md is clean', () => {
  const d = fixture(GOOD, GOOD_README)
  try {
    assert.deepEqual(diff(TABLE.allowed, readCode(d).calls), { onlyA: [], onlyB: [] })
    assert.deepEqual(diff(noHooks(TABLE.allowed), readReadmeCalls(d)), { onlyA: [], onlyB: [] })
    assert.deepEqual(notifyCalls(d), [])
  } finally { rmSync(d, { recursive: true }) }
})
test('helpers: an extra call, a missing call and a toast are seen', () => {
  const extra = fixture(GOOD + '; $.fs.write(p)', GOOD_README + ' `$.mcp.call`')
  const toast = fixture(GOOD + "; $.ui.toast('hi')", GOOD_README)
  try {
    assert.deepEqual(diff(TABLE.allowed, readCode(extra).calls).onlyB, ['fs.write'])
    assert.deepEqual(diff(noHooks(TABLE.allowed), readReadmeCalls(extra)).onlyB, ['mcp.call'])
    assert.equal(notifyCalls(toast).length, 1)
    writeFileSync(join(extra, 'hooks', 'a.ts'), GOOD.replace('$.agent.list(); ', ''))
    assert.deepEqual(diff(TABLE.allowed, readCode(extra).calls).onlyA, ['agent.list'])
  } finally { rmSync(extra, { recursive: true }); rmSync(toast, { recursive: true }) }
})
test('helpers: a new argument, verb or time is seen', () => {
  const d = fixture("$.session.usage({ breakdown: 'summary' }); $.clock.every(LOOK_MS, f); $.store.get('k')",
    ['- `$.session.usage()`: every 30 seconds', '- `$.clock`: every', '- `$.store`: get'].join(NL))
  writeFileSync(join(d, 'hooks', 'rules.ts'), ['export const SECOND_MS = 1000  // x', 'export const LOOK_MS = 30 * SECOND_MS  // y', ''].join(NL))
  const md = ['| Call | What | When |', '|---|---|---|', "| `$.session.usage()` | a | every 30 s, with `{ breakdown: 'summary' }` |", '| `$.clock` every | b | c |', '| `$.store` get | d | e |', ''].join(NL)
  try {
    assert.deepEqual(argsIn("$.session.usage({ breakdown: 'summary' })"), new Map([['session.usage', new Set(["breakdown: 'summary'"])]]))
    assert.deepEqual([...timingsIn(d)], [['LOOK_MS', 30000]])
    assert.ok(timeSaid(30000).test('the 30-second look') && timeSaid(7200000).test('after two hours') && timeSaid(100).test('ten times a second') && timeSaid(86400000).test('older than a day'))
    assert.ok(!timeSaid(300000).test('every 30 seconds'))
    assert.deepEqual(unsaid(d, md), ["README: $.session.usage does not say it is called with breakdown: 'summary'"])
    writeFileSync(join(d, 'hooks', 'a.ts'), "$.session.usage({ breakdown: 'summary' }); $.clock.after(LOOK_MS, f); $.store.get('k'); $.store.keys()")
    writeFileSync(join(d, 'README.md'), ["- `$.session.usage()`: every 30 seconds, with `{ breakdown: 'summary' }`", '- `$.clock`: after', '- `$.store`: get'].join(NL))
    assert.deepEqual(unsaid(d, md), ['CALLS.md: $.clock does not name after', 'CALLS.md: $.store does not name keys', 'README: $.store does not name keys'])
  } finally { rmSync(d, { recursive: true }) }
})
test('helpers: a time said only in another call\'s row is seen', () => {
  const d = fixture("$.session.usage(); $.clock.every(f)", '- `$.session.usage()`: x\n- `$.clock`: every\n- `$.store`: get, every 5 minutes')
  writeFileSync(join(d, 'hooks', 'rules.ts'), ['export const MINUTE_MS = 60000  // x', 'export const WAIT_MS = 5 * MINUTE_MS  // y', ''].join(NL))
  writeFileSync(join(d, 'hooks', 'b.ts'), "$.store.get('k'); if (t > WAIT_MS) f()")
  const table = (s, c) => ['| Call | What | When |', '|---|---|---|', `| \`$.session.usage()\` | a | ${c} |`, '| `$.clock` every | b | c |', `| \`$.store\` get | d | ${s} |`, ''].join(NL)
  try {
    assert.deepEqual([...timingCalls(d).get('WAIT_MS')], ['store'])
    assert.deepEqual(unsaid(d, table('e', 'every 5 min')), ['CALLS.md: no row of store says the time of WAIT_MS (300000 ms)'])
    assert.deepEqual(unsaid(d, table('every 5 min', 'e')), [])
  } finally { rmSync(d, { recursive: true }) }
})

// The directory refuses a .tsx file that gives something of its own the name its JSX may compile to (h, Fragment), or uses one as a value.
// Seen in its scan of 4.2.1: a parameter named h in register.tsx.
test('no .tsx file of the mod names anything h or Fragment', { skip }, () => {
  const found = []
  for (const f of codeFiles(MOD).filter(x => x.endsWith('.tsx'))) {
    readFileSync(f, 'utf8').split(NL).forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, '').replace(/'[^']*'|"[^"]*"|`[^`]*`/g, '')
      if (/(?<![\w$.])(?:h|Fragment)(?![\w$])/.test(code) || /(?<![\w$])(?:jsx_|jsxs_|jsxDEV_|Fragment_)\w*/.test(code)) found.push(`${f}:${i + 1}`)
    })
  }
  assert.deepEqual(found, [], 'a name the JSX may compile to')
})
