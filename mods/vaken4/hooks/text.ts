// The /vaken command's answer: the same facts as the pane, as plain lines, built from the same sheet.
import type { Line, Sheet } from './sheet'
import { W } from './words'

const fact = (l: Line): string => `${l.label}: ${l.value} (${l.what})`

export function textOf(s: Sheet): string {
  const out: string[] = []
  out.push(W.groupChat, ...s.chat.map(fact))
  for (const pr of s.presses) out.push(W.textPress(pr.says, pr.fill))
  if (s.limits !== undefined) out.push(W.groupLimits, ...s.limits.map(fact))
  out.push(s.sessions.label)
  for (const l of s.sessions.lines) out.push(l.bad ? l.title : `${l.title}: ${l.right} (${l.what})`)
  if (s.sessions.empty !== undefined) out.push(s.sessions.empty)
  if (s.welcome !== undefined) out.push(`${s.welcome} (${s.welcomeWhat})`)
  return out.join('\n')
}
