# The old vaken

Before the small pane there was a big one. From version 1 to 3.7, vaken was mission control for Claude Code: it watched every session, stopped risky commands, kept copies to undo from and told you when something needed you. This page keeps what it was. Back to the [README](../README.md).

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/banner-dark.jpg"><img src="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/banner-light.jpg" alt="The old vaken: a pane full of cards, with a stopped risky command waiting for a yes" width="860"></picture>

The code, the README and all the pictures are in the [`archive/v3` branch](https://github.com/johanmatsgard/vaken/tree/archive/v3). It is no longer updated or supported. Files it wrote on your computer stay until you delete them: [UNINSTALL.md](UNINSTALL.md#leftovers-of-the-old-vaken) lists them.

Below is what it did, with the feature list as it stood at the last release. "Settings", "Needs you" and the other names belong to the old pane. Some pictures are older than the list, so a few things in them came and went along the way.

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/wide-dark.png"><img src="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/wide-light.png" alt="The old pane in its own wide window, with cards in columns" width="860"></picture>

## 🛡️ Safety stop and guards

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/safety-dark.webp"><img src="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/safety-light.webp" alt="The old vaken stops git reset --hard and waits for an OK" width="860"></picture>

One Safety stop (Settings, On by default). It stops a risky step only where Claude Code would run it without asking you: bypass permissions, or an allow rule that approves it. Where Claude Code asks you, it stays out of the way. Seat belt, not a sandbox: it reads the command Claude is about to run, not the scripts or programs that command starts. A program named by a variable, a script written to a file and then run, or code in another language (Python, Node) can pass.

1. Stops a destructive command (bulk delete, forced push, `git reset --hard`, SQL that drops data) before it runs.
2. Stops a step that would read or send a secret, and always keeps a tool result that holds a live key from Claude. It names the kind of secret, never its value.
3. Stops a database migration before it runs.
4. Stops a step that reaches outside: sending, posting, paying, cloud changes, and a merge that skips the checks (`--admin`).
5. "Allow once" lets one stopped step through. "Keep stopped" keeps it stopped.
6. Explains a step that was denied, for 3 minutes.

## 👀 Needs you, in one line

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-needs-dark.webp"><img src="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-needs-light.webp" alt="The Needs you card with a stopped command and a question from another session" width="620"></picture>

Never miss a question.

1. Needs you: the top card lists every question and stopped step from all sessions, and this session's failed checks.
2. `/vaken` answers in the chat what needs you in every session, also from the phone.
3. Names the session that asks, when several run.
4. "Quiet" on another session's row after 20 minutes with no sign; the app's own running flag wins over a stale record.
5. Two sessions in one folder: a warning when they touch the same file.
6. Welcome back: after 15 minutes away, your first message gets a line in the chat (how long you were gone, what the time away cost, your goal, what needs you). A Recap press on Where was I puts the native `/recap` in the chat box; send it for Claude's own summary. Also after a restart and from the phone.
7. Notices are calm: each event once, at most 6 an hour. A choice card in the chat comes at most once per answer, never after Esc, over your typing, after a question from Claude or for the same thing two answers running.

## 📊 Plan limits, cost and saving usage

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-limits-dark.webp"><img src="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-limits-light.webp" alt="The Plan limits card with a forecast" width="620"></picture>

Know before you hit the wall.

1. Your 5-hour and weekly limits, each with a bar and its reset time.
2. "At this pace": says if you will run out before the reset.
3. Your daily share of the week.
4. Live cost and burn per hour.

## 🧠 Context and auto-compacting

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-context-dark.webp"><img src="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-context-light.webp" alt="The This session card with the context bar" width="620"></picture>

Claude Code compacts by itself; vaken keeps what matters.

1. Compact long chats, off until you turn it on: after an answer once the session holds the size you pick (100k, 150k or 200k), never mid-answer, while you type in the terminal, while an agent or a background command runs, while a risky step waits, or twice in 20 minutes. The Desktop app keeps its own box: a message you send during a compaction waits until it ends. With it off, a card in the chat offers Compact now when the chat holds 150k tokens, and again only after a further 100k.
2. vaken's own compactions run the native `/compact` with the facts vaken knows as its text: your goal, changed files, failing checks and a step waiting for you.
3. Checks after every compaction that the summary still names your goal, changed files and failing checks.
4. Context health: instruction files and memory, with their size, and a line naming each instruction file with lines that repeat.

## ✍️ Better prompts and answers

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-prompts-dark.webp"><img src="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-prompts-light.webp" alt="A better prompt, and a repeated ask saved as a skill" width="620"></picture>

Better asks, better answers.

1. Plain mode: short sentences and simple words.

## 🤖 Agents and sessions

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-agents-dark.webp"><img src="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-agents-light.webp" alt="The Agents card with a running helper" width="620"></picture>

Every agent, one list.

1. Every agent in all your sessions: state, time and cost.
2. A helper's own task list on its row ("1 of 2 done · now: Fixing the date format"); open the row for the tasks themselves and its last 5 steps.
3. Flags an agent with no progress for 10 minutes.
4. Other sessions: your turn first, then working, then quiet. Pin the ones you care about.
5. Computer card: room for more helpers first, then memory, swap and heat, read every 3 minutes while the pane is open. The battery shows only when it is low and not plugged in.
6. Same-file overlap warning between sessions.

## 🩺 Looks after itself

Tidy and checked, by itself.

1. Store keeper: clears old notes by itself, and the copies an older vaken's Undo left.
2. Self-test after each start, and health counts of vaken's own failures.

## 🔔 Away and notifications

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-away-dark.webp"><img src="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-away-light.webp" alt="What happened while you were away, and a notification" width="620"></picture>

Walk away. vaken keeps watch.

1. Notifications: a banner when a session needs you.

## 🎨 Native look, views and settings

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/panel-native-dark.jpg"><img src="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/panel-native-light.jpg" alt="The old vaken in light and dark" width="860"></picture>

Looks like it came with the app.

1. Same spacing, type and colours as Claude Code Desktop.
2. Light and dark mode, automatic.
3. Two views: Standard and Custom (your own cards and order).
4. More or Less on each card.
5. Drag cards to arrange them.
6. Columns fit a wide screen by themselves.
7. Reduced motion follows your system.
8. Two setup questions the first time: whether to stop risky steps when Claude Code would not ask, and whether to compact long chats by itself. Skip takes the recommended answers.
9. Help pages with search, and "What is this?" on every line.
10. `/vaken-explain` says what any card or line means.
11. Keyboard keys for the pane.
12. New installs start small: in Standard, Memory and notes and Agents appear when they have something to say.

## 🧪 Proof and undo

From earlier versions: it asked Claude to check its claims when "done" had no check behind it, stopped a step that kept failing, and could put back the files Claude had changed.

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-proof-dark.webp"><img src="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-proof-light.webp" alt="Claude said done with no check behind it, and a step that keeps failing was stopped" width="620"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-undo-dark.webp"><img src="https://raw.githubusercontent.com/johanmatsgard/vaken/archive/v3/docs/pictures/tile-undo-light.webp" alt="Three files restored, and a named checkpoint" width="620"></picture>

## 🔒 Privacy

Your data stays yours.

1. No server, no telemetry and no network requests of its own. Nothing goes to the authors.
2. Data stays on your computer.
3. Secrets are masked, never stored.
4. Counts and short codes, not your words, for loops, relays and denied steps.
5. Never writes your settings.json or permission rules.
