## Why

Four of the graph-building CLI commands already take an Antora playbook — `site-graph`, `seed`, `export neo4j`, and `stats` — but three do not: `matrix`, `validate`, and `query`. Each of those takes a single local `-i/--input <path>` and nothing else.

A multi-source project therefore cannot run the command its workflow needs:

- `validate` cannot read a playbook and cannot read a snapshot, so the command the workflow skills call — `validate -i <docsRoot>` — is stuck on one directory.
- `matrix` cannot read a playbook, so a cross-root matrix has no single command behind it.
- `query` cannot read a playbook, so a cross-source query needs the two-step `site-graph <playbook> --out graph.json` then `query … --snapshot graph.json`, and the snapshot goes stale the moment a source changes.

A separate proposal, `playbook-input-for-validate`, covered only `validate`; it was never implemented and is deleted in favour of this change, which covers all three commands.

The playbook is already the project's multi-source mechanism and it is the better graph: it scopes each item by `component + version` instead of a bare ID.

Measured on this repository:

| | `-i examples/tracer/modules` | `antora-playbook.yml` |
|---|---|---|
| Items | 459 | **460** |
| Relationships | 541 | 541 |
| Item identity | bare ID | `component + version + id` |
| Same ID in two roots | duplicate-ID error | distinct items |
| Needs a git repository | no | yes |

The one-item difference is the playbook's `examples/demo` content source, which lies outside the local path.

## What Changes

- Let `validate` accept a playbook as well as `-i`, build the graph from every component and repository the playbook aggregates, and refuse to report success over an empty harvest.
- Let `matrix` accept a playbook as well as `-i`, and generate the matrix from the harvested graph.
- Let `query` accept `--playbook <path>` so a cross-source query is one command instead of a snapshot round-trip.
- Keep `-i` behavior unchanged, and keep graph sources mutually exclusive: a playbook with `-i`, or (for `query`) with `--snapshot`, exits non-zero naming the conflict.

`matrix` and `validate` take the playbook as a positional argument, matching `stats`, `seed`, `export neo4j`, and `site-graph`. `query` takes `--playbook <path>`, because commander cannot bind a positional on a command that owns subcommands (`query <playbook> reverse REQ-1` fails with `unknown command`); see design.md.

## Capabilities

### New Capabilities
- `cli-playbook-input`: The graph-building CLI commands `matrix`, `validate`, and `query` source their graph from an Antora playbook as an alternative to a local `-i/--input` path, keep the graph sources mutually exclusive, and refuse to pass `validate` over an empty harvest.

## Impact

- `src/cli.ts` — `matrix` and `validate` gain a `[playbook]` argument and the `harvestIntoGraph` branch `stats` already uses; the `query` group gains `--playbook` and one graph-resolution helper replaces the three inline snapshot blocks in `siblings`, `by-role`, and `linked`.
- `src/SiteGraph.ts` — no change; `harvestIntoGraph` and `harvestSiteFiles` are reused as they are.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc` — the `matrix`, `validate`, and `query` entries gain the playbook form and the git-worktree requirement.
- `examples/tracer/modules/ROOT/pages/how-to/query-graph.adoc` — the cross-source section gains the `--playbook` shortcut beside the snapshot workflow.
- `test/` — new coverage for the three commands: playbook validation with the empty-harvest guard, playbook matrix generation, `query --playbook`, the mutual-exclusion errors, and the `-i` regression.
- `openspec/changes/playbook-input-for-validate/` — deleted; this change covers `validate` and adds `matrix` and `query`.
- No engine change. This is a CLI surface change over `harvestIntoGraph`, which already exists and is already used by four commands.
