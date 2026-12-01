## Context

See proposal.md — Why. `TraceabilityGraph.getImpactAnalysis` (src/TraceabilityGraph.ts) is a breadth-first search over `_relationshipIndex` (outgoing) and `_reverseRelationshipIndex` (incoming), collecting every reachable identity. `findPath` in the same file already takes a `maxDepth` parameter, so bounding a walk by depth is an established pattern here. The CLI's `impact` command calls `getImpactAnalysis(id)`; the extension wrapper in src/index.ts forwards it.

## Goals / Non-Goals

**Goals:**
- Bound the existing walk by hop count without changing the unbounded default.

**Non-Goals:**
- A separate `neighbors` command — `--distance 1` is the same answer and composes with the existing `impact` name and docs.
- Direction or relation-type filtering — `outgoing`/`reverse` already give one-hop edges with relation and direction.

## Decisions

**Bound the BFS with a depth carried on each queue entry, rather than stopping after n level-sweeps.** The queue holds `{ identity, depth }`; a node at `depth >= maxDepth` is dequeued but not expanded. This keeps the single-queue shape, naturally handles revisits (the `impacted` set still dedupes), and reads the same as the unbounded version with one guard.

**Optional parameter, default undefined.** `maxDepth === undefined` preserves the whole-component walk exactly, so the three existing `getImpactAnalysis` callers (the `impact` command, `supersession check --impact`, and the extension API) are unchanged. The parameter is appended after `component`/`version`, so no caller's positional arguments shift.

**Validate in the CLI, not the graph.** The graph method accepts any number; the CLI rejects a non-positive or non-integer `--distance` so the error message and exit code live with the other query-command validation.

## Risks / Trade-offs

- [A depth-1 walk still reports neighbors whose edge is incoming vs outgoing indistinguishably] → Intended: `impact` answers "what is connected", `outgoing`/`reverse` answer "how". The docs say so.
- [Numbering hops from 1, not 0] → `--distance 1` = direct neighbors is the intuitive reading; `--distance 0` (the item alone, always empty since the start is excluded) is rejected rather than allowed as a degenerate no-op.
