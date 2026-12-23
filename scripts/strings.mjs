// The one text table's tools: write the page of every text, and check the table. Node 18 or newer, no packages: it runs on the Mac and in Git Bash on
// Windows (Node comes with the Claude Code install there; CI sets it up). The shell wrappers are scripts/strings-md.sh and scripts/check-strings.sh.
//
//   node scripts/strings.mjs md [FILE]                 the page of every text, as Markdown (generated on demand; the wrapper is scripts/strings-md.sh); check fails when it is stale
//   node scripts/strings.mjs check [--mod vaken4|cockpit] [--verbose] [--strict] [--root DIR]   (the default is vaken4: its words are in hooks/words.ts, no table)
//   node scripts/strings.mjs check --selftest
//
// The text table below belongs to the legacy cockpit plugin (TABLE_MOD); the side pane (vaken4) keeps its words in one file and has no table.
// vaken speaks English only. The table format: hooks/i18n/rows/<area>.ts, one row per line, sorted by name, each line `  "area.name": {"en":"...","note":"..."},`
// (a JSON object, so these tools read it without running TypeScript). A plural row has {"one":"...","other":"..."} in place of a text.
import { readFileSync, writeFileSync, readdirSync, statSync, mkdtempSync, mkdirSync, rmSync, existsSync } from 'node:fs'
import { join, relative, dirname, resolve, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))

// ---- reading the table
const ROW_LINE = /^ {2}("(?:[^"\\]|\\.)*"): (\{.*\}),$/
const NAME = /^[a-z0-9]+\.[a-z0-9_]+$/

// Every dialog of the plugin that asks yes or no, as [yes row, no row]: the check fails when the two say the same.
// A new two-button question adds its pair here.
const DIALOGS = [
  ['needs.offer_compact_yes', 'talk.not_now'],
]

// The plugin whose text table these tools read. It is the legacy plugin, which the public copy does not hold, so a caller names it with --mod cockpit.
const TABLE_MOD = 'cockpit'
function paths(root) {
  const mod = join(root, 'mods', TABLE_MOD)
  return { mod, hooks: join(mod, 'hooks'), rows: join(mod, 'hooks', 'i18n', 'rows'), table: join(mod, 'hooks', 'i18n', 'table.ts') }
}

// The areas in the order of table.ts, then any rows file table.ts does not list (the check reports it).
function readAreas(p) {
  const order = [...readFileSync(p.table, 'utf8').matchAll(/^ {2}\['([a-z0-9]+)', \w+\],$/gm)].map(m => m[1])
  const files = readdirSync(p.rows).filter(f => f.endsWith('.ts')).map(f => f.slice(0, -3))
  return { order, files, all: [...order.filter(a => files.includes(a)), ...files.filter(f => !order.includes(f)).sort()] }
}

// One rows file: its header lines, its rows in file order, and the lines that are neither (problems).
function readArea(p, area) {
  const file = join(p.rows, `${area}.ts`)
  const lines = readFileSync(file, 'utf8').replace(/\r/g, '').split('\n')
  const open = lines.findIndex(l => /^export const ROWS: Rows = \{$/.test(l))
  const close = lines.findIndex((l, i) => i > open && l === '}')
  const where = (lines.find(l => l.startsWith('// where: ')) ?? '').slice('// where: '.length).trim()
  const rows = []
  const bad = []
  if (open < 0 || close < 0) bad.push(`${area}.ts: no "export const ROWS: Rows = {" ... "}" block`)
  else
    for (let i = open + 1; i < close; i += 1) {
      const m = ROW_LINE.exec(lines[i])
      if (m === null) {
        bad.push(`${area}.ts:${i + 1}: not one row on one line: ${lines[i].slice(0, 80)}`)
        continue
      }
      try {
        rows.push({ name: JSON.parse(m[1]), row: JSON.parse(m[2]), line: i + 1 })
      } catch (e) {
        bad.push(`${area}.ts:${i + 1}: not JSON: ${String(e.message)}`)
      }
    }
  return { area, file, lines, open, close, where, rows, bad }
}

function readTable(p) {
  const areas = readAreas(p)
  return { areas, data: areas.all.map(a => readArea(p, a)) }
}

const formsOf = x => (x === undefined || x === null ? [] : typeof x === 'string' ? [['', x]] : Object.entries(x).map(([k, v]) => [`#${k}`, v]))

// ---- the Markdown page of every text, generated on demand from the table; check compares it with the file
const TEXTS_PAGE = 'docs/TEXTS.md'
// Where each area shows, in a few words (an area not listed here shows the code file it comes from).
const AREA_ABOUT = {
  band: 'The band above the prompt, and the lines it posts.', toast: 'Toasts and short notices.', needs: 'Needs you: what waits for an answer, and the inbox.',
  explain: 'What is this? and the plain-words explanations.', guard: 'The guard: what it stops and why.', winwords: 'The guard on Windows (PowerShell).',
  pane: 'The pane: the live lines of the cards.', glance: 'Glance rows: one headline per card.', cards: 'Cards: rules and titles.', cardsettings: 'The flip side of a card (its own settings).',
  settings: 'Settings: sections, rows and layout names.', guide: 'The card guide.', common: 'Words shared by many places: buttons, levels, states, menus, help.',
  sys: 'Words of the system (Mac or PC).', compact: 'Shortening the chat: the card, advice and commands.', context: 'The Context health card.', skills: 'The Skills card.',
  find: 'Finding a skill.', talk: 'The Talk to other sessions card.', calm: 'Calm: the weekly note.', phone: 'The phone hello.', phonecmds: 'Words the phone hello shares with the pane.',
  awake: 'Keeping the computer awake.', prs: 'The pull requests card.', ship: 'The Ship card.', shipstep: 'Ship steps (merge and check).', back: 'Where was I.',
  safety: 'The Safety card.', setup: 'The Agent setup card.', do: 'Do: run commands from the last answer.',
  fit: 'Model fit (the card and its advice).', fitsettings: 'Model fit settings.', selfcost: 'What vaken itself costs.',
  fmt: 'Numbers and times: a time gone, a length of time, an estimated price, day and month names.',
}
const mdCell = v => String(v ?? '').replace(/\\/g, '\\\\').replace(/[|*_`[\]<>&]/g, c => (c === '|' ? '\\|' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '&' ? '&amp;' : `\\${c}`)).replace(/\r?\n/g, '<br>')
const mdText = x => (x === undefined || x === null ? '' : typeof x === 'string' ? mdCell(x) : Object.entries(x).map(([k, v]) => `${k}: ${mdCell(v)}`).join('<br>'))

function mdPage(root) {
  const { data } = readTable(paths(root))
  const total = data.reduce((n, a) => n + a.rows.length, 0)
  const out = [
    '# Every text of vaken',
    '',
    `<!-- GENERATED from hooks/i18n/rows/*.ts by scripts/strings-md.sh. Do not edit by hand. -->`,
    '',
    `**Generated, never edit by hand.** This page is the one text table (\`mods/${TABLE_MOD}/hooks/i18n/rows\`) written out to read: ${total} texts in ${data.length} areas. vaken speaks English only. To change a text, edit the table, then regenerate this page with \`sh scripts/strings-md.sh\`. \`sh scripts/check-strings.sh\` fails when this page is out of date.`,
    '',
    'A text with a count has two lines, `one` and `other`. `{n}` and the like are filled in when the text is shown.',
    '',
    '## Areas',
    '',
    ...data.map(a => `- [${a.area}](#${a.area}) (${a.rows.length}): ${AREA_ABOUT[a.area] ?? `Shown from ${a.where || 'the code'}.`}`),
  ]
  for (const a of data) {
    out.push('', `## ${a.area}`, '', `${AREA_ABOUT[a.area] ?? 'Shown from the code.'} (Code: ${a.where === '' ? 'n/a' : a.where.split(' ').map(f => `\`${f}\``).join(', ')}.)`, '')
    out.push('| name | en | note |', '| --- | --- | --- |')
    for (const { name, row } of a.rows) out.push(`| \`${name}\` | ${mdText(row.en)} | ${mdCell(row.note ?? '')} |`)
  }
  return `${out.join('\n')}\n`
}

// ---- the check
const NAME_USE = /\b(?:t|tEn|tLine)\(\s*'([a-z0-9]+\.[a-z0-9_]+)'/g

function codeFiles(dir) {
  const out = []
  const walk = d => {
    for (const n of readdirSync(d)) {
      const f = join(d, n)
      if (statSync(f).isDirectory()) {
        if (relative(dir, f).split(sep).join('/') !== 'i18n/rows') walk(f)
      } else if (/\.tsx?$/.test(n)) out.push(f)
    }
  }
  walk(dir)
  return out
}

// The string literals of a source file, with their line, outside comments. Template literals with ${} are left out (they are built, not fixed). A light scanner:
// it knows comments, the three quotes and regex literals well enough for this code base.
function literals(src) {
  const out = []
  let i = 0
  let line = 1
  let prev = ''
  const n = src.length
  while (i < n) {
    const c = src[i]
    if (c === '\n') { line += 1; i += 1; continue }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i += 1; continue }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); const end = e < 0 ? n : e + 2; line += (src.slice(i, end).match(/\n/g) ?? []).length; i = end; continue }
    if (c === "'" || c === '"' || c === '`') {
      const start = line
      let j = i + 1
      let s = ''
      let built = false
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') { s += src[j + 1] === 'n' ? '\n' : src[j + 1]; j += 2; continue }
        if (c === '`' && src[j] === '$' && src[j + 1] === '{') {
          built = true
          let depth = 1
          j += 2
          const from = j
          const at = line
          while (j < n && depth > 0) { if (src[j] === '{') depth += 1; else if (src[j] === '}') depth -= 1; if (src[j] === '\n') line += 1; j += 1 }
          // The literals inside the ${...} (a tr('...') in a built line) count as uses of their rows; they are not checked as visible text
          for (const x of literals(src.slice(from, j - 1))) out.push({ s: x.s, line: at + x.line - 1, nested: true })
          continue
        }
        if (src[j] === '\n') { if (c !== '`') break; line += 1 }
        s += src[j]
        j += 1
      }
      if (!built) out.push({ s, line: start })
      i = j + 1
      prev = 'x'
      continue
    }
    if (c === '/' && /[(,=:[!&|?{};+\-*%<>~^]|^$|return$/.test(prev)) {
      // a regex literal
      let j = i + 1
      let cls = false
      while (j < n && src[j] !== '\n') {
        if (src[j] === '\\') { j += 2; continue }
        if (src[j] === '[') cls = true
        else if (src[j] === ']') cls = false
        else if (src[j] === '/' && !cls) break
        j += 1
      }
      i = j + 1
      prev = 'x'
      continue
    }
    if (!/\s/.test(c)) {
      if (/[A-Za-z_$]/.test(c)) {
        let j = i
        while (j < n && /[A-Za-z0-9_$]/.test(src[j])) j += 1
        prev = src.slice(i, j) === 'return' ? 'return' : 'x'
        i = j
        continue
      }
      prev = c
    }
    i += 1
  }
  return out
}

// The source with its comments blanked (strings kept, line count kept), so a name in a comment is not counted as used.
function codeOnly(src) {
  let out = ''
  let i = 0
  const n = src.length
  while (i < n) {
    const c = src[i]
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i += 1; continue }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); const end = e < 0 ? n : e + 2; out += src.slice(i, end).replace(/[^\n]/g, ' '); i = end; continue }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1
      while (j < n && src[j] !== c && !(c !== '`' && src[j] === '\n')) j += src[j] === '\\' ? 2 : 1
      out += src.slice(i, j + 1)
      i = j + 1
      continue
    }
    out += c
    i += 1
  }
  return out
}

// A literal that reads like words a person sees: two or more words with letters, or one capitalised word of 3+ letters followed by nothing code-like.
function looksVisible(s) {
  if (s.length < 3 || s.length > 2000) return false
  if (!/[A-Za-z]{2}/.test(s)) return false
  if (/^[a-z0-9_.:\-/]+$/.test(s)) return false // ids, keys, paths, commands
  if (/^[A-Z0-9_]+$/.test(s)) return false // CONSTANT_NAMES
  if (/^(https?:|file:|data:|\.{0,2}\/|~\/|[A-Za-z]:\\)/.test(s)) return false
  if (/[{};]\s*$|^\s*[<{[(]|=>|\$\(|\|\||&&|^#!|\\[nrt]/.test(s) && !/^[A-Z][a-z]/.test(s)) return false
  if (/^-{1,2}[a-z]/.test(s)) return false // flags
  if (/^[a-z]+(\.[a-z0-9_]+)+$/i.test(s)) return false // dotted names
  const words = s.trim().split(/\s+/)
  if (words.length >= 2) return /[A-Za-z]{2}/.test(words[0] + words[1]) && !/^[a-z]+\(/.test(s)
  return /^[A-Z][a-z]{2,}[.!?…]?$/.test(s) // one capitalised word: a title or a button
}

// English on purpose, marked per text: a `// en-only: <reason>` comment at the end of a line covers the texts that start on that line; alone on a line it covers the
// next line. A marker covers every text that starts on its line (two strings on one line are both covered); a template literal that runs over several lines is covered only
// by a marker on its first line, and a text that starts on a later line needs its own. (The slash menu's descriptions and hints, the plain answers of slash commands and notes to Claude stay English; the reason says which.)
function enOnlyLines(src) {
  const out = new Set()
  src.split('\n').forEach((l, i) => {
    const m = /\/\/ en-only\b/.exec(l)
    if (m === null) return
    out.add(l.slice(0, m.index).trim() === '' ? i + 2 : i + 1)
  })
  return out
}

// The area of the text table (band and toasts, Settings and Help, pane cards, other) a file belongs to, by its path: the first rule that matches.
const BUCKETS = [
  ['2b band, toasts, Needs you, ledger', /features\/home\/(band|needs|rowact|actions|acts)|core\/(guard[a-z]*|band|toast|ledger|explain|titles|happened|inbox|attention|notify|needs)|features\/(happened|inbox|attention|explain)/],
  ['2c Settings, Help, guide, Arrange, phone', /arrange|views\/|settings|settingrow|help|guide|cardguide|phone|popout|registry|options|presets|menu/],
  ['2a pane cards', /features\/home\/|core\/(?!sys)[a-z]*(card|words)|core\/(headline|appcontext|cachefacts|computer|proof|ship|safety|context|preview|setup|back|prcard|skills|talk|calm|runcost|modelfit|selfcost|agentboard|crew|awake|compact|limits|cost|focus|layouts|look)/],
]
const bucketOf = rel => (BUCKETS.find(([, re]) => re.test(rel)) ?? ['other (commands, tools, engines)'])[0]

function readAllow(root) {
  const f = join(root, 'scripts', 'check-strings.allow')
  const out = { files: [], texts: new Set(), res: [], same: new Set(), built: [] }
  if (!existsSync(f)) return out
  for (const raw of readFileSync(f, 'utf8').replace(/\r/g, '').split('\n')) {
    const l = raw.trim()
    if (l === '' || l.startsWith('#')) continue
    const [kind, ...rest] = l.split(':')
    const val = rest.join(':').split(' | ')[0].trim()
    if (kind === 'file') out.files.push(val)
    else if (kind === 'text') out.texts.add(val)
    else if (kind === 'same') out.same.add(val)
    else if (kind === 'built') out.built.push(val)
    else if (kind === 're') out.res.push(new RegExp(val))
  }
  return out
}


// The lint for hand-made English outside hooks/i18n/: a plural built with an "s" (`n === 1 ? 'file': 'files'`, `file${n === 1 ? '': 's'}`, the
// plural() helper that took English words), a verb that agrees with a count (`n === 1 ? 'is' : 'are'`), and an array of English day or month names.
// Those are table rows with one and other forms (the "words" area) and fmt.day() and fmt.month(). A line that is not a text but looks like one carries `i18n-ok` in a comment.
const PLURAL_LINT = [
  [/[!=]==?\s*1\s*\?\s*(['"`])(s|es)?\1\s*:\s*(['"`])(s|es)?\3/, 'a plural made with an "s"'],
  [/[!=]==?\s*1\s*\?\s*(['"`])([A-Za-z][A-Za-z ]*)\1\s*:\s*(['"`])\2(s|es)\3/, 'a plural made with an "s"'],
  [/[!=]==?\s*1\s*\?\s*(['"`])([A-Za-z][A-Za-z ]*)\1\s*:\s*(['"`])[A-Za-z][A-Za-z ]*\3(?!\s*[?+])/, 'a word chosen by a count'],
  [/[!=]==?\s*1\s*\?\s*(['"`])(once)\1/, 'a count word made by hand'],
  [/(?<![.\w])plural\(/, 'a plural() helper that takes English words (use a "words" row with one and other)'],
  [/\b(Sun|Sunday)['"`],\s*['"`](Mon|Monday)\b|\b(Jan|January)['"`],\s*['"`](Feb|February)\b|\b(Mon|Monday)['"`],\s*['"`](Tue|Tuesday)\b/, 'an array of English day or month names (use fmt.day() and fmt.month())'],
]
function handMade(rel, src) {
  const out = []
  const raw = src.split('\n')
  codeOnly(src).split('\n').forEach((l, i) => {
    if (/i18n-ok/.test(raw[i] ?? '')) return
    for (const [re, what] of PLURAL_LINT) if (re.test(l)) { out.push(`${rel}:${i + 1}: ${what}: ${l.trim().slice(0, 110)}`); break }
  })
  return out
}


function check(root, { verbose = false, strict = false, dialogs = DIALOGS } = {}) {
  const p = paths(root)
  const t = readTable(p)
  const fails = []
  const warns = []
  const english = new Set()
  const names = new Set()
  // (a) every row: a well-formed line, a name of its area, sorted, its English (both forms of a plural row), and nothing but "en" and "note"
  for (const a of t.data) {
    fails.push(...a.bad)
    if (!t.areas.order.includes(a.area)) fails.push(`${a.area}.ts: not listed in hooks/i18n/table.ts AREAS`)
    let last = ''
    for (const { name, row, line } of a.rows) {
      const at = `${a.area}.ts:${line} ${name}`
      if (!NAME.test(name) || !name.startsWith(`${a.area}.`)) fails.push(`${at}: the name must be "${a.area}.<lower_case_slug>"`)
      if (names.has(name)) fails.push(`${at}: the name is used twice`)
      if (name < last) fails.push(`${at}: rows are not sorted by name`)
      last = name
      names.add(name)
      const extra = Object.keys(row).filter(k => k !== 'en' && k !== 'note')
      if (extra.length > 0) fails.push(`${at}: a row holds only "en" and "note", not ${extra.map(k => `"${k}"`).join(', ')}`)
      if (typeof row.en === 'object' && row.en !== null && (Object.keys(row.en).sort().join(' ') !== 'one other')) fails.push(`${at}: a plural row has the forms "one" and "other"`)
      const en = formsOf(row.en)
      if (en.length === 0 || en.some(([, s]) => typeof s !== 'string' || s === '')) fails.push(`${at}: no English`)
      for (const [, s] of en) english.add(s)
    }
  }
  // (a3) a dialog's two buttons say different things: the engine gives back the label pressed, so the same word on both would make No a yes
  // (core/confirm.ts counts it as No; this stops it before it ships). A pair whose row is missing fails too, so a renamed row cannot skip the check.
  {
    const rowOf = Object.fromEntries(t.data.flatMap(a => a.rows.map(r => [r.name, r.row])))
    for (const [yes, no] of dialogs) {
      const y = rowOf[yes]
      const n = rowOf[no]
      if (y === undefined || n === undefined) { fails.push(`dialog ${yes} / ${no}: the row ${y === undefined ? yes : no} is not in the table (scripts/strings.mjs DIALOGS)`); continue }
      if (typeof y.en !== 'string' || typeof n.en !== 'string') { fails.push(`dialog ${yes} / ${no}: a dialog button must be a plain row, not a plural row`); continue }
      if (y.en.trim().toLowerCase() === n.en.trim().toLowerCase()) fails.push(`dialog ${yes} / ${no}: both buttons say "${y.en.trim()}"; a dialog's yes and no must differ`)
    }
  }
  for (const a of t.areas.order) if (!t.areas.files.includes(a)) fails.push(`hooks/i18n/table.ts lists area "${a}" but rows/${a}.ts is missing`)
  // (b) names used in code but not in the table; (c) rows never used; (d) visible literals not through the table
  const allow = readAllow(root)
  const usedNames = new Set()
  const literalsSeen = new Set()
  const loose = []
  for (const f of codeFiles(p.hooks)) {
    const rel = relative(p.hooks, f).split(sep).join('/')
    if (rel.startsWith('i18n/')) continue
    const src = readFileSync(f, 'utf8')
    fails.push(...handMade(rel, src))
    for (const m of codeOnly(src).matchAll(NAME_USE)) {
      const n = m[1]
      usedNames.add(n)
      if (!names.has(n)) fails.push(`${rel}: uses "${n}", which is not in the table`)
    }
    const skipFile = allow.files.some(x => rel === x || rel.startsWith(x.endsWith('/') ? x : `${x}/`))
    const marked = enOnlyLines(src)
    for (const { s, line, nested } of literals(src)) {
      literalsSeen.add(s)
      if (names.has(s)) usedNames.add(s) // a name held in a table of names (core/settingsmap.ts NOTES) is a use too
      if (nested === true || skipFile || marked.has(line) || english.has(s) || !looksVisible(s) || allow.texts.has(s) || allow.res.some(r => r.test(s))) continue
      loose.push({ rel, line, s })
    }
    if (rel.endsWith('.tsx'))
      src.split('\n').forEach((l, i) => {
        for (const m of l.matchAll(/>([^<>{}=]*[A-Za-z]{2,}[^<>{}=]*)<\//g)) {
          const s = m[1].trim()
          if (!skipFile && !marked.has(i + 1) && !english.has(s) && !allow.texts.has(s)) loose.push({ rel, line: i + 1, s, jsx: true })
        }
        // A picture's `alt` is read aloud, so it is visible text. A fixed `alt="..."` and the literals inside `alt={...}` are checked even when they look like one lowercase
        // word ("rule", "on"), which looksVisible lets through. Built (`${}`) alts are left to their caller.
        for (const m of l.matchAll(/\balt=(?:"([^"{}$]*)"|\{([^{}]*)\})/g)) {
          const lits = m[1] !== undefined ? [m[1]] : [...m[2].matchAll(/'([^'$]*)'|"([^"$]*)"/g)].map(x => x[1] ?? x[2])
          for (const s of lits) {
            if (!/[A-Za-z]{2}/.test(s) || skipFile || marked.has(i + 1) || names.has(s) || english.has(s) || allow.texts.has(s) || allow.res.some(r => r.test(s))) continue
            if (!loose.some(x => x.rel === rel && x.line === i + 1 && x.s === s)) loose.push({ rel, line: i + 1, s, alt: true })
          }
        }
      })
  }
  // A row nothing uses is a fault: used by name (t, tEn, tLine or a name literal), or its English is a literal in the code. built:<name or area.> in
  // scripts/check-strings.allow lists a row whose name is put together at run time (a help topic, a Windows finding).
  const unused = []
  for (const a of t.data)
    for (const { name, row } of a.rows) {
      if (usedNames.has(name) || allow.built.some(b => (b.endsWith('.') ? name.startsWith(b) : name === b)) || formsOf(row.en).some(([, s]) => literalsSeen.has(s))) continue
      unused.push(name)
    }
  if (unused.length > 0) fails.push(`${unused.length} rows are never used: not by name, and their English is not a literal in the code. Remove them, or list a row whose name is built at run time as built:<name> in scripts/check-strings.allow: ${unused.slice(0, verbose ? unused.length : 20).join(', ')}${!verbose && unused.length > 20 ? ', ...' : ''}`)
  // The generated page of every text comes from the table: stale (or missing, in a repo with a docs folder) fails
  if (existsSync(join(root, 'docs'))) {
    const page = join(root, TEXTS_PAGE)
    if (!existsSync(page)) fails.push(`${TEXTS_PAGE} is missing: run sh scripts/strings-md.sh`)
    else if (readFileSync(page, 'utf8').replace(/\r/g, '') !== mdPage(root)) fails.push(`${TEXTS_PAGE} is out of date with the table: run sh scripts/strings-md.sh`)
  }
  const buckets = {}
  for (const x of loose) (buckets[bucketOf(x.rel)] ??= []).push(x)
  return { t, fails, warns, loose, buckets, strict, unused }
}

function report(r, verbose) {
  const rows = r.t.data.reduce((s, a) => s + a.rows.length, 0)
  console.log(`check-strings: ${rows} rows in ${r.t.data.length} areas, English only`)
  for (const w of r.warns) console.log(`warn: ${w}`)
  console.log(`warn: ${r.loose.length} text literals look visible and are not in the table (--strict, which CI runs, makes this a failure):`)
  for (const [b, xs] of Object.entries(r.buckets).sort()) {
    console.log(`  ${String(xs.length).padStart(5)}  ${b}`)
    const files = {}
    for (const x of xs) files[x.rel] = (files[x.rel] ?? 0) + 1
    const top = Object.entries(files).sort((a, b) => b[1] - a[1])
    console.log(`         ${top.slice(0, verbose ? top.length : 6).map(([f, n]) => `${f} ${n}`).join(', ')}${!verbose && top.length > 6 ? `, and ${top.length - 6} more files` : ''}`)
  }
  if (verbose) for (const x of r.loose) console.log(`  ${x.rel}:${x.line}: ${JSON.stringify(x.s).slice(0, 140)}`)
  if (r.fails.length > 0) {
    console.log(`check-strings: FAILED, ${r.fails.length} problems:`)
    for (const f of r.fails.slice(0, 200)) console.log(`  ${f}`)
    return 1
  }
  if (r.strict && r.loose.length > 0) {
    console.log('check-strings: FAILED (--strict): visible literals not in the table')
    return 1
  }
  console.log('check-strings: clean (table)')
  return 0
}

// The side pane's own check: its words live in hooks/words.ts; any other visible literal in its code is loose, and hand-made plurals fail.
function checkPane(root, { verbose = false, strict = false } = {}) {
  const dir = join(root, 'mods', 'vaken4', 'hooks')
  const allow = readAllow(root)
  const fails = []
  const loose = []
  for (const f of codeFiles(dir)) {
    const rel = relative(dir, f).split(sep).join('/')
    if (rel === 'words.ts') continue
    const src = readFileSync(f, 'utf8')
    fails.push(...handMade(rel, src))
    const marked = enOnlyLines(src)
    for (const { s, line, nested } of literals(src)) {
      if (nested === true || marked.has(line) || !looksVisible(s) || allow.texts.has(s)) continue
      loose.push({ rel, line, s })
    }
    if (rel.endsWith('.tsx'))
      src.split('\n').forEach((l, i) => {
        for (const m of l.matchAll(/>([^<>{}=]*[A-Za-z]{2,}[^<>{}=]*)<\//g)) if (!marked.has(i + 1)) loose.push({ rel, line: i + 1, s: m[1].trim(), jsx: true })
      })
  }
  return { fails, loose, strict, verbose }
}

function reportPane(r) {
  console.log('check-strings (vaken4): words are in hooks/words.ts; other visible literals: ' + r.loose.length)
  for (const x of r.loose) console.log(`  ${x.rel}:${x.line}: ${JSON.stringify(x.s).slice(0, 140)}`)
  for (const f of r.fails) console.log('  ' + f)
  if (r.fails.length > 0 || (r.strict && r.loose.length > 0)) { console.log('check-strings (vaken4): FAILED'); return 1 }
  console.log('check-strings (vaken4): clean')
  return 0
}

// ---- the selftest: a throwaway copy with one planted fault per rule; each must be found, and the clean copy must pass
function selftest() {
  const base = mkdtempSync(join(tmpdir(), 'check-strings-selftest-'))
  try {
    const mk = (files) => {
      const root = mkdtempSync(join(base, 'r-'))
      for (const [f, text] of Object.entries(files)) {
        mkdirSync(dirname(join(root, f)), { recursive: true })
        writeFileSync(join(root, f), text)
      }
      return root
    }
    const table = "import { ROWS as demo } from './rows/demo'\nexport const AREAS = [\n  ['demo', demo],\n]\n"
    const rows = rs => `// where: core/demo.ts\nimport type { Rows } from '../types'\n\nexport const ROWS: Rows = {\n${rs.join('\n')}\n}\n`
    const good = ['  "demo.hello": {"en":"Hello {n}"},', '  "demo.save": {"en":"Save"},']
    const code = "import { t } from '../i18n/t'\nexport const a = (n: number) => t('demo.hello', { n })\nexport const b = 'Save'\n"
    const files = rs => ({ [`mods/${TABLE_MOD}/hooks/i18n/table.ts`]: table, [`mods/${TABLE_MOD}/hooks/i18n/rows/demo.ts`]: rows(rs) })
    const cases = [
      ['clean', { ...files(good), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: code }, r => r.fails.length === 0 && r.loose.length === 0],
      ['a row with another language', { ...files(['  "demo.hello": {"en":"Hello {n}","sv":"Hej {n}"},', good[1]]), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: code }, r => r.fails.some(f => f.includes('a row holds only "en" and "note", not "sv"'))],
      ['a row with no English', { ...files(['  "demo.hello": {"en":""},', good[1]]), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: code }, r => r.fails.some(f => f.includes('demo.hello: no English'))],
      ['a plural row with one form', { ...files([good[0], '  "demo.n": {"en":{"other":"{n} files"}},', good[1]]), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: `${code}export const c = t('demo.n')\n` }, r => r.fails.some(f => f.includes('demo.n: a plural row has the forms'))],
      ['a name used but not in the table', { ...files(good), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: `${code}export const c = t('demo.missing')\n` }, r => r.fails.some(f => f.includes('"demo.missing", which is not in the table'))],
      ['a name used through tLine', { ...files([good[0], '  "demo.line": {"en":"A stored line"},', good[1]]), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: `${code}export const c = tLine('demo.line')\n` }, r => r.fails.length === 0],
      ['an unused row fails', { ...files([...good, '  "demo.zzz": {"en":"Never shown"},']), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: code }, r => r.fails.some(f => f.startsWith('1 rows are never used') && f.includes('demo.zzz'))],
      ['an unused row listed as built passes', { ...files([...good, '  "demo.zzz": {"en":"Never shown"},']), 'scripts/check-strings.allow': 'built:demo.zzz | its name is put together at run time\n', [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: code }, r => r.fails.length === 0],
      ['a visible text not in the table (warn)', { ...files(good), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: `${code}export const d = 'Could not read the file.'\n` }, r => r.fails.length === 0 && r.loose.some(x => x.s === 'Could not read the file.')],
      ['a visible text marked en-only at the end of its line', { ...files(good), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: `${code}export const d = 'Could not read the file.' // en-only: text twin\n` }, r => r.fails.length === 0 && r.loose.length === 0],
      ['a visible text marked en-only on the line above', { ...files(good), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: `${code}// en-only: slash menu text\nexport const d = 'Could not read the file.'\nexport const e = 'Read it twice.'\n` }, r => r.loose.length === 1 && r.loose[0].s === 'Read it twice.'],
      ['one marker covers both strings on its line', { ...files(good), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: `${code}export const d = ['Could not read the file.', 'Read it twice.'] // en-only: text twin\n` }, r => r.loose.length === 0],
      ['a marker covers a multi-line template only from its start line', { ...files(good), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: `${code}// en-only: text twin\nexport const d = \`Could not read the file.\nRead it twice.\`\nexport const e = [\`First long sentence here\nand more\`, 'Another sentence here.']\n` }, r => r.loose.length === 2],
      ['a bare alt in a tsx file (A7)', { ...files(good), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: code, [`mods/${TABLE_MOD}/hooks/ui/demo.tsx`]: "export const e = <Svg alt=\"rule\" />\nexport const f = <Svg alt={on ? 'open' : 'Save'} />\nexport const g = <Svg alt={t('demo.hello')} />\n" }, r => r.loose.some(x => x.s === 'rule' && x.alt === true) && r.loose.some(x => x.s === 'open' && x.alt === true) && !r.loose.some(x => x.s === 'Save' || x.s === 'demo.hello')],
      ['a row that is not one line', { ...files([good[0], '  "demo.save": {', '    "en":"Save"},']), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: code }, r => r.fails.some(f => f.includes('not one row on one line'))],
      ['rows out of order', { ...files([good[1], good[0]]), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: code }, r => r.fails.some(f => f.includes('not sorted'))],
      ['a plural made by hand fails', { ...files(good), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: code + "\nexport const n = (c: number) => `${c} file${c === 1 ? '' : 's'}`\n" }, r => r.fails.some(f => f.includes('demo.ts') && f.includes('a plural made with an "s"'))],
      ['a word chosen by a count fails', { ...files(good), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: code + "\nexport const w = (c: number) => (c === 1 ? 'is' : 'are')\n" }, r => r.fails.some(f => f.includes('a word chosen by a count'))],
      ['an array of English day names fails', { ...files(good), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: code + "\nexport const days = ['Sun', 'Mon', 'Tue']\n" }, r => r.fails.some(f => f.includes('an array of English day or month names'))],
      ['a hand-made plural marked i18n-ok passes', { ...files(good), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: code + "\nexport const w = (c: number) => (c === 1 ? 'is' : 'are') // i18n-ok: a code word\n" }, r => r.fails.length === 0],
      ['a dialog whose two buttons say the same fails', { ...files([...good, '  "demo.skip": {"en":"save "},']), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: `${code}export const s = t('demo.skip')\n` }, r => r.fails.some(f => f.includes('dialog demo.save / demo.skip') && f.includes('must differ')), { dialogs: [['demo.save', 'demo.skip']] }],
      ['a dialog whose two buttons differ passes', { ...files([...good, '  "demo.skip": {"en":"Skip"},']), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: `${code}export const s = t('demo.skip')\n` }, r => r.fails.length === 0, { dialogs: [['demo.save', 'demo.skip']] }],
      ['a dialog row that is not in the table fails', { ...files(good), [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: code }, r => r.fails.some(f => f.includes('demo.gone is not in the table')), { dialogs: [['demo.save', 'demo.gone']] }],
    ]
    let missed = 0
    for (const [what, fs, ok, opts] of cases) {
      const r = check(mk(fs), { dialogs: [], ...opts })
      if (!ok(r)) { console.log(`check-strings selftest: FAILED on: ${what}`); console.log(JSON.stringify({ fails: r.fails, warns: r.warns, loose: r.loose }, null, 1)); missed += 1 }
    }
    // the Markdown page: current passes; stale and missing fail; a pipe, a line break, a plural and a tag are escaped
    const withDocs = mk({ ...files(['  "demo.hello": {"en":"Hello {n}"},', '  "demo.n": {"en":{"one":"{n} file","other":"{n} files"}},', '  "demo.pipe": {"en":"a | b\\nc <i>"},', '  "demo.save": {"en":"Save"},']), 'docs/keep': '', [`mods/${TABLE_MOD}/hooks/core/demo.ts`]: `${code}export const c = [t('demo.n'), t('demo.pipe')]\n` })
    const page = mdPage(withDocs)
    if (!page.includes('a \\| b<br>c &lt;i&gt;') || !page.includes('one: {n} file<br>other: {n} files') || page.split('\n').some(l => l.startsWith('| `demo.') && !l.endsWith('|'))) { console.log('check-strings selftest: FAILED on: the Markdown page escapes'); missed += 1 }
    if (!check(withDocs, { dialogs: [] }).fails.some(f => f.includes('is missing'))) { console.log('check-strings selftest: FAILED on: a missing docs/TEXTS.md'); missed += 1 }
    writeFileSync(join(withDocs, TEXTS_PAGE), page)
    if (check(withDocs, { dialogs: [] }).fails.length > 0) { console.log(`check-strings selftest: FAILED on: a current docs/TEXTS.md (${JSON.stringify(check(withDocs, { dialogs: [] }).fails)})`); missed += 1 }
    writeFileSync(join(withDocs, TEXTS_PAGE), page.replace('Save', 'Save now'))
    if (!check(withDocs, { dialogs: [] }).fails.some(f => f.includes('out of date'))) { console.log('check-strings selftest: FAILED on: a stale docs/TEXTS.md'); missed += 1 }
    if (missed > 0) return 1
    console.log(`check-strings selftest: ok (${cases.length} cases, and the Markdown page current, stale and missing)`)
    return 0
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}

// ---- the command line
const [cmd, ...args] = process.argv.slice(2)
const flag = f => args.includes(f)
const OPTS = ['--root', '--mod'] // options that take a value
const opt = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined }
const positional = args.filter((a, i) => !a.startsWith('--') && !OPTS.includes(args[i - 1]))
// The wrapper scripts start in the repo root; a relative page path means the folder the person was in (STRINGS_CALLER_DIR, set by the wrapper).
const fromCaller = f => (f === undefined ? undefined : resolve(process.env.STRINGS_CALLER_DIR || process.cwd(), f))
const ROOT = opt('--root') ?? join(HERE, '..')
try {
  if (cmd === 'md') {
    const out = fromCaller(positional[0]) ?? join(ROOT, TEXTS_PAGE)
    writeFileSync(out, mdPage(ROOT))
    console.error(`strings-md: written to ${out}`)
  } else if (cmd === 'check') {
    if (flag('--selftest')) process.exit(selftest())
    if ((opt('--mod') ?? 'vaken4') === 'vaken4') process.exit(reportPane(checkPane(ROOT, { strict: flag('--strict') })))
    process.exit(report(check(ROOT, { verbose: flag('--verbose'), strict: flag('--strict') }), flag('--verbose')))
  } else {
    console.error('usage: node scripts/strings.mjs md [FILE] | check [--mod vaken4|cockpit] [--verbose] [--strict] | check --selftest')
    process.exit(2)
  }
} catch (e) {
  console.error(`strings: ${e.message}`)
  process.exit(2)
}
