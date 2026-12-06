## Why

The `completion` command shipped with the shell-completions change emits one flat
word list for every position. After any subcommand, and for every file-valued
option, completion suggests unrelated commands and options and never completes
paths, so it gets in the way rather than helping.

## What Changes

- Generate context-aware completion scripts: each shell suggests only the
  subcommands and options valid at the current position instead of the whole
  command tree.
- Complete filesystem paths for path-valued options (`-i/--input`, `-o/--output`,
  `--config`, `--templates`, `--document`, `[playbook]`) and fall back to path
  completion where no candidate applies.
- Complete enumerated option values (`--format`, `--preset`, `--relation`,
  `--type`, `completion <shell>`) by declaring them on the Commander options so
  generation picks them up from the registered tree.
- Emit real option completions for Fish (`-l/--long`, `-s/--short`) instead of
  listing flags as bare arguments.

## Capabilities

### New Capabilities

<!-- None. -->

### Modified Capabilities

- `cli-shell-completion`: generated scripts must offer position-aware candidates
  (subcommands and options valid at the cursor), complete paths for path-valued
  options, and complete declared values for enumerated options, for Bash, Zsh,
  and Fish alike.

## Impact

- `src/cli.ts`: completion generation (`generateCompletionScript`,
  `completionCandidates`) and `.choices(...)` declarations on enumerated options.
- `test/shell-completion.test.ts`: assert per-position candidates, path
  completion, and enumerated values per shell.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc`: note that completions
  are context-aware and cover paths and declared option values.
- No new dependency (Commander 12.1.0 has no built-in completion API); no change
  to installation destinations or activation steps.
