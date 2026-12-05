## Why

Survey: `../CLI-SYMMETRY-SURVEY.md`, finding 4.

`diff` defaults both `--from` and `--to` to `.` (`src/cli.ts:1634`). Run bare — a forgotten argument, or a shell variable that expanded to nothing — it diffs `.` against `.`, prints `No changes.`, and exits **0**, indistinguishable from a real clean diff. A CI job that silently lost its paths would pass.

`diff-graphs`, the sibling command, already avoids this: its `--from` and `--to` are `.requiredOption`.

## What Changes

- Require both `--from` and `--to` on `diff`, exiting non-zero with an error naming the missing option when either is absent.
- Keep the behaviour unchanged when both are supplied, including `--json`.

## Capabilities

### New Capabilities
- `diff-requires-paths`: The `diff` command requires explicit `--from` and `--to` paths and fails closed when either is missing.

## Impact

- `src/cli.ts` — `diff`'s two options become `.requiredOption`, matching `diff-graphs`.
- `openspec/specs/graph-diff/spec.md` — its "CLI diff is read-only" requirement already shows `diff --from <a> --to <b>`; the new capability states that both are mandatory.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc` — the `diff` entry states both paths are required.
- `examples/tracer/modules/ROOT/pages/how-to/diff-versions.adoc` — examples already pass both paths; add a line that a bare `diff` errors.
- `test/graph-diff.test.ts` — coverage for `diff` with no path and one path.
- No engine change.
