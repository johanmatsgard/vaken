// Every NATIVE_* token the vaken 4 pane holds equals the same token of the legacy cockpit plugin, so the two cannot drift apart while both exist.
//   node --test tests/mod-checks/tokens-equal.test.mjs
// The pane's own tokens.ts holds only the native measurements and colours it uses; the cockpit's tokens.ts is the source.
// Without the cockpit (the public copy) the comparison is skipped and the test output says why.
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const PANE = join(ROOT, 'mods/vaken4/hooks/tokens.ts')
const SOURCE = join(ROOT, 'mods/cockpit/hooks/ui/tokens.ts')

// The NATIVE_ constants of a file, evaluated in order, so one may use another. A line that cannot be evaluated alone is left out.
export function nativeValues(text) {
  const out = new Map()
  for (const line of text.split('\n')) {
    const m = /^export const (NATIVE_[A-Z0-9_]+)\s*=\s*(.+?)(?:\s{2}\/\/.*)?$/.exec(line)
    if (!m) continue
    try {
      const names = [...out.keys()]
      const value = new Function(...names, `return (${m[2]})`)(...names.map(n => out.get(n)))
      out.set(m[1], value)
    } catch {
      // not a plain value: the comparison below names it if the pane needs it
    }
  }
  return out
}

const pane = nativeValues(readFileSync(PANE, 'utf8'))
// Absent in the public copy, so there is nothing to compare against there.
const source = existsSync(SOURCE) ? nativeValues(readFileSync(SOURCE, 'utf8')) : null

test('the pane holds native tokens and nothing it does not use', () => {
  assert.ok(pane.size > 20, 'the pane tokens file holds few NATIVE_ tokens')
  const code = ['view.tsx', 'draw.ts', 'sheet.ts', 'model.ts', 'tokens.ts', 'format.ts', 'look.ts', 'text.ts', 'register.tsx', 'rules.ts', 'store.ts', 'words.ts']
    .map(f => readFileSync(join(ROOT, 'mods/vaken4/hooks', f), 'utf8')).join('\n')
  const unused = [...pane.keys()].filter(k => (code.match(new RegExp(`\\b${k}\\b`, 'g')) ?? []).length < 2)
  assert.deepEqual(unused, [], 'tokens the pane holds and never uses')
})

test('every native token of the pane equals the cockpit value', { skip: source ? false : 'no cockpit tokens in this copy' }, () => {
  const differ = []
  for (const [name, value] of pane) {
    if (!source.has(name)) differ.push(`${name}: not in the cockpit tokens`)
    else if (source.get(name) !== value) differ.push(`${name}: pane ${value}, cockpit ${source.get(name)}`)
  }
  assert.deepEqual(differ, [])
})

test('the comparison sees a changed value and a missing one', () => {
  const a = nativeValues('export const NATIVE_A = 4  // note\nexport const NATIVE_B = NATIVE_A * 2  // note')
  assert.equal(a.get('NATIVE_B'), 8)
  assert.equal(nativeValues("export const NATIVE_C = '#fff'  // c").get('NATIVE_C'), '#fff')
  assert.notEqual(nativeValues('export const NATIVE_A = 5  // note').get('NATIVE_A'), a.get('NATIVE_A'))
})
