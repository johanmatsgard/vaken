# vaken

vaken is a small side pane for the Claude Code desktop app (macOS and Windows 11). It shows how full this chat is, your plan limits and your other sessions, and it says when one of them needs you. It only reads and shows. It does not work in claude.ai chat, in Cowork or in the terminal program alone, where the `/vaken` command gives the same facts as text.

Not affiliated with Anthropic.

## What vaken reads, shows and never does

### Reads

- Your usage figures from Claude Code: the chat's size, the 5-hour and weekly limits with their reset times, any other limit the app reports, and until when a reply to this chat is cheap.
- A short row of its own for each session: its id, the folder name, a state word, whether it waits on you and for which kind of thing (your OK, an answer, or a kind the app does not name), counts, and times. Never any chat text.
- What the app says the session is doing: working, waiting on you or idle. vaken takes only the waiting from it, and the kind of thing it waits for: a permission, a plan to approve or a question. It never reads the question or the command.
- This chat's helper agents: how many there are, how many are done, whether the others are getting further, and their short task names. One that may be stuck is named (at most the first 40 characters, never in vaken's store). Other windows can then show "Working" and "3/5", three of five helpers done. It does not read the chat's task list.
- The computer's clock and time zone. Times are in 24-hour form.

### Shows

- This chat (with one line, "Helper stuck? 12m", for a helper agent with no progress for 10 minutes or more), Plan usage limits (Current session, which is the 5-hour limit, Weekly limits, a model's own week when it matters, and Extra usage when the app reports it), Sessions (your other ones; one that waits on you says "Needs you 3m", in amber and first in the list; a Working one unchanged for 20 minutes says "Stuck? 35m"), and a welcome back after a break.
- With the pointer on a row: when a limit resets, the chat's size in tokens, and that a cheap reply saves your plan limit. A pressed session row says what its words mean: one that needs you says whether it waits for your OK or has a question. A narrow pane uses shorter words for the same figure.
- If vaken cannot read the figures, the last ones stay and say how old they are once they are more than 30 seconds old, on the closed lines too. The app gives new limit figures only with a reply. One it last gave more than 5 minutes ago says its age, on its row ("41% · 12 min ago") and on the closed group's line ("40% · 3h ago"), and its run-out is left out until a newer figure comes. When vaken cannot tell how old a limit figure is, it says "may be old" ("old?" on the closed line). A limit that was reached stays "Limit reached" until its reset time. After a limit has reset, its row says when ("Was reset 11:30") until a session gets a new figure. Before a chat's first reply it can show the newest limit figure another chat on this computer got, with its age; if you have just switched account, that can be the other account's until the first reply. With no figure at all it says "Not reported", never 0. A guess is marked "~" or "about", with what it is based on written out in `/vaken`.
- Three buttons (Draft a compact command, Draft a plan request, Draft a handoff request) that add a line to the chat box only when you press them, after anything you typed. You send it yourself.
- The same facts as text when you type `/vaken`. The text is marked for you alone, so the app does not send it to Claude. One exception: typed while Claude is working, it is sent along with the rest of the chat.

### Never does

- It never sends a message for you and never presses Enter for you.
- It never shows a pop-up or a notification, and it never plays a sound.
- It never writes a file, runs a program or contacts the network. It has no server and no telemetry. The one web address in its code is the SVG namespace (`http://www.w3.org/2000/svg`) that every drawing must carry; nothing is ever fetched from it or sent to it.
- It never reads a key, a token or a password. In its code `token` is the unit a chat's size is counted in, as the app reports it, and `key` is the app's own name for what tells two drawn elements apart.
- It never reads or keeps the messages of your chats.
- It never asks Claude to do anything and never allows or blocks a step.
- It never changes a setting of yours.

Its only store is one small row per session in vaken's own store: the session's id, a state word, whether it waits on you, counts, times and the folder name. Rows older than a day are deleted, so a chat you closed stays in the list for up to a day, in the state it was left in. A chat you cleared with `/clear` leaves it at the next look. One more key, `vaken4:use`, holds a short usage history for the forecast: at most 96 readings of the two limit percentages, the time and when the week and the 5-hour limit reset (to the nearest 1 minute), one every five minutes, dropped after a day. Sessions share it: one with no new reply shows the newest reading with the same weekly reset time (two reset times within 5 minutes count as the same), which keeps two accounts apart. A chat that has no weekly reset time yet cannot tell them apart when the history holds only one account. A chat that had a reply and got no limits, as with an API key, shows none. vaken sends nothing off your computer. A break's welcome back also writes one small claim per window, dropped after a day, so only one window shows it. One key, `vaken4:look`, holds when a pane was last looked at. Each session keeps its own timer and its own last look in memory.

## The calls vaken makes

The reads of the limits, the store and the helper agents are one "look". Besides the times below, a look is made when the pane is drawn or `/vaken` is typed and the last one is more than a minute old, right after `/clear`, and when the app says the session starts or stops waiting on you.

- `$.session.usage()`: the limits, the chat size and until when a reply is cheap. At session start, then every 30 seconds, and once at the end of each turn. At most every 5 minutes, and at once when the model's own window changed, it asks with `{ breakdown: 'summary' }` instead, only to learn the window the app measures this chat against (the app's own Context figure) and the size at which it compacts on its own; the rest of the breakdown is not kept. When the app gives no such summary, it asks again at the next look.
- `$.session.id()`: names this session's own row, at start, at each look, at the start and the end of each turn, when the app says what the session is doing, when the pane is drawn and when you type `/vaken`.
- `$.store`: one row per session (get, set, keys and delete), in vaken's own store only. Every 30 seconds, at the start of a session, at the start and end of a turn, when the session starts or stops waiting on you, and when you look at or press the pane. A session also writes its own "Working" state (from the start of a turn, marked again at most every 5 minutes while it goes on) and how many of its helpers are done ("3/5") to its row, so other windows can show them. The row also holds until when a reply is cheap, for a chat that is closed and opened again. While a session waits on you its row says so and since when, and is written again every 2 minutes, so the other windows see that it still waits; a row that says so and was not written for 5 minutes reads as Working again.
- `$.clock`: the time now, the 30-second look (`every`) and one short wait to space redraws (`after`), so the pane redraws at most ten times a second (a press redraws at once). A break of 30 minutes or more earns a welcome back. A limit forecast further off than a week is not shown.
- `$.ui`: draws the pane (`invalidate`, then `resolve` with the drawing), and only when its words changed. It also opens the pane (`open`, with `closeOnEscape: true`) when a session starts.
- `$.agent.list()`: this chat's helper agents: how many are done, whether the others are getting further, when each last got an answer, and their task names. At session start, then every 30 seconds, and once at the end of each turn.
- `$.prompt.fill()`: only when you press a ready-made ask. With `mode: 'append'`, it adds the ask after anything typed in the chat box and sends nothing. The same ask pressed again within 2 seconds (a double click) is added once.
- `$.command.register`: adds the `/vaken` command at each session start, with `name: 'vaken'` and `immediate: true`.

It also listens for the start of a session, the start of a turn (to write "Working"; it never reads your message), the end of a turn (to write how it ended, Done, Stopped or Failed, and the time of the last reply), the app's word for what the session is doing (`session.state`, to write that it waits on you, and that it no longer does), the end of a session (to write that what it was in the middle of was stopped, so no other window goes on saying that it works or waits on you), the typed `/vaken` command, and the pane's own drawing request. It passes the session's start and end, the turn's start and end and the app's word on unchanged, and answers only its own command and its own pane.

## Known limits

- vaken needs Claude Code 2.1.335 or newer (the desktop app from December 2026), and its plugin file says so, so an older app leaves it off. An app that does not know the event "Needs you" is heard by (2.1.302 does not) cannot load vaken at all.
- Another window shows "Needs you" at its next look, up to 30 seconds after the chat began to wait, and stops showing it as soon after you answered.
- A chat that is closed or archived while it works or waits on you says "Stopped" from then on; the other windows show it at their next look. Only when the app is killed or crashes, with no time to say so, can its row go on saying "Needs you" for up to 5 minutes, and "Working" until it reads as stuck. After vaken is loaded anew in the middle of a wait (an update), the time beside "Needs you" counts from then; if the app does not say the wait again, the row shows it only at the session's next change. A chat opened right after the computer woke from sleep may leave a session that waited through the sleep out of its welcome back; the list shows it within half a minute.
- The app tells of one state for each of its processes. In the desktop app each chat reported its own in every test; where an app runs several chats in one process, a chat's wait can be hidden while another works.
- A session that waits for more than a day keeps saying so only while its app stays open.
- A dialog you opened yourself in a chat is not a wait. A kind of wait the app gives no name vaken knows says "It waits for you".
- If the computer's clock is set back, a figure can say it is newer than it is until the clock has passed the old time again.
- An app that is killed, or a computer that goes to sleep, within half a minute of a change can keep the state from before it in the list. A chat cleared right before that can stay listed for up to a day.
- Two accounts whose weekly limits reset at the same time of the week cannot be told apart.
- A limit can read one point lower than Settings, Usage. The app gives a plugin a whole percent, rounded down, and its own page rounds to the nearest: 78.6% is 78% in vaken and 79% in Settings until it passes 79.
- An older version of the app does not say until when a reply is cheap, so there it is an estimate. With such an app, and in a chat with no reply yet since it was opened, an update of vaken in the middle of a turn shows "Stopped" until the turn ends.

## Update from 3.7.0

Each start removes the old version's keys from the store, if there are any.

## Support

Questions and problems: https://github.com/johanmatsgard/vaken/issues

## License

MIT
