// The pane's own store: one small row per session (counts, times and a title, never chat text), the look time and the welcome claim.
import { LOOK_MS, NEED_ALIVE_MS, ROWS_MAX, ROW_KEEP_MS, TITLE_MAX } from './rules'

// The narrow reach shared code gets; the entry file builds it from the engine calls it makes
export type Io = {
  now: () => Promise<number>
  sessionId: () => Promise<string>
  get: (key: string) => Promise<unknown>
  set: (key: string, value: unknown) => Promise<void>
  del: (key: string) => Promise<void>
  keys: () => Promise<string[]>
}

export type RowState = 'new' | 'working' | 'waiting' | 'done' | 'failed'
// What a session waits on the person for: their OK (a permission, a plan), an answer to its question, or something the app does not name
export type Need = 'ok' | 'answer' | 'you'
// cheapUntil: until when the app says a reply is cheap; rest: the state to go back to, while only helpers work;
// needs: the session waits on the person, since needsAt. It is kept beside the state, so a pane of an older version reads the row as Working
export type Row = { id: string; title: string; state: RowState; at: number; since: number; done?: number; total?: number; lastReplyAt?: number; cheapUntil?: number; rest?: RowState; needs?: Need; needsAt?: number }
export type BadRow = { id: string; bad: true }

export const ROW_PREFIX = 'vaken4:s:'  // The key of one session's row, ending in the session's id
export const LOOK_KEY = 'vaken4:look'  // When the pane last looked, for the welcome back
export const BACK_PREFIX = 'vaken4:back:'  // The claims that show one welcome back, each ending in the look time it answers and the claimant's session id
export const OLD_PREFIX = 'cockpit:'  // Every key the old version (3.x) wrote starts like this

const STATES: readonly RowState[] = ['new', 'working', 'waiting', 'done', 'failed']
const NEEDS: readonly Need[] = ['ok', 'answer', 'you']
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const count = (v: unknown): number | undefined => (isNum(v) && v >= 0 ? Math.floor(v) : undefined)

// One stored value to a row, or a mark that it cannot be read
export function parseRow(id: string, raw: unknown): Row | BadRow {
  if (typeof raw !== 'object' || raw === null) return { id, bad: true }
  const r = raw as Record<string, unknown>
  if (typeof r.title !== 'string' || !STATES.includes(r.state as RowState) || !isNum(r.at)) return { id, bad: true }
  const row: Row = { id, title: r.title.slice(0, TITLE_MAX), state: r.state as RowState, at: r.at, since: isNum(r.since) ? r.since : r.at }
  const done = count(r.done)
  const total = count(r.total)
  if (done !== undefined && total !== undefined && total > 0) {
    row.done = Math.min(done, total)
    row.total = total
  }
  if (isNum(r.lastReplyAt)) row.lastReplyAt = r.lastReplyAt
  if (isNum(r.cheapUntil)) row.cheapUntil = r.cheapUntil
  if (STATES.includes(r.rest as RowState)) row.rest = r.rest as RowState
  if (NEEDS.includes(r.needs as Need)) {
    row.needs = r.needs as Need
    row.needsAt = isNum(r.needsAt) ? r.needsAt : r.at
  }
  return row
}

export const isBad = (r: Row | BadRow): r is BadRow => 'bad' in r

// What a session waits on the person for now, and since when. A session that waits writes to its row every few minutes: a row that says
// so and was not written for longer belongs to a session that was closed, which waits on nobody.
// `slept`: how long nothing on this computer ran before this look (it slept), when no session could write: that time does not count.
// A row written at a time that lies ahead is from before the clock was set back: nothing tells how old it is, and a session that still
// waits writes it again at its next look
export function needOf(r: Row | BadRow, now: number, slept = 0): { kind: Need; since: number } | undefined {
  if (isBad(r) || r.needs === undefined || r.state !== 'working' || now - r.at > NEED_ALIVE_MS + slept || r.at > now + LOOK_MS) return undefined
  return { kind: r.needs, since: Math.min(r.needsAt ?? r.at, now) }
}

// The last part of a folder path: a session's name when nothing better is readable
export function titleOf(cwd: string): string {
  const parts = cwd.split(/[\\/]/).filter(p => p !== '')
  return (parts[parts.length - 1] ?? cwd).slice(0, TITLE_MAX)
}

// A row that cannot be deleted now is deleted at a later look; it never keeps the list from being read
const drop = (io: Io, key: string): Promise<void> => io.del(key).catch(() => undefined)

// Every row in the store, bad ones marked. Rows past a day and rows past the cap are deleted here.
export async function loadRows(io: Io, now: number): Promise<Array<Row | BadRow>> {
  const keys = (await io.keys()).filter(k => k.startsWith(ROW_PREFIX))
  const rows: Array<Row | BadRow> = []
  for (const key of keys) {
    const id = key.slice(ROW_PREFIX.length)
    const raw = await io.get(key)
    const row = parseRow(id, raw)
    // A row that cannot be read still goes after a day when its time can be read, so a broken row never stays for good
    const at = isBad(row) ? (typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>).at : undefined) : row.at
    if (isNum(at) && now - at > ROW_KEEP_MS) {
      await drop(io, key)
      continue
    }
    rows.push(row)
  }
  const good = rows.filter((r): r is Row => !isBad(r)).sort((a, b) => b.at - a.at)
  for (const old of good.slice(ROWS_MAX)) await drop(io, ROW_PREFIX + old.id)
  const past = new Set(good.slice(ROWS_MAX).map(r => r.id))
  return rows.filter(r => !past.has(r.id))
}

// `folder` names a row that is not there yet
export async function writeRow(io: Io, id: string, patch: Partial<Omit<Row, 'id'>>, now: number, folder?: string): Promise<Row> {
  const had = parseRow(id, await io.get(ROW_PREFIX + id))
  const base: Row = isBad(had) ? { id, title: folder ?? id.slice(0, TITLE_MAX), state: 'new', at: now, since: now } : had
  const row: Row = { ...base, ...patch, id, at: now }
  for (const key of ['done', 'total', 'lastReplyAt', 'cheapUntil', 'rest', 'needs', 'needsAt'] as const) if (row[key] === undefined) delete row[key]
  if (patch.state !== undefined && patch.state !== base.state) row.since = now
  await io.set(ROW_PREFIX + id, row)
  return row
}

// What this session shows other windows between its replies: "Working" while a turn or helper agents run, and the steps done of the steps it has.
// `cheapUntil`: until when a reply is cheap, for a chat that is closed and opened again.
// Written only when one of them changed, so a quiet look never moves the row's time. `rest` is the state the last turn left, back when the helpers are done.
// `moved`: the session got further since its last mark of progress, so its row's time moves too.
// `needs`: it waits on the person, and since when; a row never keeps a need its session does not have now.
export async function shareRow(io: Io, id: string, live: { working: boolean; turn?: boolean; counts: { done: number; total: number } | undefined; keepCounts?: boolean; moved?: boolean; cheapUntil?: number | undefined; needs?: { kind: Need; at: number } | undefined }, rest: RowState, now: number, folder?: string): Promise<boolean> {
  const stored = parseRow(id, await io.get(ROW_PREFIX + id))
  // A session at work whose row was dropped, after a sleep of more than a day, is listed again; a quiet one is not, since nothing tells since when it is so
  if (isBad(stored) && (!live.working || folder === undefined)) return false
  const had: Row = isBad(stored) ? { id, title: folder as string, state: 'new', at: now, since: now } : stored
  const state: RowState = live.working ? 'working' : had.state === 'working' ? rest : had.state
  const until = live.cheapUntil ?? had.cheapUntil
  const needs = live.working ? live.needs : undefined
  // `keepCounts`: the helpers could not be read, so the count the row has stays as it is
  const counts = live.keepCounts === true ? (had.done !== undefined && had.total !== undefined ? { done: had.done, total: had.total } : undefined) : live.counts
  if (live.moved !== true && state === had.state && counts?.done === had.done && counts?.total === had.total && until === had.cheapUntil && needs?.kind === had.needs && needs?.at === had.needsAt) return false
  await writeRow(io, id, { state, done: counts?.done, total: counts?.total, cheapUntil: until, rest: live.working && live.turn !== true ? rest : undefined, needs: needs?.kind, needsAt: needs?.at }, now, folder)
  return true
}

// The old version's keys go, ours stay. Runs at every start: a chat still open on the old version writes its keys back after an update.
export async function removeOldKeys(io: Io): Promise<number> {
  let n = 0
  for (const key of await io.keys()) {
    if (!key.startsWith(OLD_PREFIX)) continue
    await io.del(key)
    n += 1
  }
  return n
}

export type Welcome = { span: number; since: number; finished: number; failed: number; needs?: number; reset?: boolean }  // needs: sessions that began to wait on the person in the break and still do; reset: the 5-hour limit was low and started again in the break

// What happened since the last look, from the sessions whose state began after it (a row's own time also moves when only its steps change)
export function welcomeOf(rows: ReadonlyArray<Row | BadRow>, lastLook: number, now: number, slept = 0): Welcome {
  const fresh = rows.filter((r): r is Row => !isBad(r) && r.since > lastLook)
  const w: Welcome = {
    span: now - lastLook,
    since: lastLook,
    finished: fresh.filter(r => r.state === 'done').length,
    failed: fresh.filter(r => r.state === 'failed').length,
  }
  const needs = rows.filter(r => (needOf(r, now, slept)?.since ?? -Infinity) > lastLook).length
  if (needs > 0) w.needs = needs
  return w
}

// One window wins the claim for a given break. The store has no compare-and-set, so each window writes a claim of its own (never over another's) and reads every claim for the break: the earliest written wins, ties go to the lower name. Returns true for the winner.
export async function claimWelcome(io: Io, lastLook: number, self: string): Promise<boolean> {
  const head = `${BACK_PREFIX}${lastLook}:`
  const mine = head + self
  if ((await io.get(mine)) === undefined) await io.set(mine, await io.now())
  let best: { at: number; who: string } | undefined
  for (const key of await io.keys()) {
    if (!key.startsWith(head)) continue
    const at = await io.get(key)
    if (typeof at !== 'number' || !Number.isFinite(at)) continue
    const who = key.slice(head.length)
    if (best === undefined || at < best.at || (at === best.at && who < best.who)) best = { at, who }
  }
  return best?.who === self
}

// Claims from breaks long past are not kept
export async function dropOldClaims(io: Io, now: number): Promise<void> {
  for (const key of await io.keys()) {
    if (!key.startsWith(BACK_PREFIX)) continue
    const at = Number(key.slice(BACK_PREFIX.length).split(':')[0])
    if (!Number.isFinite(at) || now - at > ROW_KEEP_MS) await io.del(key)
  }
}
