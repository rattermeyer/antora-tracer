## Context

See proposal.md — Why. `query reverse <id>` (src/cli.ts) builds the graph from `--input`, looks up `graph.getReverseRelationships(id)`, and renders a five-column table (`ID`, `Role`, `Relation`, `File`, `Line`) or a JSON array of `{ item, relationship }`. `TraceabilityGraph` exposes the mirror method `getRelationships(fromId)` (src/TraceabilityGraph.ts), so `outgoing` is the same command with `getRelationships` and `rel.targetId` in place of `getReverseRelationships` and `rel.fromId`.

## Goals / Non-Goals

**Goals:**
- One command that lists an item's direct outgoing edges with relation type and source location, symmetric to `reverse`.

**Non-Goals:**
- Transitive traversal — `linked` already covers reachable-by-role; `impact` covers the connected component.
- A `--snapshot` option — `reverse` does not have one either; both read the local `--input` graph only. Adding it is a separate change if wanted.

## Decisions

**Mirror `reverse` exactly rather than fold both into one flag.** A `query edges <id> --direction in|out` would be smaller in surface but breaks the established one-question-per-invocation shape every other subcommand follows (`reverse`, `linked`, `impact`, `isolated`, `orphaned`, `path`, `siblings`, `by-role`). A separate `outgoing` command keeps `query --help` self-describing and matches the existing convention; the duplicated body is ~20 lines.

**Report the target item and the relationship, same as `reverse` reports the source item and the relationship.** The JSON shape stays `{ item, relationship }` so a consumer that parses `reverse` parses `outgoing` without a branch.

## Risks / Trade-offs

- [Near-duplicate of the `reverse` command body] → Accepted: the two differ in the graph call and which endpoint is displayed; a shared helper would add indirection for two short commands. Revisit only if a third direction appears.
- [`outgoing` cannot read a cross-source snapshot, unlike `linked`/`siblings`/`by-role`] → Matches `reverse`; a multi-source user queries the local graph or adds snapshot support to both commands together later.
