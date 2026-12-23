<div align="center">

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/pictures/banner-dark.webp"><img src="docs/pictures/banner-light.webp" alt="vaken, a side pane for Claude Code Desktop"></picture>

# vaken

**A small side pane for Claude Code Desktop: which chat needs you, how full this one is, and your plan limits, at a glance.**

Free and open source (MIT) · Read-only · No server, no telemetry · macOS and Windows 11 · Light and dark

[Install](#install) · [What it shows](#what-it-shows) · [What it never does](#what-it-never-does) · [Coming from the old vaken](#coming-from-the-old-vaken) · [FAQ](#faq)

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/pictures/film-dark.webp"><img src="docs/pictures/film-light.webp" alt="An afternoon in fast motion: the pane is folded while four sessions work, opens when one of them needs you, folds again when it is back at work, then opens for a 5-hour limit that will run out and a chat that is nearly full"></picture>

<sub>An afternoon in 18 seconds, with sample sessions.</sub>

</div>

## Install

```
claude plugin marketplace add johanmatsgard/vaken
claude plugin install vaken@vaken
```

Then open a new session. The pane opens beside the chat by itself, and `/vaken` gives the same facts as text.

vaken works in the Claude Code desktop app, version 2.1.335 or newer (December 2026). It does not work in claude.ai chat or in Cowork. In the terminal program alone there is no pane, but `/vaken` still answers.

## What it shows

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/pictures/tour-dark.webp"><img src="docs/pictures/tour-light.webp" alt="Three questions the pane answers: how full is this chat, will the limits last, and which chat needs me"></picture>

**This chat.** How full it is, and about how many replies are left before the app compacts it. A helper agent that has shown no progress for 10 minutes gets one line ("Helper stuck? 12m"). Whether a reply is still cheap: Claude Code keeps a recent chat warm for a while, and vaken says about how many minutes of that are left, or that it will know after a reply. When the chat is big, a button drafts a compact command or a handoff request for a fresh chat; in a new chat, it drafts a plan request. The draft lands in the chat box. You read it and send it yourself.

**Plan usage limits.** Your 5-hour limit and your weekly limit, under the app's own names: Current session and Weekly limits. Point at one to see when it resets. When you use them fast, a guess of when you run out ("runs out ~10:41"). A figure the app gave more than 5 minutes ago says how old it is, on the closed group's line too ("40% · 3h ago").

**Sessions.** A session that waits on you says "Needs you 3m", in amber and first in the list: it asked for a permission, wants a plan approved or has a question. Press the row to read which. Then every other session's state (Working, with how many of its helper agents are done, Done, Failed, New, or Stopped when you stopped its last turn or it ended without an answer), and for how long when it is stopped or failed. A Working session that has not changed for 20 minutes says "Stuck? 35m": it may be on a long step. vaken never reads the question or the command, only that the app says the session waits. Stopped and failed sessions come next. A chat you closed stays in the list for up to a day.

**Welcome back.** After a break, what needs you, what finished and what failed while you were away.

**`/vaken`.** The same facts as text, with the reasons behind each guess.

The pane stays folded when nothing needs a look, and opens a group only when something inside it does. It is drawn with the app's own sizes, fonts and colours, to look like part of Claude Code.

<img src="docs/pictures/light-dark.webp" alt="The same pane in light and dark">

## What it never does

- It never sends a message and never presses Enter for you.
- It never shows a pop-up or a notification, and never plays a sound.
- It never writes a file, runs a program or uses the network.
- It never reads or keeps the messages of your chats. It shows the short task name of a helper agent that may be stuck, and never puts it in its store.
- It never asks Claude to do anything, and never allows or blocks a step.
- It never changes a setting of yours.

Its only store is one small row per session (its id, the folder name, a state word, whether it waits on you, counts and times), a short usage history for the run-out guess, and a few marks for the welcome back. Rows and history are deleted after a day while vaken runs. [PRIVACY.md](PRIVACY.md) has the details, and [docs/CALLS.md](docs/CALLS.md) lists every call it makes and when.

## Coming from the old vaken

vaken 4 is a new start. The old vaken (up to 3.7) did much more: a safety stop for risky commands, a needs-you list, away mode, undo copies, agent set-up and more. The plugin directory accepts only plugins that read and show, so vaken 4 keeps what helps most and does it without touching anything.

- **Updating** takes the two commands below, then a new session. Each start removes what the old version left in the plugin store. Close chats that still run the old version: they keep writing to it until they end.

  ```
  claude plugin marketplace update vaken
  claude plugin update vaken@vaken
  ```

- **Old files** the old version wrote stay until you delete them, because vaken 4 never deletes files. [docs/UNINSTALL.md](docs/UNINSTALL.md) lists them.
- **The old version** is worth a look: [what vaken was](docs/old-vaken.md), in pictures. The code of its last public version (1.170.0) is in the [`archive/v3` branch](https://github.com/johanmatsgard/vaken/tree/archive/v3). It is no longer updated.

## FAQ

**Does it cost tokens?** The pane costs none. It reads figures Claude Code already has and never asks Claude anything. What `/vaken` prints is for you alone, with one exception: if you type it while Claude is working, the app lets Claude read that text too.

**Why is a limit figure sometimes marked with its age?** Claude Code updates its limit figures only when a chat gets a reply. In a quiet chat the last figure can be old; vaken says how old rather than showing it as new. A new chat shows the newest figure another chat on this computer got, with its age, until its own first reply.

**Why does a limit say one percent less than Settings?** Claude Code gives a plugin the share as a whole percent, rounded down. Its own Usage page rounds to the nearest. So 78.6% is 78% in vaken and 79% in Settings, until it passes 79.

**Why "about" and "~"?** A run-out time or a replies-left count is a guess from your pace so far. vaken marks every guess, and `/vaken` says what it is based on.

**Does "Needs you" pop up or make a sound?** No. vaken never notifies. The row turns amber, moves to the top, and the Sessions group opens. The app's own sidebar and notifications do the rest.

**Can it stop a risky command?** No. That needs a plugin that can block steps, which the directory does not accept. Use Claude Code's own permission settings.

**Does it work on Windows?** Yes, on Windows 11.

**How do I remove it?** See [docs/UNINSTALL.md](docs/UNINSTALL.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Small pull requests that change one thing are best.

Report a problem: open an issue at https://github.com/johanmatsgard/vaken/issues

## Made by

<img src="https://github.com/johanmatsgard.png?size=96" width="48" height="48" align="left" alt="Johan Matsgård">

**Johan Matsgård** built vaken to run long Claude Code sessions calmly, without watching them. [GitHub](https://github.com/johanmatsgard) · [LinkedIn](https://www.linkedin.com/in/johanmatsgard)

<br clear="left">

If vaken saves you time, a ⭐ helps others find it.

## License

MIT. See [LICENSE](LICENSE). Not affiliated with Anthropic.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/pictures/footer-dark.gif"><img src="docs/pictures/footer-light.gif" alt="vaken (vah-ken) is Swedish for awake."></picture></p>
