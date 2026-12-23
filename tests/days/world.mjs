// A made-up computer: the Claude app with its chats, accounts, helpers, clock and store. It calls the pane's hooks as the app does,
// and writes down what really happened, for check.mjs to hold the pane's words against. It shares no code with the pane.
export const SEC = 1000
export const MIN = 60 * SEC
export const HOUR = 60 * MIN
export const DAY = 24 * HOUR

const drain = () => new Promise(done => setImmediate(done))
const copy = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))

export function makeWorld(mod, setup) {
  const w = {
    ...setup, // start, accounts, old (an app that does not tell its cheap time), frac (shares with a decimal)
    real: setup.start, // what time it truly is
    skew: 0, // how far the computer's clock is off
    skewed: false,
    store: new Map(),
    fail: { usage: 0, get: 0, set: 0, agents: 0 }, // until when each kind of call fails
    failedAt: { usage: -Infinity, get: -Infinity, set: -Infinity, agents: -Infinity }, // when one last did
    chats: [],
    given: [], // every answer's limit figures, as the app got them
    looks: [], // when the person looked at any pane
    wokeAt: -Infinity,
    stop: false,
    errors: [],
    n: 0,
  }
  w.wall = () => w.real + w.skew
  w.asleep = 0 // how long the computer has slept in all
  w.awake = () => w.real - w.asleep // time as the running app counts it
  // Whether the computer went to sleep so soon after a moment that no look came between
  const sleeps = []
  w.slept = t => sleeps.some(s => s >= t && s - t < 40 * SEC)
  for (const a of w.accounts) a.log = [{ real: -Infinity, used: a.week?.used ?? 0 }]
  let login = 0

  const failing = kind => {
    if (w.real >= w.fail[kind]) return false
    w.failedAt[kind] = w.real
    return true
  }

  // ---- one process of the app, with the plugin in it ----
  function engineOf(p) {
    const store = (kind, act) => async (...args) => {
      if (failing(kind)) throw new Error('store')
      return act(...args)
    }
    const timer = (ms, fn, every) => {
      const t = { due: w.real + ms, every: every ? ms : undefined, fn, dead: false }
      p.timers.push(t)
      return { cancel: () => { t.dead = true } }
    }
    return {
      clock: { now: async () => w.wall(), every: (ms, fn) => timer(ms, fn, true), after: (ms, fn) => timer(ms, fn, false) },
      session: {
        id: async () => p.chat.id,
        usage: async args => {
          if (failing('usage')) throw new Error('usage')
          p.readAt = w.real
          if (p.last !== undefined) p.last.read = true
          const c = p.chat
          const full = args?.breakdown === 'summary'
          return copy({
            startedAt: c.bornWall,
            context: { window: c.window, ...(c.tokens === undefined ? {} : { tokens: c.tokens, percent: Math.round((c.tokens / c.window) * 100) }), ...(full ? { breakdown: { rawMaxTokens: realOf(c), isAutoCompactEnabled: true, autoCompactThreshold: Math.round(realOf(c) * 0.9) } } : {}) },
            rateLimits: p.limits,
            ...(w.old || p.cache === undefined ? {} : { promptCache: { ...p.cache, isWarm: p.cache.expiresAt > w.wall() } }),
          })
        },
      },
      agent: {
        list: async () => {
          if (failing('agents')) throw new Error('agents')
          return p.helpers.map(h => ({ id: h.id, status: h.status, description: h.description, tokenCount: h.tokens, label: h.description, ...(w.old || h.asked === undefined ? {} : { lastRequest: { at: h.asked, model: 'm' } }) }))
        },
      },
      store: {
        get: store('get', k => copy(w.store.get(k))),
        keys: store('get', () => [...w.store.keys()]),
        set: store('set', (k, v) => void w.store.set(k, copy(v))),
        delete: store('set', k => void w.store.delete(k)),
      },
      command: { register: async () => undefined },
      prompt: { fill: async () => undefined },
      ui: { open: async () => void (p.dirty = true), invalidate: async () => void Object.assign(p, { dirty: true, askedDraw: w.real }), resolve: () => ({ Box: 'Box', Text: 'Text', Button: 'Button', Svg: 'Svg' }) },
    }
  }
  function loadPlugin(p) {
    for (const t of p.timers) t.dead = true
    p.timers = []
    p.hooks = {}
    p.screen = undefined
    p.$ = engineOf(p)
    mod.fresh()((name, _match, hook) => {
      p.hooks[name] = hook
      return { catch: () => undefined }
    })
  }
  const raise = (p, name, e) => p.hooks[name](p.$, e, async x => x)
  async function render(p) {
    const out = await raise(p, 'ui.render', { surface: 'desktop', props: { bodyColumns: 45 } })
    p.dirty = false
    p.screen = out.sheet
    p.drawnAt = w.real
    if (out.sheet === undefined) w.errors.push('the pane drew its failure line')
  }
  // Everything the calls so far set going ends, and panes on screen that asked for it are drawn again
  async function settle() {
    for (let i = 0; i < 6; i += 1) {
      await drain()
      const due = w.chats.filter(c => c.proc?.dirty && c.proc.shown)
      if (due.length === 0) break
      for (const c of due) await render(c.proc)
    }
    note()
  }

  // ---- the truth ----
  const realOf = c => Math.min(c.window, 200_000) // the window the app measures a chat against
  const busyHelper = h => h.status === 'running' || h.status === 'pending'
  const stateOf = c => (c.proc !== undefined && (c.proc.turn !== undefined || c.proc.helpers.some(busyHelper) || c.needs !== undefined) ? 'working' : c.rest)
  // A chat that is closed keeps the state it was left in
  function note() {
    for (const c of w.chats) {
      if (c.proc === undefined) continue
      const s = stateOf(c)
      if (s !== c.state) {
        c.was = c.state
        c.state = s
        c.since = w.real
        c.states.push({ state: s, real: w.real })
      }
      const size = c.tokens === undefined ? undefined : Math.round(Math.min(100, (c.tokens / realOf(c)) * 100))
      if (c.sizes.length === 0 || c.sizes[c.sizes.length - 1].size !== size) c.sizes.push({ real: w.real, size })
    }
  }
  const round1 = n => (w.frac ? Math.round(n * 10) / 10 : Math.round(n))
  // A chat that waits on the person, as the app says it to the plugin: every wait is written down with when it began and ended
  const WAITS = [['permission prompt', 'ok'], ['input needed', 'answer'], ['sandbox request', 'ok'], ['goal proposal', 'you']]
  async function waitOn(c, x) {
    const [word, kind] = pick(WAITS, x)
    c.needs = { kind, word, since: w.real }
    c.waits.push(c.needs)
    c.needAt = w.real
    await raise(c.proc, 'session.state', { status: 'waiting', waitingFor: word })
  }
  // The person answered, or the turn was stopped: `status` is what the app says it does now
  async function waitOver(c, status) {
    if (c.needs === undefined) return
    c.needs.until = w.real
    c.needs = undefined
    c.needAt = w.real
    if (c.proc !== undefined && status !== undefined) await raise(c.proc, 'session.state', { status })
  }

  // An answer of the app's server: the account's use goes up, and the process learns its limits
  function answer(p, use, x, helper) {
    const a = w.accounts[p.account]
    const r = { real: w.real, wall: w.wall(), account: p.account, chat: p.chat.id, proc: p, helper: helper !== undefined }
    let over = a.kind === 'api'
    if (a.kind === 'plan') {
      if (a.five === undefined || w.real >= a.five.end) a.five = { used: 0, end: Math.ceil((w.real + 4.5 * HOUR) / (10 * MIN)) * 10 * MIN }
      while (w.real >= a.week.end) {
        a.week = { used: 0, end: a.week.end + 7 * DAY }
        a.log.push({ real: a.week.end - 7 * DAY, used: 0 })
      }
      over = a.five.used >= 100 || a.week.used >= 100
      a.five.used = Math.min(100, a.five.used + use)
      a.week.used = Math.min(100, a.week.used + use / 6)
      a.log.push({ real: w.real, used: a.week.used })
      const jitter = Math.round(x * 900)
      const limit = (kind, box) => ({ kind, percentUsed: round1(box.used) === 100 && box.used < 100 ? (w.frac ? 99.9 : 99) : round1(box.used), resetsAt: new Date(box.end + jitter).toISOString() })
      const leaveOut = w.omits && x > 0.8
      p.limits = [...(leaveOut ? [] : [limit('five_hour', a.five)]), limit('seven_day', a.week)]
      for (const l of p.limits) r[l.kind] = { p: l.percentUsed, end: Date.parse(l.resetsAt) }
      if (a.opus !== undefined) {
        a.opus = Math.min(100, a.opus + use / 3)
        p.limits.push({ kind: 'seven_day_opus', percentUsed: round1(a.opus), resetsAt: new Date(a.week.end).toISOString() })
        r.seven_day_opus = { p: round1(a.opus), end: a.week.end }
      }
      if (a.spend !== undefined) {
        if (over) a.spend = Math.min(100, a.spend + use)
        p.limits.push({ kind: 'spend_limit', percentUsed: round1(a.spend) })
        r.spend_limit = { p: round1(a.spend), end: Infinity }
      }
    } else p.limits = []
    w.given.push(r)
    p.last = r
    if (helper !== undefined) {
      helper.asked = w.wall()
      helper.tokens += 1000 + Math.round(use * 500)
    } else {
      const ttl = over ? '5m' : '1h'
      p.cache = { ttl, expiresAt: w.wall() + (over ? 5 * MIN : HOUR) }
      p.chat.cheapWas = p.chat.cheap
      p.chat.cheapVague = false
      p.chat.cheap = { until: p.cache.expiresAt, real: w.real, ttl: over ? 5 * MIN : HOUR, seen: p }
    }
    p.chat.progress = w.real
    p.chat.progressWall = w.wall()
  }

  function newProc(chat) {
    const p = { chat, account: login, timers: [], limits: [], cache: undefined, helpers: [], turn: undefined, shown: true, dirty: false, born: w.real, last: undefined }
    chat.proc = p
    loadPlugin(p)
    return p
  }
  const newChat = () => {
    w.n += 1
    const c = { id: `c${w.n}`, window: w.n % 3 === 0 ? 1_000_000 : 200_000, tokens: undefined, rest: 'new', state: 'new', was: 'new', since: w.real, states: [], sizes: [], cheap: undefined, progress: w.real, progressWall: w.wall(), bornWall: w.wall(), proc: undefined, cleared: undefined, marked: w.real, needs: undefined, waits: [], needAt: -Infinity }
    w.chats.push(c)
    return c
  }
  const person = p => {
    // A draw at the moment the pane draws itself anyway cannot be told from that one: the break may count from the look before
    const sure = p === undefined || w.real - (p.askedDraw ?? -Infinity) > 2 * SEC
    w.looks.push({ real: w.real, sure })
  }
  const start = async p => {
    await raise(p, 'session.start', { cwd: `C:\\work\\folder-${p.chat.id}` })
    person()
    await settle()
  }
  const kill = p => {
    for (const t of p.timers) t.dead = true
    const c = p.chat
    // A chat cleared and closed before the next look never heard that it was cleared
    for (const k of w.chats) if (k.cleared !== undefined && (w.real - k.cleared < 40 * SEC || w.slept(k.cleared) || Math.max(w.failedAt.get, w.failedAt.set) > k.cleared)) k.unsure = c.unsure = true
    if (Math.max(...Object.values(w.failedAt)) > w.real - 6 * MIN) c.vague = true
    // What it did in its last minutes may not have been marked yet
    c.hasty = w.real - c.progress < 6 * MIN || w.real - w.wokeAt < 40 * SEC
    if (p.blind) c.vague = true
    // So may the state it came to in its last seconds
    if (w.real - c.since < 40 * SEC) c.vague = true
    // When it last became cheap may not have been written yet
    if (c.hasty || Math.max(...Object.values(w.failedAt)) > w.real - 6 * MIN) c.cheapVague = true
    c.lost = p.turn !== undefined // closed in the middle of a turn
    c.state = stateOf(c)
    // A turn cut short was stopped, which shows once the chat is open again
    if (c.state === 'working') c.rest = 'waiting'
    // A chat closed while it waited was in the middle of its work, as one closed in the middle of a turn; it waits on nobody from now
    if (c.needs !== undefined) {
      c.needs.until = w.real
      c.needs.untilAwake = w.awake()
      c.needs.closed = true
      c.needs = undefined
      c.needAt = w.real
    }
    c.proc = undefined
    c.closedAt = w.real
  }

  // A chat closed with the app's goodbye: the plugin hears that the session ends, so what the chat was in the middle of is over
  // for the others at once. Its row then says Stopped from now, and no longer that it waits on the person
  const leave = async p => {
    const c = p.chat
    const failed = { ...w.failedAt }
    // After an update in the middle of a turn the plugin may not know that the turn goes on: then its row said so before, and nothing is new at the end
    const worked = stateOf(c) === 'working' && p.blind !== true
    const asked = c.needs
    await raise(p, 'session.end', { reason: 'other', sessionId: await p.$.session.id(), resume: {} })
    const told = w.failedAt.get === failed.get && w.failedAt.set === failed.set
    kill(p)
    if (!told) return
    if (asked !== undefined) asked.said = true
    if (worked) {
      c.was = c.state
      c.state = 'waiting'
      c.since = w.real
      c.states.push({ state: 'waiting', real: w.real })
    }
  }

  // ---- what can happen ----
  const open = () => w.chats.filter(c => c.proc !== undefined)
  const pick = (list, x) => list[Math.floor(x * list.length)]
  const idle = c => c.proc.turn === undefined
  const act = {
    async open() {
      if (open().length >= 4) return
      await start(newProc(newChat()))
    },
    async reopen(x) {
      const c = pick(w.chats.filter(k => k.proc === undefined && k.cleared === undefined), x)
      if (c === undefined) return
      // After a day nothing is known of it
      if (w.real - Math.max(c.marked, c.since) > 23 * HOUR) c.vague = c.cheapVague = true
      if (w.skewed) c.vague = true
      await start(newProc(c))
    },
    async turn(x) {
      const c = pick(open().filter(idle), x)
      if (c === undefined) return
      w.n += 1
      c.proc.turn = { id: `t${w.n}`, replied: false, asks: false }
      c.progress = w.real
      c.progressWall = w.wall()
      c.marked = w.real
      c.vague = false
      await raise(c.proc, 'turn.start', { turnId: c.proc.turn.id })
    },
    async reply(x, y) {
      const c = pick(open().filter(k => !idle(k)), x)
      if (c === undefined) return
      answer(c.proc, y * y * (w.fast ? 25 : 4), y)
      c.tokens = (c.tokens ?? 15_000) + Math.round(1000 + y * 9000)
      c.proc.turn.replied = true
    },
    // A turn stops at a question or a permission, or the person answers it
    async ask(x, y) {
      const c = pick(open().filter(k => !idle(k) || k.needs !== undefined), x)
      if (c === undefined) return
      if (c.needs === undefined) await waitOn(c, y)
      // A wait that went on past its turn's end leaves the session idle
      else await waitOver(c, idle(c) ? 'idle' : 'busy')
    },
    async end(x, y, z) {
      const c = pick(open().filter(k => !idle(k)), x)
      if (c === undefined) return
      const reason = z < 0.7 ? 'answer' : z < 0.82 ? 'aborted' : z < 0.94 ? 'error' : 'refusal'
      if (reason === 'answer' || reason === 'refusal') {
        answer(c.proc, y * y * (w.fast ? 25 : 4), y)
        c.tokens = (c.tokens ?? 15_000) + Math.round(1000 + y * 9000)
        c.proc.turn.replied = true
      }
      const t = c.proc.turn
      // Most turns do not end while they wait: the person answered first. Now and then a helper's request goes on waiting past the turn's end
      if (!((x * 7) % 1 < 0.25)) await waitOver(c, 'busy')
      c.proc.turn = undefined
      c.rest = { answer: 'done', aborted: 'waiting', refusal: 'waiting', error: 'failed' }[reason]
      c.marked = w.real
      c.vague = c.proc.blind === true
      c.proc.blind = false
      note()
      // While the hooks run the app still calls itself busy
      c.proc.turn = t
      await raise(c.proc, 'turn.complete', { turnId: t.id, reason, answer: '', durationMs: 1, isAborted: reason === 'aborted', ...(t.replied ? { usage: { input_tokens: 1 } } : {}) })
      c.proc.turn = undefined
      if (t.replied) c.proc.turnEnded = w.real
    },
    async helper(x, y) {
      const c = pick(open().filter(k => !idle(k)), x)
      if (c === undefined || c.proc.helpers.length > 4) return
      w.n += 1
      c.proc.helpers.push({ id: `h${w.n}`, status: y < 0.2 ? 'pending' : 'running', description: `task ${w.n}`, tokens: 0, asked: undefined })
      c.progress = w.real
      c.progressWall = w.wall()
    },
    async helperReply(x, y) {
      const h = pick(open().flatMap(c => c.proc.helpers.filter(k => busyHelper(k)).map(k => [c, k])), x)
      if (h === undefined) return
      h[1].status = 'running'
      answer(h[0].proc, y * y * (w.fast ? 25 : 4), y, h[1])
    },
    async helperEnd(x, y) {
      const h = pick(open().flatMap(c => c.proc.helpers.filter(busyHelper).map(k => [c, k])), x)
      if (h === undefined) return
      h[1].status = y < 0.7 ? 'completed' : y < 0.85 ? 'failed' : 'killed'
      h[0].progress = w.real
      h[0].progressWall = w.wall()
    },
    async clear(x) {
      const c = pick(open().filter(k => idle(k) && !k.proc.helpers.some(busyHelper) && k.needs === undefined), x)
      if (c === undefined) return
      const p = c.proc
      c.proc = undefined
      c.cleared = w.real
      const next = newChat()
      next.window = c.window
      next.proc = p
      p.chat = next
      p.cache = undefined
      p.helpers = []
      p.clearedAt = w.real
      p.clears = [...(p.clears ?? []), w.real]
    },
    async model(x) {
      const c = pick(open(), x)
      if (c !== undefined) c.window = c.window === 200_000 ? 1_000_000 : c.window === 1_000_000 && x > 0.5 ? 100_000 : 200_000
    },
    async compact(x, y) {
      const c = pick(open().filter(k => idle(k) && k.tokens !== undefined), x)
      if (c === undefined) return
      answer(c.proc, y, y)
      c.tokens = undefined
    },
    // Most chats are closed with the app's goodbye; the rest are gone with no word, as when the app is killed
    async close(x, y) {
      const c = pick(open(), x)
      if (c === undefined) return
      if (y < 0.7) await leave(c.proc)
      else kill(c.proc)
    },
    async crash() {
      for (const c of open()) kill(c.proc)
    },
    // A new version of the plugin: its code is loaded anew while the app goes on
    async update(x, y) {
      for (const c of y < 0.5 ? open() : [pick(open(), x)]) {
        if (c === undefined) continue
        loadPlugin(c.proc)
        // With no reply since the app opened the chat, and in an older app, nothing tells an update from a chat opened again
        c.proc.blind ||= w.old || c.proc.cache === undefined
        c.proc.loaded = w.real
        if (c.proc.blind && c.state === 'working') c.vague = true
        // Its row may not hold yet the state it came to in its last seconds
        if (w.real - c.since < 40 * SEC) c.vague = true
        if (w.real - Math.max(c.marked, c.since) > 23 * HOUR) c.vague = true
        for (const k of w.chats) if (k.cleared !== undefined && (w.real - k.cleared < 40 * SEC || w.slept(k.cleared) || Math.max(w.failedAt.get, w.failedAt.set) > k.cleared)) k.unsure = true
        // The app says again what the session does to a plugin that was loaded anew, before its start or after it
        const first = (x * 13) % 1 < 0.5
        const again = async () => {
          if (c.needs !== undefined) {
            c.needs.again = w.real
            await raise(c.proc, 'session.state', { status: 'waiting', waitingFor: c.needs.word })
          } else if (c.proc.turn !== undefined) await raise(c.proc, 'session.state', { status: 'busy' })
        }
        if (first) await again()
        await start(c.proc)
        if (!first) {
          await again()
          await settle()
        }
      }
    },
    async sleep(x) {
      sleeps.push(w.real)
      const nap = 2 * MIN + Math.round(x * x * x * 20 * HOUR)
      w.real += nap
      w.asleep += nap
      w.wokeAt = w.real
      // A timer whose time passed while the computer slept goes off soon after
      for (const c of open()) for (const t of c.proc.timers) if (t.due < w.real) t.due = w.real + Math.round(((x * 7919) % 1) * 25 * SEC)
    },
    async clock(x, y) {
      if (!w.clockMoves) return
      const by = Math.round((y < 0.5 ? -1 : 1) * (x < 0.5 ? x * 20 * MIN : x * 4 * HOUR))
      w.skew += by
      w.skewed = true
      w.shiftAt = w.real
      w.back = Math.max(w.back ?? 0, -by)
    },
    async fail(x, y) {
      if (!w.fails) return
      const kind = pick(['usage', 'get', 'set', 'agents'], x)
      w.fail[kind] = w.real + Math.round(y * y * 40 * MIN)
      if (w.real < w.fail[kind]) w.failedAt[kind] = w.real
    },
    async login(x) {
      login = Math.floor(x * w.accounts.length)
      // A chat that is open goes on with the new account from its next answer
      if (x * 10 % 1 < 0.5) for (const c of open()) c.proc.account = login
    },
    // Use on another computer, or a share the app gives back
    async elsewhere(x, y) {
      const a = pick(w.accounts, x)
      if (a.kind !== 'plan' || a.five === undefined || w.real >= a.five.end || w.real >= a.week.end) return
      if (w.gives && y > 0.8) {
        a.week.used = Math.max(0, a.week.used - 10)
        a.gave = true
      } else {
        // Almost full is not full: now and then a share stands right below it
        a.five.used = w.frac && y < 0.08 ? Math.max(a.five.used, 99.5) : Math.min(100, a.five.used + y * 20)
        a.week.used = Math.min(100, a.week.used + y * 4)
      }
      a.log.push({ real: w.real, used: a.week.used })
    },
    async show(x) {
      const c = pick(open(), x)
      if (c === undefined) return
      for (const k of open()) if (x * 10 % 1 < 0.3) k.proc.shown = false
      c.proc.shown = true
      person(c.proc)
      await render(c.proc)
    },
    async command(x) {
      const c = pick(open(), x)
      if (c === undefined) return
      person()
      const out = await raise(c.proc, 'command.run', {})
      c.proc.said = { text: out.text, at: w.real }
    },
    async wait() {},
  }

  // Time goes on: every timer that is due goes off, those at one moment together
  async function pass(ms, seen) {
    const to = w.real + ms
    for (;;) {
      let next = Infinity
      for (const c of open()) for (const t of c.proc.timers) if (!t.dead && t.due < next) next = t.due
      if (next > to) break
      w.real = Math.max(w.real, next)
      for (const c of open()) {
        const p = c.proc
        for (const t of [...p.timers]) {
          if (t.dead || t.due > w.real) continue
          if (t.every === undefined) t.dead = true
          else t.due = w.real + t.every
          t.fn()
        }
        if (p.timers.some(t => t.dead)) p.timers = p.timers.filter(t => !t.dead)
      }
      await settle()
      if (seen() === false) return
    }
    w.real = to
  }

  return {
    w,
    pass,
    async happen(e) {
      await act[e.kind](e.x, e.y, e.z)
      await settle()
    },
    kinds: Object.keys(act),
  }
}
