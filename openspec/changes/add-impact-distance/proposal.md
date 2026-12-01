## Why

`query impact <id>` reports every item connected to the given item, but only the whole connected component — on a well-linked site that is hundreds of items, which buries the answer to the common question "what is directly connected to this item?". There is no way to limit the walk. The traversal already runs a breadth-first search over both directions (`TraceabilityGraph.getImpactAnalysis`), so a depth bound is a small addition to an existing walk rather than a new command.

## What Changes

- Add `--distance <n>` to `query impact <id>`, limiting results to items within `n` hops in either direction. `--distance 1` lists an item's direct neighbors; the option is omitted to keep the current whole-component behavior.
- Reject a non-positive or non-integer `--distance` with exit code 1.
- Extend `TraceabilityGraph.getImpactAnalysis` (and its extension wrapper) with an optional `maxDepth` parameter; existing callers are unaffected.

No change to `query outgoing`/`reverse` (one hop, with relation and direction) or to any other command.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `cli-query`: the `impact` requirement gains an optional depth bound.

## Impact

- `src/TraceabilityGraph.ts` — optional `maxDepth` on `getImpactAnalysis`.
- `src/index.ts` — thread `maxDepth` through the extension wrapper.
- `src/cli.ts` — `--distance <n>` on `query impact`.
- `test/query-command.test.ts`, `test/graph-and-api.test.ts` — depth cases.
- `openspec/specs/cli-query/spec.md` — updated requirement.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc`, `how-to/query-graph.adoc`, `reference/api.adoc` — document the option and parameter.
- `examples/tracer/modules/requirements/pages/index.adoc` — REQ-138 body update.
