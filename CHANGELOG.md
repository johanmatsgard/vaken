# Changelog

## 4.2.1

A new start. vaken is now a small read-only side pane: it reads and shows, and never acts.

What it shows:

- This chat: how full it is, about how many replies are left before it is compacted, and how long a reply stays cheap. A helper agent with no progress for 10 minutes gets one line. A button drafts a compact command, a plan request or a handoff request in the chat box; you send it yourself.
- Plan usage limits: the 5-hour and weekly limits under the app's own names, with the reset time when you point at one, a run-out guess when you use them fast, and the age of a figure older than 5 minutes.
- Sessions: a session that waits on you (a permission, a plan to approve, a question) says "Needs you 3m", in amber and first. Then every other session's state, stopped and failed ones next and with how long. A working session that has not changed for 20 minutes says "Stuck? 20m". Press a row to read what its words mean.
- Welcome back: what needs you, what finished and what failed while you were away.
- `/vaken`: the same facts as text, with the reasons behind each guess.

Each group's heading is drawn like the app's own settings rows, with a small arrow after its name and a short summary on the right when closed. A press on the heading opens or closes the group, a group that needs a look too; closed, it says what waits in your other sessions ("1 needs you · 1 failed"), and it opens again by itself when something new needs one. A session row opens from its arrow and its empty middle too, not from its name alone. Only what you can press lights up under the pointer: a heading (as the headings in the app's sidebar, its arrow brighter too) or a session does, a plain figure does not, but a limit shows its reset time there.

What changed from the old vaken:

- Gone: the safety stop, the answer and allow buttons of Needs you, stopped steps, away mode, undo copies, agent set-up, memory and notes, the done check, Settings and the views. The plugin directory accepts only plugins that read and show.
- vaken never writes a file, runs a program, uses the network, sends a message or asks Claude to do anything.
- It stores one small row per session and a short history of usage percentages, each deleted after a day, and two kinds of small marks for the welcome back. It never stores chat text.
- To update: `claude plugin marketplace update vaken`, then `claude plugin update vaken@vaken`, then a new session. Each start removes the old version's store keys. Files the old version wrote stay until you delete them: docs/UNINSTALL.md lists them.
- The old feature list is in docs/old-vaken.md, and the old code in the `archive/v3` branch.

## Older versions

The changes up to 1.170.0, the last public version before this one, are in the CHANGELOG of the `archive/v3` branch. [docs/old-vaken.md](docs/old-vaken.md) lists what the old version did.
