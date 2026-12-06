## 1. Declare enumerated option values

- [x] 1.1 Add `.choices(...)` only to options whose values the project cannot change (`--format` on process/matrix/export, the `completion <shell>` argument); verify `antora-tracer process --help` still renders and existing CLI tests pass.
- [x] 1.2 Add a generator-side hint list for the configurable sets (`--preset` built-ins, common `--relation` and `--type` names) without `.choices(...)`, so those values stay accepted; verify each declared or hinted value appears in `antora-tracer completion bash` output and that a non-listed `--relation`/`--type` still runs.

## 2. Build per-context traversal

- [x] 2.1 Replace the flat candidate `Set` with a traversal that emits command contexts (non-option path, options, child commands, value candidates) and mark path-valued options via a generator-side name set; verify a unit test over the traversal lists the expected contexts for root and a two-level command (`query reverse`).
- [x] 2.2 Keep `generateCompletionScript(shell)` as the single rendering entry point for stdout and install; verify both paths still emit identical content per shell.

## 3. Render context-aware scripts

- [x] 3.1 Bash: render one function with `case` dispatch on the first/second non-option word, a `case "$prev"` for option values, `compgen -W` candidates, and `compgen -f` fallback; register with `complete -o default -F _antora_tracer antora-tracer`. Verify `bash -n` accepts the script and that `process`/`query reverse` positions offer only their own candidates.
- [x] 3.2 Zsh: render one `#compdef` function with the same `case` structure, `compadd --` for candidates, and `_files` fallback. Verify `zsh -n` accepts the script and that per-position candidates are correct.
- [x] 3.3 Fish: emit per-context `complete` lines guarded by `-n '__fish_seen_subcommand_from <cmd>'` (root via `__fish_use_subcommand`), options with `-l/--long` and `-s/--short`, enumerated values via `-a`, path-valued options with `-r -F` and without `-f`. Verify the generated script contains option-form completions and per-context guards, and loads in Fish if available.

## 4. Cover behavior in tests

- [x] 4.1 Extend `test/shell-completion.test.ts`: per-position candidates for each shell (for example `query reverse` offers no `matrix`), path completion for each path-valued option, and declared values for `--format`/`--preset`/`completion <shell>`; verify the suite passes.

## 5. Documentation

- [x] 5.1 Update the `completion` section of `reference/cli.adoc` to state completions are context-aware and cover paths and declared option values; verify the example site still builds (`pnpm exec antora antora-playbook.yml`).
