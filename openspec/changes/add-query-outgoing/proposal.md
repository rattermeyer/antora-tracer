## Why

The `query` subcommand answers most structural questions about an item, but not the direct one: "what does this item point at?" `query reverse <id>` lists inbound edges, and `query linked <id> <role>` follows outgoing edges transitively but requires a role and returns only items, not the relationship types. There is no way to list an item's direct outgoing edges with their relation type and source location. The graph API already exposes this (`TraceabilityGraph.getRelationships(id)`, symmetric to the `getReverseRelationships(id)` that `reverse` uses), so the gap is only in the CLI surface.

## What Changes

- Add `query outgoing <id>` that lists every item the given ID references, one row per outgoing relationship, with ID, role, relation type, source file, and line — the mirror of `query reverse <id>`.
- Support the shared `--json` flag, emitting an array of `{ item, relationship }` objects (target item + the relationship).
- Exit 1 with `Item not found: <id>` for an unknown ID, and 0 with an empty result when the item has no outgoing edges.

No change to the graph API, configuration, or any other command.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `cli-query`: adds a requirement for the `outgoing` subcommand, parallel to the existing `reverse` requirement.

## Impact

- `src/cli.ts` — new `query outgoing <id>` subcommand.
- `test/query-command.test.ts` — table, empty-result, unknown-ID, and JSON cases.
- `openspec/specs/cli-query/spec.md` — new requirement.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc` and `how-to/query-graph.adoc` — document the subcommand.
- `examples/tracer/modules/requirements/pages/index.adoc` — REQ item; `test-plan.adoc` — TST-009 `verifies:` link.
