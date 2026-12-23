# Made-up days

A test that plays random days against the pane's real code: chats that work, wait on the person and are answered, fail, are stopped, cleared, closed and opened again, helper agents, sleep, midnight, a clock that changes, limits that reset, two accounts, an API key, a plugin update, and calls that fail. It keeps its own record of what really happened and holds every word of the pane against it.

| File | What it does |
|---|---|
| `world.mjs` | The made-up computer and app, and the record of what really happened |
| `check.mjs` | Reads the pane's words as a person does and compares them with the record. It uses none of the pane's code |
| `day.mjs` | One day from one number, and the shortest form of a day that went wrong |
| `run.mjs` | Plays many days in five time zones |
| `bugs.mjs` | Puts old bugs back one at a time, to show that the days find them |
| `load.mjs` | Loads the pane's code |

```
node tests/days/run.mjs --days 100000 --all   # the long run
node tests/days/run.mjs --one 42608           # one day again, in its shortest form
node tests/days/bugs.mjs                      # the old bugs
```

`scripts/check-vaken4.sh` plays 1,000 days. Run the long one, and the old bugs, after a change to a figure, a state or a time. The shortest form of each real fault the days found is a normal test in `tests/vaken4/days.test.ts`.

## What the days cannot see

The words themselves, the drawing, and faults that only the normal tests look for: one model's full week and the cheap time, this chat called "Another session" in `/vaken`, a row that a failed write left behind, a wait that is not written while the helper list cannot be read, and a closed line cut in a narrow pane. Each of these was put back by hand too, and a normal test failed every time. Two more are met by the days only about once in 50,000, too seldom for `bugs.mjs`, and are held by normal tests as well: a session that waited through a sleep and is forgotten at the first look after it, and figures first read after the clock was set back that are dated by that look.

## Limits that are accepted

The pane cannot know better in these cases, so the test allows them.

- A clock that was set back: until the clock has passed the old time again, a figure may say it is newer than it is.
- A chat closed, updated or put to sleep within half a minute of a change keeps the state that was written last (and the cheap time it had before a reply in that half minute), and a chat cleared right before that stays listed for up to a day.
- A 5-hour figure the app leaves out is taken from the history after an update of the plugin, and the history keeps one reading every five minutes.
- Two accounts whose weeks end at the same time of the week cannot be told apart.
- Seven chats in ten are closed with the app's goodbye (the session's end is said to the plugin): such a chat's row must say Stopped from that moment, and never go on saying that it waits. The rest are gone with no word, as when the app is killed: a chat that was closed so while it waited on the person may be said to need them for up to 5 minutes more. After an update of the plugin in the middle of a wait, the wait counts from the update (the made-up app says the wait again to a plugin loaded anew, as the app's own notes say it does; this was not seen live). A chat opened right after the computer woke may leave a wait from before the sleep out of its welcome back; its list shows it within a look.
- An older app, which does not say until when a reply is cheap: the cheap time is an estimate. There, and in a chat with no reply since it was opened, an update of the plugin in the middle of a turn shows Stopped until the turn ends.
