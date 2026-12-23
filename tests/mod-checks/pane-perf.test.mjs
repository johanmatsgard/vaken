// One refresh of the vaken 4 pane must stay under a budget set for it, or a redraw could quietly grow costly. Skipped, with the reason printed, for a mod that is not 4.x.
//   node --test tests/mod-checks/pane-perf.test.mjs      (MOD_DIR, MOD_FORCE as in calls.test.mjs)
// The engine's tests cannot be started from here, so this is the gate: for a 4.x mod it fails until tests/<mod>/pane-perf.test.ts exists
// and holds a budget (reads, writes, runs, elements per draw, cold and warm) for the pane.
import { existsSync, readFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'
import { skipReason } from './calls-lib.mjs'

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const MOD = resolve(ROOT, process.env.MOD_DIR ?? 'mods/vaken4')
const why = skipReason(MOD)
const skip = why ? `this mod is not a vaken 4 pane: ${why}` : false

test('the vaken 4 pane has a budget test with a budget for one refresh', { skip }, () => {
  const f = join(ROOT, 'tests', basename(MOD), 'pane-perf.test.ts')
  assert.ok(existsSync(f), `write ${f}: draw the pane cold and warm and count store reads, writes, programs run and elements`)
  const t = readFileSync(f, 'utf8')
  assert.match(t, /BUDGET/, 'the test holds no BUDGET')
  assert.match(t, /warm/, 'the test has no warm draw: the pane redraws only when its words change')
})
