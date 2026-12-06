## Why

`archive` and `remove` are the only source-mutating commands that ignore
`--dry-run`. Every other command that writes — `process`, `matrix`,
`preset init`, `export neo4j`, `lint --fix`, `skills install` — either writes
nothing or reports what it *would* do when the flag is passed. These two move a
block to `superseded.adoc` or delete it outright, so an author who wants to
rehearse a lifecycle change before committing to it has no preview: the first
signal is a modified file.

The gap is worst for an agent or a script, which cannot answer the interactive
prompt and would otherwise mutate a tree with no dry-run rehearsal to fall back
on.

## What Changes

- `archive <id>` and `remove <id>` SHALL honor the global `--dry-run`: instead of
  writing or deleting, they report the planned action and make no file change.
- The preview SHALL name the same facts the real run acts on — the source file,
  the destination page for `archive`, and the block being moved or removed — so
  the dry run is a faithful rehearsal, not a summary.
- A dry run SHALL NOT prompt: `remove`'s `y/N` (orphaned) and typed-ID (isolated)
  confirmations exist to gate a mutation, and a rehearsal mutates nothing, so it
  prints what it would do and exits `0`.
- No new option: `--dry-run` is a global flag the CLI already declares and every
  command already accepts; these two commands simply catch up to it.

Non-goals: changing what `archive` or `remove` do when actually run, or their
confirmation prompts.

## Capabilities

### New Capabilities

<!-- None. -->

### Modified Capabilities

- `item-lifecycle`: `archive` and `remove` gain a dry-run mode that reports the
  planned mutation and makes no change, and does not prompt.

## Impact

- `src/cli.ts`: the `archive` and `remove` actions gain a `isDryRun(options)`
  branch before their write/delete phase; `isDryRun` already exists and is used
  by six commands.
- `test/item-lifecycle.test.ts`: dry-run cases for both commands — no change, no
  prompt, the plan reported — alongside the existing mutation tests.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc`: note that `archive`
  and `remove` honor `--dry-run`, and in the global-options description.
- No new dependency; no change to the real-run behaviour of either command.
