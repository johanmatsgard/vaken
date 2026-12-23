// Holds what the pane says against what really happened. It reads the pane's words as a person does and works out the truth on its own,
// from the record world.mjs keeps: no rule, number or function of the pane is used here.
import { DAY, HOUR, MIN, SEC } from './world.mjs'

const LAG = 40 * SEC // one look, and a moment to draw
const LAG2 = 75 * SEC // one look of the chat that writes and one of the chat that reads
const PLAIN = 5 * MIN // a figure with no age beside it was given at most this long ago
const GONE = 5 * MIN // a chat that was closed while it waited on the person is said to wait for at most this long
const UNIT = { s: SEC, min: MIN, h: HOUR, m: MIN, d: DAY }

// "3 min", "2h": the least and the most it can be
function ageOf(text) {
  const m = /^(\d+)\s?(s|min|h|m|d)$/.exec(text)
  return m === null ? undefined : { lo: Number(m[1]) * UNIT[m[2]], hi: (Number(m[1]) + 1) * UNIT[m[2]] }
}
const spanOf = text => {
  let ms = 0
  for (const [, n, u] of text.matchAll(/(\d+) (days?|h|min)/g)) ms += Number(n) * (u.startsWith('day') ? DAY : UNIT[u])
  return ms
}
const shown = p => (p >= 100 ? 100 : Math.min(99, Math.round(p)))
const two = n => String(n).padStart(2, '0')
const clock = ms => `${two(new Date(ms).getHours())}:${two(new Date(ms).getMinutes())}`

const KIND = { 'Current session': 'five_hour', 'Weekly limits': 'seven_day', 'Week (Opus)': 'seven_day_opus', 'Extra usage': 'spend_limit' }

// What a limit's words claim: the share, and how old it is
export function readLimit(value) {
  let m
  if (value === 'Not reported') return { none: true }
  if ((m = /^Was reset (?:(\w{3}) )?(\d\d:\d\d)$/.exec(value))) return { reset: m[2] }
  if (/^Limit reached · resets /.test(value)) return { p: 100, reached: true, stale: ageOf(/ · (\d+ \w+) ago$/.exec(value)?.[1] ?? '') }
  if ((m = /^(\d+)% · may be old$/.exec(value))) return { p: Number(m[1]), unknown: true }
  if ((m = /^(\d+)% · (\d+ \w+) ago$/.exec(value))) return { p: Number(m[1]), age: ageOf(m[2]) }
  if ((m = /^(?:Only (\d+)% left|(\d+)% used)(?: · (\d+ \w+) ago)?$/.exec(value))) return { p: m[1] === undefined ? Number(m[2]) : 100 - Number(m[1]), ...(m[3] === undefined ? { plain: true } : { age: ageOf(m[3]), stale: true }) }
  if ((m = /^(\d+)% · runs out ~(.+)$/.exec(value))) return { p: Number(m[1]), plain: true, out: m[2] }
  return undefined
}

export function makeCheck(w) {
  const bad = (what, say) => ({ what, say })
  const quietSince = (kind, ms) => w.real - w.failedAt[kind] > ms
  const wellFor = ms => quietSince('usage', ms) && quietSince('get', ms) && quietSince('set', ms) && quietSince('agents', ms)
  // How long ago something was. A clock set back hides a part of it, which no one can see from the computer's clock alone
  // Once the clock has passed the hour of an earlier answer again, that answer looks like the newest, and nothing tells the two apart
  const ageIs = (real, wall) => {
    const again = w.skewed ? w.given.map(r => ({ byClock: w.wall() - r.wall, real: w.real - r.real })).filter(a => a.byClock > -LAG && a.real > a.byClock + LAG).map(a => a.byClock) : []
    const byClock = w.wall() - wall
    return Math.min(byClock < -LAG ? w.real - real : Math.min(w.real - real, byClock), ...again)
  }

  // The accounts this chat's figures may be of: the one its last answer came from, and for a moment the one before. None yet: any, with its age
  const accountsOf = p => {
    // Right after /clear it is a chat with no answer yet
    if (w.real - p.clearedAt < LAG) return undefined
    const unheard = r => r.helper && w.failedAt.agents > r.real - LAG // a helper's answer, while the helpers cannot be read
    // After an update of the plugin an API key's answers, which hold no limits, are known from the next one on; an older app tells only at a turn's end
    const all = w.given.filter(r => r.proc === p && r.real <= (p.readAt ?? -Infinity) && (w.accounts[r.account].kind === 'plan' || (r.real > (p.loaded ?? -Infinity) && !unheard(r) && (!w.old || (p.turnEnded >= r.real && w.real - p.turnEnded > LAG)))))
    const old = all.findLast(r => w.real - r.real > LAG)
    return all.length === 0 || old === undefined ? undefined : new Set([old.account, ...all.filter(r => w.real - r.real <= LAG).map(r => r.account)])
  }

  function limit(p, label, value, at) {
    const kind = KIND[label]
    const said = readLimit(value)
    if (said === undefined) return bad('words', `${label}: ${value} is not a line this test knows`)
    // An answer that another followed before the next look was never seen. One from before an update of the plugin is known only from the
    // history, if the app has since left the share out
    const answers = w.given.filter(r => r.proc === p)
    const mine = accountsOf(p)
    const own = answers.findLast((r, i) => r.real > (p.loaded ?? -Infinity) && r.account === p.last.account && r[kind] !== undefined && (i === answers.length - 1 || (r.read && answers[i + 1].real - r.real > LAG)))
    const runs = r => r[kind].end > w.wall() - LAG
    const note = `${label}: ${value}`
    if (said.reset !== undefined) {
      // The window ended: some answer told of one that ended at that minute
      return w.given.some(r => r[kind] !== undefined && r[kind].end <= w.wall() + LAG && [0, 1].some(k => clock(r[kind].end - k * SEC) === said.reset)) ? undefined : bad('reset', `${note}, and no window ended then`)
    }
    if (said.none === true) {
      if (own !== undefined && own === p.last && runs(own) && own[kind].end > w.wall() + LAG && w.real - own.real > LAG && wellFor(LAG2) && w.real - p.drawnAt < LAG) return bad('lost', `${note}, and the app gave ${own[kind].p}%`)
      return undefined
    }
    const fits = w.given.filter(r => r[kind] !== undefined && shown(r[kind].p) === said.p && runs(r) && (mine === undefined || mine.has(r.account)))
    if (fits.length === 0) {
      const any = w.given.filter(r => r[kind] !== undefined && shown(r[kind].p) === said.p)
      if (any.some(runs)) return bad('account', `${note}, a figure of another account`)
      return any.length > 0 ? bad('ended', `${note}, a share of a window that has ended`) : bad('figure', `${note}, and no answer ever gave that`)
    }
    const last = fits.reduce((a, b) => (b.real > a.real ? b : a))
    const age = Math.min(...fits.map(r => ageIs(r.real, r.wall))) - (w.real - at)
    // After a clock set back a change is dated by the first look after it
    // An older app dates an answer by the start of its turn, so there the hour that comes again is that one's
    const off = w.skewed ? (w.old ? Infinity : LAG2) : LAG
    if (said.plain === true && age > PLAIN + off) return bad('newer', `${note}, given ${Math.round(age / MIN)} min ago`)
    if (said.age !== undefined && age > said.age.hi + off) return bad('newer', `${note}, given ${Math.round(age / MIN)} min ago`)
    // A limit that is reached stays so until its window ends
    if (said.p === 100 && said.reached !== true && kind !== 'spend_limit' && last[kind].end > w.wall() + LAG) return bad('reached', `${note}, and the limit is reached until ${clock(last[kind].end)}`)
    // This chat's own later answer replaces it
    if (own !== undefined && own.real > last.real && !w.old && !w.skewed && w.real - own.real > LAG && wellFor(LAG2)) return bad('behind', `${note}, and the app has since given this chat ${own[kind].p}%`)
    if (own !== undefined && !w.old && !w.skewed && said.age !== undefined && said.stale !== true && !(p.clears ?? []).some(t => t >= own.real && t - own.real < LAG) && w.real - own.real > LAG && said.age.lo > w.real - own.real + LAG && wellFor(LAG2 + w.real - own.real)) return bad('older', `${note}, given to this chat ${Math.round((w.real - own.real) / MIN)} min ago`)
    if (said.out !== undefined) {
      const end = last[kind].end
      const t = /^\d\d:\d\d$/.test(said.out) ? said.out : undefined
      if (t !== undefined) {
        let ok = false
        for (let m = at + w.skew - 2 * MIN; m < Math.min(end, at + w.skew + DAY + HOUR) + MIN && !ok; m += MIN) ok = clock(m) === t
        if (!ok) return bad('runout', `${note}, not between now and the reset at ${clock(end)}`)
      }
      if (kind === 'seven_day' && t !== undefined && !w.skewed) {
        const began = end - 7 * DAY
        const outs = [said.p === 99 ? 99.95 : said.p + 0.6, Math.max(0.1, said.p - 0.6)].map(q => began + (100 / q) * (w.wall() - began))
        let ok = false
        for (let m = outs[0] - 5 * MIN; m <= outs[1] + 5 * MIN && !ok; m += MIN) ok = clock(m) === t
        if (!ok) return bad('runout', `${note}, and the week's pace gives ${clock(outs[0])} to ${clock(outs[1])}`)
      }
    }
    return undefined
  }

  function size(p, value, at) {
    if (value === 'Not reported') {
      return p.chat.sizes.some((s, i) => s.size === undefined && (p.chat.sizes[i + 1]?.real ?? Infinity) >= at - LAG) || !wellFor(LAG2) || w.real - p.born < LAG || w.real - (p.clearedAt ?? -Infinity) < LAG ? undefined : bad('size', `Chat size: ${value}`)
    }
    const m = /^(\d+)%(?: full(?: · long chat)?| · ~\d+ repl(?:y|ies) left)(?: · (\d+ \w+) ago)?$/.exec(value)
    if (m === null) return bad('words', `Chat size: ${value}`)
    const age = m[2] === undefined ? { lo: 0, hi: MIN } : ageOf(m[2])
    const from = w.skewed ? -Infinity : at - age.hi - LAG
    const to = at - age.lo + (age.lo > 0 ? LAG : 0)
    const sizes = [...(p.clearedAt !== undefined && w.real - p.clearedAt < LAG ? w.chats.flatMap(c => c.sizes) : p.chat.sizes)]
    const ok = sizes.some((s, i) => s.size === Number(m[1]) && s.real <= (w.skewed ? Infinity : to) && (p.chat.sizes[i + 1]?.real ?? Infinity) >= from)
    return ok ? undefined : bad('size', `Chat size: ${value}, and the app says ${p.chat.sizes.at(-1)?.size}%`)
  }

  function cheap(p, value, at) {
    const c = p.chat
    if (p.clearedAt !== undefined && w.real - p.clearedAt < LAG) return undefined
    const wall = at + w.skew
    const left = c.cheap === undefined ? undefined : c.cheap.until - wall
    const trueLeft = c.cheap === undefined ? undefined : w.skewed ? Math.max(left, c.cheap.real + c.cheap.ttl - at) : left
    const m = /^about (\d+) min left$/.exec(value)
    const inProc = c.cheap?.seen === p
    const settled = c.cheap === undefined || w.real - c.cheap.real > LAG
    const well = wellFor(LAG2) && !w.skewed
    // What a chat that was closed in the middle of a turn wrote last may be some minutes behind
    const behind = !inProc && c.lost ? 6 * MIN : 0
    // An app that does not say until when: the pane goes by the end of the turn and the login, and cannot see inside a turn
    if (w.old) {
      if (m !== null && left === undefined) return bad('cheap', `Cheap to reply: ${value}, and the chat had no reply`)
      return undefined
    }
    if (m !== null) {
      const n = Number(m[1])
      // A figure that cannot be read says its age in the row above
      if (!settled || (p.readAt ?? -Infinity) < c.cheap?.real) return undefined
      // What was written before the clock was set back may look true again
      if (w.skewed && !inProc) return undefined
      // A chat closed within the moment of a reply keeps what was written last: the cheap time it had before that reply
      const before = !inProc && c.cheapVague && c.cheapWas !== undefined ? c.cheapWas.until - wall : -Infinity
      if (trueLeft === undefined || (n - 1) * MIN > Math.max(0, trueLeft, before) + LAG) return bad('cheap', `Cheap to reply: ${value}, and it is ${trueLeft === undefined ? 'not begun' : `${Math.ceil(trueLeft / MIN)} min`}`)
      if (well && wellFor(HOUR) && settled && !c.cheapVague && n * MIN < left - LAG - behind) return bad('cheap less', `Cheap to reply: ${value}, and it is ${Math.ceil(left / MIN)} min`)
      return undefined
    }
    if (value === 'Full cost now') return left === undefined || (well && wellFor(HOUR) && settled && !c.cheapVague && left > LAG + (behind > 0 ? HOUR : 0)) ? bad('cheap less', `Cheap to reply: ${value}, and it is ${left === undefined ? 'a new chat' : `cheap for ${Math.ceil(left / MIN)} min`}`) : undefined
    if (value === 'starts after a reply') return left !== undefined && w.real - c.cheap.real > LAG && well && !c.cheapVague && wellFor(HOUR) && (inProc || behind === 0) ? bad('cheap less', `Cheap to reply: ${value}, and it had one`) : undefined
    if (value === 'known after a reply') return left !== undefined && well && wellFor(HOUR) && behind === 0 && w.real - c.cheap.real > LAG && !c.cheapVague && w.real - c.cheap.real < 23 * HOUR ? bad('cheap less', `Cheap to reply: ${value}, and the app said it`) : undefined
    return bad('words', `Cheap to reply: ${value}`)
  }

  function sessions(p, sheet) {
    if (!wellFor(LAG2 * 2) || w.real - w.wokeAt < LAG2) return undefined
    const lines = new Map(sheet.sessions.lines.map(l => [l.id, l]))
    for (const c of w.chats) {
      const l = lines.get(c.id)
      const own = p.chat === c
      if (c.cleared !== undefined) {
        if (l !== undefined && w.real - c.cleared > LAG2 && !c.unsure) return bad('ghost', `the cleared chat ${c.id} is listed`)
        continue
      }
      if (own && l === undefined) continue
      const acted = Math.max(c.marked, c.since)
      if (w.real - acted < LAG2) continue
      if (l === undefined) {
        const hidden = sheet.sessions.more !== undefined
        if (!hidden && !w.skewed && !c.unsure && w.real - acted < 23 * HOUR && w.real - c.since > LAG2 && !w.failedEver) return bad('missing', `the chat ${c.id} (${c.state}) is not listed`)
        continue
      }
      const steady = w.real - c.since > LAG2
      // A chat that waits on the person says so, and one that does not never does. A chat closed while it waited may be said to wait a little longer
      const asks = l.mark === 'needs'
      // A call that failed is made again at the next look, so only a failure of the last minutes excuses a wrong wait
      const settled = w.real - c.needAt > LAG2 && w.real - (w.shiftAt ?? -Infinity) > LAG2 && wellFor(GONE + LAG2)
      // A clock set back makes what was written before it look that much newer
      // and while the computer sleeps no time passes for it
      // One closed with the app's goodbye said so itself: its row never goes on asking
      const lately = c.waits.some(n => n.closed && !n.said && w.awake() - n.untilAwake < GONE + LAG2 + (w.back ?? 0))
      if (asks && c.needs === undefined && settled && !lately) return bad('needs', `${c.id} is shown as ${l.right} and waits on nobody`)
      if (!asks && c.needs !== undefined && settled && w.real - (c.needs.again ?? -Infinity) > LAG2) return bad('needs', `${c.id} waits on the person (${c.needs.kind}) and is shown as ${l.right}`)
      if (asks && c.needs !== undefined && settled && !w.skewed) {
        const a = ageOf(/^Needs you (\w+)$/.exec(l.right)?.[1] ?? '')
        if (a === undefined) return bad('words', `${c.id}: ${l.right}`)
        // After an update of the plugin the wait counts from the update
        const from = Math.max(c.needs.since, c.needs.again ?? -Infinity)
        if (w.real - c.needs.since < a.lo - LAG2 || (w.real - from > a.hi + LAG2 && !w.slept(from))) return bad('needs time', `${c.id} is shown as ${l.right} and waits for ${Math.round((w.real - c.needs.since) / MIN)} min`)
        const kind = /It (waits for your OK|has a question for you|waits for you)/.exec(l.note)?.[1]
        if (kind !== { ok: 'waits for your OK', answer: 'has a question for you', you: 'waits for you' }[c.needs.kind]) return bad('needs kind', `${c.id} waits for ${c.needs.kind} and its row says: ${l.note}`)
      }
      if (asks || c.needs !== undefined || w.real - c.needAt < LAG2) continue
      // After such an update nothing tells that a turn goes on
      if (c.vague || c.proc?.blind) continue
      if (steady && l.mark !== c.state && !w.failedEver) return bad('state', `${c.id} is shown as ${l.right} (${l.mark}) and is ${c.state}`)
      if (/^\d+\/\d+/.test(l.right) && c.proc !== undefined && c.proc.helpers.length === 0 && w.real - c.proc.born > LAG2 && !w.failedEver) return bad('count', `${c.id} is shown as ${l.right} and has no helpers`)
      const held = /^(?:Stopped|Failed) (\w+)$/.exec(l.right)
      // A change right before the computer went to sleep is seen when it wakes
      if (held !== null && steady && !w.slept(c.since) && !w.skewed && !w.failedEver) {
        const a = ageOf(held[1])
        const t = w.real - c.since
        if (t > a.hi + LAG2 || t < a.lo - LAG2) return bad('state time', `${c.id} is shown as ${l.right} and is so for ${Math.round(t / MIN)} min`)
      }
      const still = /Stuck\? (\w+)$/.exec(l.right)
      if (still !== null && !(c.proc === undefined && c.hasty) && !w.skewed && !w.failedEver) {
        const t = w.real - Math.max(c.progress, c.since)
        if (t > LAG2 && ageOf(still[1]).lo > t + 6 * MIN + LAG2) return bad('no change', `${c.id} is shown as ${l.right} and got further ${Math.round(t / MIN)} min ago`)
      }
    }
    return undefined
  }

  function welcome(p, words) {
    const m = /^Back after (.+) \(since (?:\w{3} )?(\d\d:\d\d)\): (.+)$/.exec(words)
    if (m === null) return bad('words', words)
    if (p.welcomed === words) return undefined
    p.welcomed = words
    if (w.skewed || w.failedEver) return undefined
    // The last break of half an hour or more: from a look to the next one, with only looks between that could not be told apart
    let found
    for (let i = w.looks.length - 1; i > 0; i -= 1) {
      for (let j = i - 1; j >= 0; j -= 1) {
        const span = w.looks[i].real - w.looks[j].real
        const off = Math.abs(spanOf(m[1]) - span)
        if (span > 29 * MIN && [0, 30 * SEC].some(k => clock(w.looks[j].real + w.skew - k) === m[2]) && off <= (span >= DAY ? HOUR : MIN) + LAG && off < (found?.off ?? Infinity)) found = { from: w.looks[j].real, at: w.looks[i].real, off }
        if (w.looks[j].sure) break
      }
      if (w.looks[i].real < w.real - 10 * MIN) break
    }
    if (found === undefined) return bad('welcome', `${words}, and there was no such break`)
    const { from, at } = found
    const key = `${m[2]} ${from}`
    if (w.welcomes.has(key) && w.welcomes.get(key) !== p) return bad('welcome', `${words}, shown in two chats`)
    w.welcomes.set(key, p)
    const count = word => Number(new RegExp(String.raw`(\d+)\s${word}`).exec(m[3])?.[1] ?? 0)
    for (const [word, state] of [['done', 'done'], ['failed', 'failed']]) {
      // A change right before the computer went to sleep is seen when it wakes: the welcome back, made at the first look, may not hold it yet
      const sure = w.chats.filter(c => c.cleared === undefined && c.state === state && !c.vague && w.real - c.marked < 23 * HOUR && c.since > from + LAG2 && c.since < at - LAG2 && w.real - c.needAt > LAG2 && !w.slept(c.since)).length
      const maybe = w.chats.filter(c => (c.cleared === undefined || c.unsure || c.cleared > at - LAG2 || w.slept(c.cleared)) && (c.vague || c.states.some(s => s.state === state && s.real > from - LAG2))).length
      const n = count(word)
      if (n < sure || n > maybe) return bad('welcome', `${words}, and ${sure} to ${maybe} are ${word}`)
    }
    // A chat that began to wait in the break and still does. After an update of the plugin a wait counts from the update
    {
      const began = n => Math.max(n.since, n.again ?? -Infinity)
      // A chat opened, or a plugin loaded, after the computer woke cannot know that it slept: a wait from before the sleep is news to it only once the waiting chat has looked again
      const blind = Math.max(p.born, p.loaded ?? -Infinity) >= w.wokeAt
      const sure = w.chats.filter(c => c.cleared === undefined && c.needs !== undefined && !c.vague && c.needs.since > from + LAG2 && began(c.needs) < at - LAG2 && !(blind && c.needs.since < w.wokeAt)).length
      const maybe = w.chats.filter(c => c.waits.some(n => began(n) > from - LAG2 && (n.until === undefined || n.until > at - GONE - LAG2 || (n.closed && w.awake() - n.untilAwake < GONE + 2 * LAG2)))).length
      const n = Number(/(\d+)\sneeds? you/.exec(m[3])?.[1] ?? 0)
      if (n < sure || n > maybe) return bad('welcome', `${words}, and ${sure} to ${maybe} wait on the person`)
    }
    if (m[3].includes('limit reset')) {
      const high = w.given.some(r => r.five_hour !== undefined && r.real <= from + LAG && r.five_hour.p >= 74.5 && r.five_hour.end > from - LAG && r.five_hour.end <= at + LAG)
      if (!high) return bad('welcome', `${words}, and no low 5-hour limit ended in the break`)
    }
    return undefined
  }

  function lines(p, rows, at) {
    for (const l of rows) {
      const found = l.label === 'Chat size' ? size(p, l.value, at) : l.label === 'Cheap to reply' ? cheap(p, l.value, at) : KIND[l.label] !== undefined ? limit(p, l.label, l.value, at) : undefined
      if (found !== undefined) return found
    }
    return undefined
  }

  // The closed line is all a person sees of a closed group: the tightest of the rows in it, with the same age
  function closed(sheet) {
    const size = sheet.chat.find(l => l.label === 'Chat size')?.value ?? ''
    if (/ ago$/.test(size) && sheet.folds.chat.age === undefined) return bad('closed', `closed: ${sheet.folds.chat.summary}, and its row says ${size}`)
    const f = sheet.folds.limits
    if (sheet.limits === undefined) return undefined
    const rows = Object.fromEntries(sheet.limits.filter(l => KIND[l.label] !== undefined).map(l => [l.label, readLimit(l.value)]))
    const known = ['Current session', 'Weekly limits'].filter(k => rows[k]?.p !== undefined)
    const note = `closed: ${f.summary}${f.age ?? ''}`
    if (f.summary === 'Not reported') return known.length === 0 ? undefined : bad('closed', `${note}, and ${known[0]} is known`)
    const m = /^(?:(.+): )?(\d+)%(?: (used|left))?$/.exec(f.summary)
    if (m === null) return bad('words', note)
    const left = m[3] === 'left' ? Number(m[2]) : 100 - Number(m[2])
    if ((m[3] === undefined) !== (f.age !== undefined)) return bad('words', `${note}: an old share stands alone before its age, a new one says used or left`)
    if (m[3] !== undefined && (m[3] === 'left') !== left <= 25) return bad('words', `${note}: a low limit says what is left, another what is used`)
    const tight = Math.min(...known.map(k => 100 - rows[k].p))
    if (left > tight) return bad('closed', `${note}, and one has ${tight}% left`)
    const all = Object.entries(rows).filter(([, r]) => r?.p !== undefined && 100 - r.p === left)
    if (all.length === 0) return bad('closed', `${note}, and no row says that`)
    const aged = r => r.unknown === true || r.age !== undefined || r.stale !== undefined
    if (f.age === undefined && !all.some(([, r]) => !aged(r))) return bad('closed', `${note}, and its row says an age`)
    return undefined
  }

  // The closed Sessions line counts first the chats that wait on the person, as many as the rows say
  function calls(sheet) {
    const n = sheet.sessions.lines.filter(l => l.mark === 'needs').length
    const said = Number(/^(\d+) needs? you/.exec(sheet.folds.sessions.summary)?.[1] ?? 0)
    return n === said ? undefined : bad('closed', `closed: ${sheet.folds.sessions.summary}, and ${n} rows say Needs you`)
  }

  // The screen of one chat, as it stands now
  function screen(p) {
    const s = p.screen
    if (s === undefined) return undefined
    if (!p.shown || w.real - w.wokeAt < LAG || w.real - (w.shiftAt ?? -Infinity) < LAG) return undefined
    const at = w.real
    return lines(p, [...s.chat, ...(s.limits ?? [])], at) ?? closed(s) ?? calls(s) ?? sessions(p, s) ?? (s.welcome === undefined ? undefined : welcome(p, s.welcome))
  }

  // What /vaken answered, at the moment it answered
  function text(p) {
    const rows = p.said.text.split('\n').flatMap(l => {
      const m = /^([^:]+(?: \(\w+\))?): (.*?) \((.*)\)$/.exec(l)
      return m === null ? [] : [{ label: m[1], value: m[2], what: m[3] }]
    })
    if (rows.length === 0) return quietSince('usage', LAG) && quietSince('get', LAG) && quietSince('set', LAG) ? bad('command', p.said.text) : undefined
    const found = w.real - w.wokeAt < LAG ? undefined : lines(p, rows, p.said.at)
    if (found !== undefined) return bad(`${found.what} in /vaken`, found.say)
    for (const r of rows) {
      const kind = KIND[r.label]
      const said = readLimit(r.value)
      if (kind === undefined || said?.p === undefined || w.real - w.wokeAt < LAG) continue
      const plain = /The app gave it at most 5 minutes ago/.test(r.what)
      const told = /(?:gave it|got it) (\d+ \w+) ago/.exec(r.what)
      const mine = accountsOf(p)
      const last = w.given.filter(g => g[kind] !== undefined && shown(g[kind].p) === said.p && (mine === undefined || mine.has(g.account))).at(-1)
      const age = last === undefined ? Infinity : w.old && w.skewed ? 0 : ageIs(last.real, last.wall)
      if ((plain && age > PLAIN + LAG) || (told !== null && age > ageOf(told[1]).hi + LAG)) return bad('newer in /vaken', `${r.label}: ${r.value} (${r.what}), given ${Math.round(age / MIN)} min ago`)
    }
    return undefined
  }

  return {
    all() {
      if (w.errors.length > 0) return bad('broken', w.errors[0])
      if (Object.values(w.failedAt).some(t => t > -Infinity)) w.failedEver = true
      for (const c of w.chats) {
        const p = c.proc
        if (p === undefined) continue
        if (p.said !== undefined) {
          const found = text(p)
          p.said = undefined
          if (found !== undefined) return { ...found, chat: c.id }
        }
        const found = screen(p)
        if (found !== undefined) return { ...found, chat: c.id }
      }
      return undefined
    },
  }
}
