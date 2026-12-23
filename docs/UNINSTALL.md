# Uninstall

## Remove vaken

```
claude plugin uninstall vaken@vaken
claude plugin marketplace remove vaken
```

vaken writes no files, so there is nothing else to remove. While it runs it deletes its own store rows a day after their last change. The last few rows and its three kinds of small keys (session ids, folder names, state words, counts, usage percentages and times, no chat text) stay in the Claude Code plugin store on this computer. [PRIVACY.md](../PRIVACY.md) lists what they hold.

## Leftovers of the old vaken

If you used vaken 3.7 or older, it may have written the files below. vaken 4 never writes or deletes files, so it leaves them alone. Delete them by hand if you wish. Look before you delete.

1. **Its data folder.** `~/.claude/cockpit/` ("cockpit" was the old vaken's inner name).

   macOS:

   ```
   ls -la ~/.claude/cockpit
   rm -r ~/.claude/cockpit
   ```

   Windows 11 (PowerShell):

   ```
   Get-ChildItem $env:USERPROFILE\.claude\cockpit
   Remove-Item -Recurse $env:USERPROFILE\.claude\cockpit
   ```

2. **Files in your projects.**

   - `.claude/agents/vaken-*.md`, if you turned on "Set up agents for me".
   - The block in the project `CLAUDE.md` that starts with `<!-- cockpit:begin -->` and ends with `<!-- cockpit:end -->`. Delete those two lines and what is between them.
   - `.claude/cockpit-packet.md`, `.claude/cockpit-eyes/`, `.claude/cockpit-tasks.md`, `.claude/cockpit-decisions*.md` and `.claude/cockpit-audit*.md` (with numbered copies such as `cockpit-audit-2.md`).
   - `.claude/worktrees/`, if you ran a task list. Each folder there is a copy of the project made for a task. Look inside before you remove one: a copy can hold work you did not keep.

3. **Files in your home folder.** `~/.claude/agents/vaken-*.md`: agent files of "Set up agents for me" with the place "All projects", and the starter agents `vaken-lookup.md` and `vaken-reviewer.md`.

The old store keys (those that start with `cockpit:`) need nothing from you: vaken 4 removes them each time a session starts.
