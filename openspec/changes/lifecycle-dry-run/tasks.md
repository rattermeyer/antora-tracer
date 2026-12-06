## 1. archive dry run

- [x] 1.1 Add an `isDryRun(options)` branch to the `archive <id>` action after block-extent detection and before the write/delete phase: report the source file and the `superseded.adoc` destination in yellow, make no file change, and return; verify `archive <superseded-id> --dry-run` prints the plan, changes no file, and exits 0, while the same command without the flag still archives.

## 2. remove dry run

- [x] 2.1 Add an `isDryRun(options)` branch to the `remove <id>` action after block-extent detection and before the confirmation prompts: report the source file and the block it would remove, skip both prompts, make no file change, and return; verify `remove <orphaned-id> --dry-run` does not prompt, changes no file, and exits 0, and the non-flag path still prompts and removes.

## 3. Tests

- [x] 3.1 Extend `test/item-lifecycle.test.ts`: for `archive` and `remove`, a dry run leaves the file byte-identical and prints the plan, and a malformed block is refused identically under dry run; verify the suite passes.

## 4. Documentation

- [x] 4.1 Note in the `archive` and `remove` sections of `reference/cli.adoc` that both honor `--dry-run`, and state the flag's behaviour in the global-options description; verify the example site still builds (`pnpm exec antora antora-playbook.yml`).
