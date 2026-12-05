## Why

Survey: `../CLI-SYMMETRY-SURVEY.md`, finding 1.

`query` can read a cross-source graph from a canonical `site-graph` snapshot, but only on three of its nine subcommands. `--snapshot` is declared on `siblings`, `by-role`, and `linked` (`src/cli.ts:1269,1329,1394`). `reverse`, `outgoing`, `impact`, `isolated`, `orphaned`, and `path` are the same graph queries over the same graph, but reject the flag with `unknown option`.

So a snapshot can answer "what are the siblings of this item" but not "what references this item" — the more basic question, and the one a cross-source audit asks first. The workaround is to keep the sources checked out and re-run `--playbook` per question, which defeats the point of a snapshot.

## What Changes

- Let all nine `query` subcommands accept `--snapshot <path>`, so each answers from the snapshot's graph.
- Keep the three graph sources mutually exclusive — `--snapshot` with `--input` or `--playbook` exits non-zero, as it already does on the three supported subcommands.
- Leave local input as the default, unchanged.

## Capabilities

### New Capabilities
- `query-snapshot-input`: Every `query` subcommand reads the cross-source graph from a `site-graph` snapshot, as an alternative to local input or a playbook.

## Impact

- `src/cli.ts` — declare `--snapshot <path>` on the six subcommands that lack it and pass `cmd.opts().snapshot` to the existing `resolveQueryGraph`; share the option declaration across all nine.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc` — the `query` entry documents `--snapshot` on every subcommand.
- `examples/tracer/modules/ROOT/pages/how-to/query-graph.adoc` — the cross-source section notes the option is available on all subcommands.
- `test/query-command.test.ts` — snapshot coverage on a subcommand that previously lacked it.
- No engine change: `resolveQueryGraph(cmd, snapshot?)` already accepts the argument and enforces the mutual exclusion.
