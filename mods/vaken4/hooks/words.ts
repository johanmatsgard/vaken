// Every word the pane shows, in one table. Each name starts with the row or press it belongs to (W2 to W14, P2 to P5, S for a state).
import { tokenWords } from './format'

export const W = {
  // Group labels
  groupChat: 'This chat',
  groupLimits: 'Plan usage limits',
  groupSessions: (n: number): string => `Sessions ${n}`,
  // When vaken's own store could not be read the heading gives no count, since 0 would be a guess
  groupSessionsUnread: 'Sessions',
  // A quiet group folds to its heading, and this sits at its right: all is well, and the one figure worth a glance
  foldQuiet: 'All quiet',
  // A folded group is quiet by being folded, so a figure stands alone: the narrowest pane keeps the reset time
  foldChat: (p: number): string => `${p}% full`,
  // A folded limits line is the share of the tightest limit alone: with its reset time it was cut beside the heading in the narrowest
  // pane; the open row has the reset on hover. It says used, or what is left once the limit runs low, as the open row does. A limit
  // other than the 5-hour one is named, since its share alone would be read as the 5-hour one's
  foldUsed: (name: string, p: number): string => `${name === '' ? '' : `${name}: `}${p}% used`,
  foldLeft: (name: string, left: number): string => `${name === '' ? '' : `${name}: `}${left}% left`,
  foldWeek: 'Week',
  // An old figure on the closed line is said as its open row says it: 40% · 3h ago. The share stands alone, whatever limit it is of:
  // with the limit's name or the word used before the age the narrowest pane cut it, and a bare 3h was read as time left
  foldOld: (p: number): string => `${p}%`,
  // The age itself (a hard space, so the two never part)
  foldAge: (age: string): string => `\u00a0· ${age} ago`,
  foldAgeUnknown: '\u00a0· old?',
  foldNone: 'None yet',
  foldSessions: (n: number): string => `${n} working`,
  // The person may close a group that needs them: its line then says what waits, never All quiet
  // A session that waits on the person comes before every other count
  foldNeeds: (n: number): string => `${n} ${n === 1 ? 'needs' : 'need'} you`,
  foldFailed: (n: number): string => `${n} failed`,
  foldStopped: (n: number): string => `${n} stopped`,
  foldStill: (n: number): string => `${n} stuck?`,
  foldJoin: ' · ',
  // W2 chat size
  w2Label: 'Chat size',
  w2Full: (p: number): string => `${p}% full`,
  w2Near: (p: number): string => `${p}% full · long chat`,
  // Few replies left before the app compacts on its own, at the pace of the last few; "~" marks it as an estimate
  // "full" gives way to "left" so the line stays whole in the narrowest pane; the bar still shows how full
  w2Replies: (p: number, n: number): string => `${p}% · ~${n} ${n === 1 ? 'reply' : 'replies'} left`,
  // On hover, in the place of the figure: the size itself
  w2Size: (tokens: number, window: number): string => `${tokenWords(tokens)} of ${tokenWords(window)}`,
  w2What: 'How full this chat is. Near the top, answers get slower and use more of your limit: compact. Replies left is how many more, at the pace of the last few, before the app compacts on its own.',
  // A helper agent of this chat that has shown no progress for a while: the label carries how long, the value its task and how many more
  helperLabel: (span: string): string => `Helper stuck? ${span}`,
  // The task name is cut to what the pane has room for; the ellipsis marks the cut
  helperValue: (task: string, more: number, most: number): string => `${task === '' ? 'no name' : task.length > most ? `${task.slice(0, most - 1).trimEnd()}…` : task}${more > 0 ? ` +${more}` : ''}`,
  helperWhat: "A helper agent of this chat is still running but has shown no sign of progress for a while. It may be on a long step, or stuck. The task name is never in vaken's own store.",
  // W3 cheap to reply
  w3Label: 'Cheap to reply',
  w3Left: (m: number): string => `about ${m} min left`,
  w3Unknown: 'starts after a reply',
  // The chat has had replies, but vaken did not see the last one
  w3Used: 'known after a reply',
  w3Cold: 'Full cost now',
  // On hover: the cost is of the plan limit, not money
  w3Less: 'Saves your limit',
  w3More: 'Uses more limit',
  w3What: 'After each reply Claude keeps this chat ready for a while. A reply in that time costs less of your limit; after it, the whole chat is read again at full cost. The time is the one the app gives; with none it is an estimate: about an hour on a plan, 5 minutes with an API key. vaken cannot see the cloud, so there an estimate may be too long.',
  // W4 to W6 plan limits: the app's own names (Settings, Usage)
  w4Label: 'Current session',
  w5Label: 'Weekly limits',
  // Week, not Weekly: one letter pair more and the longest reset time on hover would touch the name in the narrowest pane
  w6Label: (model: string): string => `Week (${model})`,
  w4What: 'Share of your 5-hour limit used.',
  w5What: 'Share of your weekly limit used.',
  w6What: 'A weekly limit for this one model, as Settings shows it.',
  used: (p: number): string => `${p}% used`,
  // A warning row says what is left, as the folded line does: "86% used · low" set a high figure beside "low", and "running low"
  // did not fit the narrowest pane (287 pt); never "0% left" before the limit is reached
  low: (p: number): string => `Only ${Math.max(1, 100 - Math.round(p))}% left`,
  reached: (t: string): string => `Limit reached · resets ${t}`,
  // Said alone where the pane has no room for the reset time too; the row says that on hover
  reachedShort: 'Limit reached',
  resets: (t: string): string => `Resets ${t}`,
  // The window ended and no session has a figure of the new one yet: when it started again, never the old share
  wasReset: (t: string): string => `Was reset ${t}`,
  // The same in a narrow pane
  wasResetShort: (t: string): string => `Reset ${t}`,
  // W4 when the app left the 5-hour figure out: the last one it gave in the window, with its age
  w4Old: (p: number, age: string): string => `${p}% · ${age} ago`,
  // A figure nothing can date: it is never shown as a new one
  w4Unknown: (p: number): string => `${p}% · may be old`,
  w4UnknownShort: (p: number): string => `${p}% · old?`,
  // W12 and W13 run-outs: no row of their own, they join their limit's value, marked "~" as an estimate, only with enough recent use.
  // A run-out today is a clock time (the 5-hour one always is), a week's on another day is the day and its part. A narrow pane says the
  // day alone, and the narrowest the run-out alone: the bar under the row still shows the share
  out: (p: number, when: string): string => `${p}% · runs out ~${when}`,
  outAlone: (when: string): string => `Runs out ~${when}`,
  dayAndPart: (day: string, part: string): string => `${day} ${part}`,
  // A week's run-out after midnight but before morning: tonight, as a person says it
  tonight: 'tonight',
  w12What: '"Runs out" is when the 5-hour limit runs out if you keep up the pace of the last stretch. An estimate from recent readings, not a promise.',
  w13What: '"Runs out" is when the weekly limit runs out if you keep up the pace of this week so far, worked out as the app does and said as a day and its part. An estimate, not a promise.',
  // What an estimate stands on, in /vaken
  forecastBasis: (span: string, readings: number): string => `Last ${span}, ${readings} readings`,
  forecastWeekBasis: (span: string): string => `Pace of the last ${span}`,
  // W7 usage credits
  w7Label: 'Extra usage',
  w7Short: 'Extra',
  w7What: 'Credit you can spend once a limit is reached.',
  // W8 and W9 sessions
  w8Untitled: 'Session',
  // A row writes its helper agents as the Changes pane writes its checks (1/10): done of all; the description keeps the words
  w8Count: (done: number, total: number): string => `${done}/${total}`,
  w8CountWords: (done: number, total: number): string => `${done} of ${total} helper ${total === 1 ? 'agent' : 'agents'} done`,
  w8What: 'Another session: its progress and state. Open it from the sidebar. Updated when that session starts or ends a turn, or starts or stops waiting on you.',
  w8Hover: (t: string): string => `Updated ${t}`,
  w8For: (state: string, span: string): string => `${state} ${span}`,
  // A working session whose row has not changed for a long while: how long it has been quiet, in the place of its state word.
  // With helper agents counted the count stays and the quiet time follows it. Never "Quiet": a calm group says All quiet, and this one needs a look
  w8Quiet: (span: string): string => `Stuck? ${span}`,
  w8QuietCount: (count: string, span: string): string => `${count} · Stuck? ${span}`,
  w8QuietWhat: 'It shows as working but has not changed for a while. It may be on a long step, or stuck: look at it',
  // An opened row: what its short words mean, and what to do
  w8Note: (said: string): string => `${said}. Open it from the sidebar.`,
  w8NoteStopped: 'You stopped it, or it ended without an answer',
  // A session that waits on the person: what it waits for, as far as the app says
  w8NoteOk: 'It waits for your OK before it goes on',
  w8NoteAnswer: 'It has a question for you',
  w8NoteYou: 'It waits for you',
  w8NeedsWhat: 'It cannot go on until you answer it',
  w8NoteStuck: (t: string): string => `Nothing new since ${t}: a long step, or stuck`,
  w8NoteSince: (t: string): string => `Last change ${t}`,
  w8Empty: 'No other sessions yet',
  // The store could not be read: the list is unknown, so it never says there are none
  w8Unread: 'Could not read the list',
  // W10 show more
  w10More: 'Show more',
  w10Less: 'Show less',
  // W11 welcome back
  w11Back: (span: string, since: string, parts: string): string => `Back after ${span} (since ${since}): ${parts}`,
  w11Nothing: 'nothing new',
  // A count and its word are held together by a no-break space, so a wrapped welcome line never leaves "1" alone at a line's end
  w11Finished: (n: number): string => `${n}\u00a0done`,
  w11Failed: (n: number): string => `${n}\u00a0failed`,
  w11Needs: (n: number): string => `${n}\u00a0${n === 1 ? 'needs' : 'need'} you`,
  // The 5-hour limit was running low when you left and started again while you were away
  w11Reset: 'session limit reset',
  w11What: 'What happened while you were away, with clock times, and whether the 5-hour limit started again. Shown once.',
  // The age a hover answer ends with: how old the figures it explains are
  readFresh: 'Read at most 30 seconds ago.',
  readStale: (age: string): string => `Read ${age} ago.`,
  // The same for a limit figure, which is as old as the reply the app gave it with
  givenFresh: 'The app gave it at most 5 minutes ago.',
  givenUnknown: 'vaken did not see the reply it came with, so its age is not known.',
  givenKept: (age: string): string => `A chat on this computer got it ${age} ago, with a reply.`,
  givenOld: (age: string): string => `The app gave it ${age} ago, with a reply.`,
  // States and shared words
  // A span of a day or more, before its hours: 1 day, 4 days
  days: (d: number): string => `${d} ${d === 1 ? 'day' : 'days'}`,
  notReported: 'Not reported',
  stale: (base: string, age: string): string => `${base} · ${age} ago`,
  failedPart: 'Could not draw this part',
  // /vaken when a read failed: a plain line, never an error, and what to do
  commandFailed: 'Could not read the figures. Try /vaken again.',
  // Marks, for the screen reader
  markNew: 'New',
  markWorking: 'Working',
  // A turn that ended without an answer, or that the person stopped
  markWaiting: 'Stopped',
  markDone: 'Done',
  // A turn that waits on the person: a permission, a plan to approve or a question
  markNeeds: 'Needs you',
  markFailed: 'Failed',
  // Presses P2 to P5: the button, its accessible name, the reason a reader without the pane hears, and what it puts in the box.
  // The button's own words say that it only drafts, so the pane draws it alone: the amber chat row above already says why
  p2Button: 'Draft a compact command',
  p2Name: 'Put the compact command in the chat box',
  p2Says: 'Long chat: compact it',
  p2Fill: '/compact keep: goal, changed files, open steps',
  p3Button: 'Draft a plan request',
  p3Name: 'Put a plan request in the chat box',
  // Short enough to stay whole beside its press in the narrowest pane
  p3Says: 'New chat: plan the work',
  p3Fill: 'Plan first, then build: list the steps, name the files you will change and what could go wrong. Wait for my yes before you edit anything.',
  p5Button: 'Draft a handoff request',
  p5Name: 'Put a handoff request in the chat box',
  p5Says: 'Long chat: start fresh',
  p5Fill: 'Write a handoff note: what we set out to do, what is done, what is left, the files that changed and the next step. Keep it under 20 lines.',
  textPress: (says: string, fill: string): string => `${says}. To do it, send: ${fill}`,
  // Drawing descriptions
  altChevronOpen: 'Open, press the row to close',
  altChevronClosed: 'Closed, press the row to open',
  // A quiet group's heading press is blanks (the app draws a press's name), so its arrow's unseen word says what a press does
  altFoldOpen: 'Open, press the heading to fold',
  altFoldClosed: 'Folded, press the heading to open',
  altBar: (p: number): string => `${p} percent`,
  // The /vaken command
  commandDescription: 'Show what the vaken pane shows, as text',
} as const
