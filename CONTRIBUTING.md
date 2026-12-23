# Contributing to vaken

Thank you for helping. Keep each pull request small and about one change.

## Where the code is

The plugin is in `mods/vaken4`. The plugin itself is called `vaken`.

- `hooks/register.tsx`: the hooks, the `/vaken` command and the 30-second look.
- `hooks/model.ts`, `rules.ts`, `history.ts`, `store.ts`: the facts and the guesses, with no drawing code.
- `hooks/view.tsx`, `draw.ts`, `sheet.ts`, `look.ts`: the pane.
- `hooks/words.ts`, `text.ts`, `format.ts`: every word a person can see, and how times and figures are written.
- `hooks/tokens.ts`: every size and colour, measured from the app.
- `tests/vaken4/`: the tests, one file per part. `tests/mod-checks/`: the plain Node checks (the call list, the speed budget, the tokens).

## Load a local build

You need Claude Code with the `claude` command, and Node 18 or newer.

1. `claude plugin marketplace add /path/to/your/clone`
2. `claude plugin install vaken@vaken`
3. Open a new session. A running session never loads a new version.

After a change: raise `version` in `mods/vaken4/.claude-plugin/plugin.json`, commit, run `claude plugin marketplace update` and `claude plugin update`, then open a new session. `/reload-plugins` is not enough.

## Run the checks

Run this before every commit:

```
sh scripts/check-vaken4.sh
```

It stops at the first failure. It runs the plugin validator (`claude plugin validate`), the type check (`scripts/typecheck.sh`), the tests (`scripts/test-cockpit.sh --mod vaken4`, which runs `claude plugin test` on a temporary copy of the plugin with the tests from `tests/vaken4`), the call and speed checks, the plugin directory's rules (`scripts/check-directory.sh`), the token check, the comment check, the text check and the public scan (no secrets or personal data). CI runs the same on macOS and Windows.

The type check needs the engine's type file, `claude-code.d.ts`. It belongs to Claude Code, so it is not in this repo. `scripts/typecheck.sh` looks for it in this order:

1. The copy that `CC_TYPES` points to.
2. The file Claude Code writes beside the mod when a session loads it.
3. The file the plugin-authoring skill writes.
4. The file inside your installed `claude` program (needs Node 22.15 or newer).

## Rules a change must keep

- **Read-only.** vaken only reads and shows. A change that sends, runs, writes a file, uses the network or asks Claude to act will not be merged. A new call goes into `docs/CALLS.md` and the README's call list in the same change; the call test fails otherwise.
- **Tokens.** Every size and every colour is a token in `hooks/tokens.ts`, with a comment that says what it is for. `scripts/check-tokens.sh` fails on a raw number or a hex colour.
- **Words.** Every text a person can see is in `hooks/words.ts`. The text check fails on a visible text outside it.
- **Tests.** Put a test next to each change, in `tests/vaken4/`. Tests never touch the real `~/.claude` folder.
- **Speed.** `tests/vaken4/pane-perf.test.ts` sets the budget for one refresh. Never raise it to make a test pass. Make the change cheaper.
- **Privacy.** Never store chat text, prompt text or tool output.
- **Comments.** A comment says why the code is the way it is. No dates or task codes.

## Open a pull request

1. Fork the repo and make a branch.
2. Run `sh scripts/check-vaken4.sh` and fix what it reports.
3. Say what changed and why. Add a picture if the change is visual.
4. Wait for CI to pass on macOS and Windows.

By sending a pull request, you agree that your work is released under the MIT license (see `LICENSE`).
