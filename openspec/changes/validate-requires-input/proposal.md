## Why

Survey: `../CLI-SYMMETRY-SURVEY.md`, finding 2.

`validate` is the command a CI pipeline runs as its traceability gate, and it fails open. Given neither `-i/--input` nor a playbook it prints `No input specified, validating current graph...` and exits **0** (`src/cli.ts:544`). A pipeline step that forgets its `-i` — or whose path variable expands to empty — reports success over an empty graph.

Its siblings do not behave this way: `stats` and `seed` both exit non-zero with `Provide -i <dir> or a playbook path` when given no input.

## What Changes

- Make `validate` require exactly one graph source — `-i/--input <path>` or a playbook — and exit non-zero naming both when neither is given.
- Remove the misleading "validating current graph" note, which described a branch that could never hold a graph.
- Keep `-i <dir>` with zero items as a success (exit 0): an explicitly-chosen empty directory is "nothing to validate", not a missing input.

## Capabilities

### New Capabilities
- `validate-requires-input`: The `validate` command requires an explicit graph source and fails closed when none is given, matching `stats` and `seed`.

## Impact

- `src/cli.ts` — the `validate` action's no-input branch exits non-zero instead of printing a note.
- `openspec/specs/cli-validate/spec.md` — its "CLI exposes a validate command" requirement already reads "reads AsciiDoc source files (via `-i/--input`)"; the new capability states the fail-closed rule the command was missing.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc` — the `validate` entry states that an input is required.
- `test/cli.test.ts` — coverage for `validate` with no input.
- No engine change.
