# Privacy

vaken is a small side pane for the Claude Code desktop app (macOS and Windows 11). It runs on your computer, inside Claude Code. It has no server and no telemetry, and it sends nothing to its authors or to anyone else.

## What it reads

- Your usage figures from Claude Code: how full this chat is, the 5-hour and weekly limits with their reset times, any other limit the app reports, and until when a reply to this chat is cheap.
- This chat's helper agents: how many there are, how many are done, whether the others are getting further, and their short task names. One that may be stuck is named in the pane (at most the first 40 characters, never in vaken's store). To see whether a helper gets further it also reads how many tokens it has used, when it last got an answer and how long its progress line is.
- When a turn of this chat starts and ends, how it ended, and whether a reply came. It does not read what you wrote.
- The app's word for what the session is doing (working, waiting on you, idle), and for a wait its kind: a permission, a plan to approve or a question. It never reads the question, the plan or the command.
- That the session ends (its chat is closed or archived, or the app quits), so its row can stop saying that it works or waits on you.
- The session's id and the folder it started in. Only the folder's name is kept.
- The computer's clock and time zone.

It never reads the messages of your chats or your files, and it changes no setting.

## What it stores

Everything vaken stores is in its own part of the Claude Code plugin store, on this computer. It writes no files.

| What | What is in it | How long it stays |
|---|---|---|
| One row per session | The session's id (also in the row's key), the folder name, a state word (such as Stopped or Working), whether the session waits on you and for which kind of thing (your OK, an answer, or a kind the app does not name), how many helper agents are done, and times, such as the last reply, since when it waits and until when a reply is cheap. Never any chat text. | Deleted a day after its last change while vaken runs, or soon after `/clear`. At most 50 readable rows are kept, and a folder name is cut at 60 characters. |
| `vaken4:use` | A short usage history for the run-out guess and for sessions with no new reply: the two limit percentages, the time and when the week and the 5-hour limit reset (the week's reset time keeps two accounts on one computer apart), at most one reading every 5 minutes for each account and at most 96 in all. | Each reading is dropped after a day. |
| A welcome-back claim | One small mark per window, keyed by the session's id and a time, so only one window shows the welcome back after a break. | Dropped after a day, at the next look at the pane. |
| `vaken4:look` | One time: when a pane was last looked at, for the welcome back. | Overwritten at each look. Stays until removed with the plugin store. |

Each session also keeps a little in memory, never on disk: its timer, its last look, the latest figures it read, how far each helper agent got, and until the next look the task name of a helper that may be stuck. It goes when the app quits. While the app stays open, what is kept for a session with no activity for a day is dropped the next time another session starts its look. The names of the folders sessions started in stay in memory until the app quits.

## What it sends

vaken itself sends nothing. It makes no network requests and runs no programs, and it asks Claude for nothing.

What `/vaken` prints (the figures, the folder names of your sessions, the task name of a helper that may be stuck) stays in that chat, as any command's answer does. It is marked for you alone, so the app does not send it to Claude. One exception: if you type `/vaken` while Claude is working, the app sends that text to Claude with the rest of the chat.

Three ready-made asks (compact, plan first, handoff) put a line of text in the chat box, and only when you press one. It goes after anything you had typed, never over it. You read it and send it yourself, or delete it.

## Coming from the old vaken

Each start removes the old version's keys (those that start with `cockpit:`) from the store, if there are any.

The old version also wrote a few files that this one cannot remove, because it never writes or deletes files. If you used the old version, you may delete these by hand:

- the folder `~/.claude/cockpit/` (on Windows `%USERPROFILE%\.claude\cockpit`);
- the agent files `vaken-*.md` in a project's `.claude/agents/` folder or in `~/.claude/agents/`;
- the block between `<!-- cockpit:begin -->` and `<!-- cockpit:end -->` in a project's `CLAUDE.md`;
- the files `.claude/cockpit-packet.md`, `.claude/cockpit-decisions*.md`, `.claude/cockpit-audit*.md` and the folder `.claude/cockpit-eyes/` in a project.

[UNINSTALL.md](docs/UNINSTALL.md) has the full list, with commands for the data folder.

## Removing what it stored

Uninstall the plugin (`claude plugin uninstall vaken@vaken`). While it runs, vaken deletes its own rows a day after their last change. Once it is uninstalled it no longer runs, so the last few rows and the keys above (session ids, folder names, state words, counts, usage percentages and times, no chat text) stay in the plugin store on this computer.

## Questions

Open an issue: https://github.com/johanmatsgard/vaken/issues
