## Why

Survey: `../CLI-SYMMETRY-SURVEY.md`, finding 5.

`site-graph` writes its snapshot with `-o, --out <path>` (`src/cli.ts:1676`). Every other command that writes to a file — `matrix`, `seed`, `export neo4j`, `preset init` — spells it `-o, --output`. Same short flag, different long name and, between `--out` and `--output`, two spellings for one idea.

This is the smallest of the five findings, and the only one that breaks an existing invocation.

## What Changes

- **BREAKING**: rename `site-graph`'s `-o, --out` to `-o, --output`.
- Keep `-o` unchanged, so only a caller that typed the long form is affected.
- No alias: keeping `--out` as a hidden synonym would leave two spellings to document, which is the problem being fixed.

## Capabilities

### New Capabilities
- `cli-output-flag`: A command that writes to a file spells its long option `-o, --output`.

## Impact

- `src/cli.ts` — `site-graph`'s option renamed.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc` — the `site-graph` entry updated; note the rename.
- `examples/tracer/modules/ROOT/pages/how-to/query-graph.adoc` — `site-graph … --out graph.json` examples become `--output`.
- `CHANGELOG.md` — record the rename under the next release's `### Changed`.
- `test/` — coverage that `site-graph --output` writes and `-o` is unchanged.
- No engine change.
