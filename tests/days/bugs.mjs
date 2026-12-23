// Puts bugs the pane once had back into its code, one at a time, and shows that the made-up days find each of them.
// A test that finds nothing proves something only when it is known to find what is there.
// Usage: node tests/days/bugs.mjs [--only NAME]
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const DAYS = 6000 // the most days played to find one

// name: what the pane did wrong; puts: [file, the code now, the code with the bug]
export const BUGS = [
  { name: 'closed limits hide their age', puts: [['sheet', 'const age = foldAgeOf(m, l ?? {})', 'const age = undefined']] },
  { name: 'a reached limit fades', puts: [['sheet', 'if (old !== undefined && !(runs && l.percent >= FULL_PCT))', 'if (old !== undefined)']] },
  { name: 'almost full is stored as full', puts: [['look', '(l.percentUsed < ONE_HUNDRED ? Math.min(Math.round(l.percentUsed), ONE_HUNDRED - 1) : ONE_HUNDRED)', 'Math.round(l.percentUsed)']] },
  { name: 'a chat with no limits shows those of another login', puts: [['model', "f.usage !== undefined && !(f.heard === true && !limits.some(l => l.kind === 'five_hour' || l.kind === 'seven_day'))", 'f.usage !== undefined']] },
  { name: 'a running helper makes old limits look new', puts: [['look', 'moved ? mem.helpersAt : undefined]', "agents?.agents.some(a => a.status === 'running') ? now : undefined]"]] },
  { name: 'the size after a switch of model is of the old one', puts: [['look', 'mem.realFor !== undefined && read.context.window !== mem.realFor', 'false']] },
  { name: 'a quiet pane looks every ten minutes', puts: [['register', '$.clock.every(LOOK_MS,', '$.clock.every(20 * LOOK_MS,']] },
  { name: 'after /clear the pane stays with the old chat', puts: [['register', 'if (id !== own.id) {', "if (id === '') {"]] },
  { name: 'the welcome back counts what was done before the break', puts: [['store', 'r.since > lastLook', 'r.at > lastLook']] },
  { name: 'progress of helpers does not count', puts: [['register', '[own.model?.chat.tokens, [...(own.mem.helpers?.values() ?? [])].map(h => h.sig)]', '[own.model?.chat.tokens]']] },
  { name: 'a chat opened again is new', puts: [['register', "own.rest = isBad(had) ? 'new' : had.state", "own.rest = isBad(had) || !working ? 'new' : had.state"]] },
  { name: 'a share of a window that ended stands in', puts: [['model', 's.fiveEnds !== undefined && s.fiveEnds * MINUTE_MS > now && ', '']] },
  { name: 'a plan chat opened again is at full cost', puts: [['model', 'f.cheapUntil ?? selfRow?.cheapUntil', 'f.cheapUntil'], ['model', "!f.cloud && ruled.length === 0 && f.heard !== true ? 'unknown' : loginOf(ruled, f.cloud)", 'loginOf(limits, f.cloud)']] },
  { name: 'figures lose their age while the store cannot be read', puts: [['look', 'givenAt: mem.givenAt,', 'givenAt: listedRows === undefined ? now : mem.givenAt,']] },
  { name: 'closed lines hide that nothing can be read', puts: [['sheet', ' : m.stale && m.ageMs !== undefined ? W.foldAge(shortAgo(m.ageMs)) : undefined', ' : undefined']] },
  { name: 'Extra usage and the week of a model have no age', puts: [['model', '(l.percent === undefined ? l : { ...l, ...dateOf(ownAt) })', 'l']] },
  { name: 'limits that changed count from the look that saw it', puts: [['look', 'changed && dated ? mem.usageAt : undefined', 'changed ? now : undefined']] },
  { name: 'a chat opened again keeps its count of helpers', puts: [['register', 'title: own.came, done: undefined, total: undefined, needs: undefined, needsAt: undefined }', 'title: own.came, needs: undefined, needsAt: undefined }']] },
  { name: 'an update in the middle of a turn ends it', puts: [['register', "return (await $.session.usage()).promptCache !== undefined", 'return false']] },
  { name: 'cleared chats stay listed', puts: [['register', '    await r.del(ROW_PREFIX + id)\n', '']] },
  // Faults Needs you could have, put in to show the days would find them
  { name: 'a wait is never taken back', puts: [['register', 'if (kind === undefined) delete own.needs\n        else own.needs = { kind, at: now }', 'if (kind !== undefined) own.needs = { kind, at: now }']] },
  { name: 'a chat that waits long reads as working', puts: [['register', 'const beat = need !== undefined && Math.abs(m.now - own.beatAt) >= NEED_TOUCH_MS', 'const beat = false']] },
  { name: 'a closed chat goes on waiting', puts: [['store', " || r.state !== 'working' || now - r.at > NEED_ALIVE_MS + slept || r.at > now + LOOK_MS) return undefined", " || r.state !== 'working') return undefined"]] },
  { name: 'a wait counts from the last write of its row', puts: [['store', 'since: Math.min(r.needsAt ?? r.at, now)', 'since: r.at']] },
  { name: 'every wait is said to be for an OK', puts: [['register', "'input needed': 'answer'", "'input needed': 'ok'"]] },
  { name: 'the welcome back counts waits from before the break', puts: [['store', '(needOf(r, now, slept)?.since ?? -Infinity) > lastLook', 'needOf(r, now, slept) !== undefined']] },
  { name: 'a wait said before the start is written before the row is read', puts: [['register', 'if (own.started) {\n          await wake($, own)', 'if (own.id !== undefined) {\n          await wake($, own)']] },
  { name: 'a chat closed with the app\'s goodbye goes on saying it works or waits', puts: [['register', 'if (e.reason !== CLEARED) await endOf($, e.sessionId)', 'if (e.reason === CLEARED) await endOf($, e.sessionId)']] },
  { name: 'a quiet chat that is closed is said to be stopped', puts: [['register', '{ working: false, counts: undefined, keepCounts: true }, ENDED, await r.now())', '{ working: false, counts: undefined, keepCounts: true }, ENDED, await r.now())\n  await writeRow(ioOf(r), id, { state: ENDED }, await r.now())']] },
  { name: 'the closed Sessions line leaves out who waits', puts: [['sheet', '...(asking > 0 ? [W.foldNeeds(asking)] : []), ', '']] },
]

export function changeOf(name) {
  const bug = BUGS.find(b => b.name === name)
  if (bug === undefined) throw new Error(`no such bug: ${name}`)
  return (file, text) => {
    for (const [f, now, then] of bug.puts) {
      if (f !== file) continue
      if (text.split(now).length !== 2) throw new Error(`"${name}" no longer fits ${file}: ${now}`)
      text = text.replace(now, () => then)
    }
    return text
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--only')
  let missed = 0
  for (const b of BUGS.filter(x => i < 0 || x.name === process.argv[i + 1])) {
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('run.mjs', import.meta.url)), '--days', String(DAYS)], { env: { ...process.env, DAYS_BUG: b.name }, encoding: 'utf8' })
    if (/skipped/.test(r.stdout)) {
      console.log('bugs: skipped: no typescript found')
      process.exit(0)
    }
    const found = r.stdout.split('\n').find(l => /^[a-z /]+: \d+ days?, first /.test(l))
    if (r.status !== 1 || found === undefined) missed += 1
    console.log(`${found === undefined ? 'MISSED' : 'found '} ${b.name}${found === undefined ? ` ${r.stderr.slice(0, 300)}` : `: ${found.slice(0, 170)}`}`)
  }
  console.log(`bugs: ${missed} missed`)
  process.exit(missed > 0 ? 1 : 0)
}
