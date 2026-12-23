// Loads the pane's own code so that each made-up app process can hold a fresh copy of it, as a new process or a plugin update does.
// The drawing is left out: a drawn pane is the sheet of words itself.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findTypescript } from '../../scripts/find-typescript.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const HOOKS = path.join(ROOT, 'mods', 'vaken4', 'hooks')

// `change` may rewrite a file's text before it is loaded, to put an old bug back
export function loadMod(change = (_name, text) => text) {
  const ts = findTypescript()
  if (ts === undefined) return undefined
  const code = new Map()
  for (const f of fs.readdirSync(HOOKS).filter(x => /\.tsx?$/.test(x) && x !== 'view.tsx')) {
    const name = f.replace(/\.tsx?$/, '')
    const text = change(name, fs.readFileSync(path.join(HOOKS, f), 'utf8').replace(/\r\n/g, '\n'))
    const js = ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, jsxFactory: 'h' }, fileName: f }).outputText
    code.set(name, new Function('exports', 'require', 'h', js))
  }
  const h = (type, props, ...children) => ({ type, props, children })
  const pure = new Map([['view', { drawSheet: (_ui, sheet) => ({ sheet }) }]])
  // A file is known before it has run, since two of them use each other
  const run = (name, exports = {}) => {
    code.get(name)(exports, need, h)
    return exports
  }
  const need = spec => {
    const name = spec.replace('./', '')
    if (!pure.has(name)) {
      pure.set(name, {})
      run(name, pure.get(name))
    }
    return pure.get(name)
  }
  // Only the entry file holds state between calls, so only it is loaded anew
  return { fresh: () => run('register').register }
}

// Making a date formatter is slow and the pane makes many; within one run the same request always gives the same one
export function rememberFormatters() {
  const Real = Intl.DateTimeFormat
  if (Real.remembered) return
  const kept = new Map()
  const Quick = function (locale, opts) {
    const key = JSON.stringify([locale, opts])
    if (!kept.has(key)) kept.set(key, new Real(locale, opts))
    return kept.get(key)
  }
  Quick.remembered = true
  Intl.DateTimeFormat = Quick
}
