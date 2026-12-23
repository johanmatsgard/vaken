# Security

## Report a problem

Open the Security tab of the repository (https://github.com/johanmatsgard/vaken/security) and choose "Report a vulnerability". This is GitHub private vulnerability reporting. Say what you did, what you expected and what happened. Do not put secrets in the message. We will answer you.

## What vaken can and cannot do

vaken only reads and shows. It uses a short, fixed list of Claude Code's plugin calls, listed with when each runs in [docs/CALLS.md](docs/CALLS.md). A test compares that list with the code on every change.

- It cannot run a program, write or delete a file, or use the network.
- It cannot send a message, press Enter, or ask Claude to do anything. Its ready asks only add a line to the chat box when you press one, after anything you typed.
- It cannot allow or block a step, and it changes no setting.
- It never reads the messages of your chats. It shows the short task names of this chat's helper agents and never stores them. Its store holds folder names, state words, counts and times. [PRIVACY.md](PRIVACY.md) lists them.
- A session start and the end of a turn are passed on unchanged. It answers only its own `/vaken` command and draws only its own pane.

A report that vaken does any of the above is a security problem. Please send it.

## What it does not protect

vaken is not a safety tool. It does not watch or stop risky commands. Use Claude Code's own permission settings for that.
