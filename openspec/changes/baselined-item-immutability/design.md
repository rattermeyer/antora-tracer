## Context

`diffGraphs` (`src/GraphDiff.ts`) already compares two graphs field-by-field. `COMPARED_FIELDS` is `[title, content, role, status, tags, attributes]`, and each `modified` row carries the field names that differ. The `diff` CLI command (`src/cli.ts`) loads two source sets with `processFiles` and prints that delta.

Supersession is derived, not stored: `TraceabilityGraph.isSuperseded(id)` is true when an incoming `supersedes` relation targets the item, and `getSuccessors(id)` returns the items that supersede it.

`tspec-archive` (tracer-spec) already builds a `HEAD` baseline with `git worktree add --detach .tspec-baseline HEAD` and diffs it against the working tree. That is the baseline source the rule should consume, so no new baseline mechanism is needed.

`WorkflowDefinition` (`src/config/TraceabilityConfig.ts`) carries `states` and `transitions` per role. Nothing marks a state as frozen.

## Goals / Non-Goals

**Goals:**
- Declare frozen states in config (`workflow.<role>.baselined`).
- Detect a baselined item whose `content`/`title` changed without a superseding successor.
- Surface it on `diff`, from a directory or a snapshot baseline, advisory.
- Keep `validate` structural and unchanged.

**Non-Goals:**
- Blocking the edit. The rule reports; it does not prevent or revert.
- Judging "typo versus meaning". That is the human decision the report feeds.
- Comparing `attributes`/`tags` — metadata is not the item's meaning.
- A new baseline mechanism. Reuse the worktree/snapshot that exists.

## Decisions

### The rule is a projection of the existing diff

`immutabilityViolations(prev, next, config)` does not re-compare items. It calls `diffGraphs(prev, next)`, filters `modified` rows whose changed fields intersect `{content, title}`, and keeps those whose `prev` item was in a baselined state and whose `next` item is not superseded. The field comparison, the identity keying (`component\0version\0id`), and the added/removed/modified classification are already correct and tested; duplicating them would be the second source of truth this project keeps deleting.

*Alternative considered:* a dedicated body-hash comparison. Rejected — it would miss the field names the report needs and re-derive identity handling that `diffData` owns.

### Frozen states are declared, not hardcoded

`workflow.requirement.baselined: [approved]` reads as "these states are frozen". The rule needs no knowledge of which role means what; a project that freezes nothing omits the key and the rule is inert. Hardcoding `requirement`/`approved` would put one project's vocabulary in the engine.

*Alternative considered:* a top-level `immutability.states: [...]` map. Rejected — it splits lifecycle facts across two keys; `baselined` belongs beside the `states` it qualifies.

### Advisory, matching the stale-link precedent

The rule reports; it never exits non-zero and never touches `validate`. `DEC-004` explicitly allows in-place typo edits, and distinguishing a typo from a meaning change is exactly the semantic judgment core's docs call unreviewable by a linter. A hard error would force a mechanical typo-exemption that does not exist. `stale_link` already established advisory-for-judgment-calls as the pattern.

### Baseline as directory or snapshot

`diff` today takes `--from`/`--to` directories. The rule compares graphs, so a `--baseline <snapshot.json>` (a `site-graph` output, or `deserializeSnapshot`) is equivalent and works where a git worktree does not exist — a CI job holding a published snapshot. `--from` stays for the local case. The two are mutually exclusive; both feed the same `TraceabilityGraph` comparison.

### tracer-spec owns the worktree dance

Core exposes the rule; it does not shell out to git. The `HEAD` worktree baseline stays in tracer-spec's `tspec check`, which already does it for archive. This keeps core free of a git dependency and keeps the "which baseline" policy in the workflow that has one.

## Risks / Trade-offs

- **[A baselined item legitimately edited for a typo is reported]** → Intended. It is advisory; the author confirms it is a typo. If it becomes noisy, a `ponytail:`-style follow-up is a per-item opt-out marker, not a rule change.
- **[`baselined` on a state that does not exist]** → Validated at config load, naming the role and state, so a typo in the key fails loudly rather than making the rule silently inert.
- **[A body change that is also a supersession]** → Not reported: the successor path is the compliant one, and the rule checks supersession before reporting.
- **[Snapshot baseline format drift]** → The snapshot is core's own serialization; `deserializeSnapshot` already guards the shape, and a malformed snapshot fails before the rule runs.
- **[Comparison cost]** → `diffGraphs` is O(items); the projection is a single pass over its rows. No new traversal.

## Migration Plan

Additive. `baselined` is optional; absent, the rule reports nothing and every existing behaviour is unchanged. The `diff` output gains a section and a JSON field, which no consumer parses positionally. tracer-spec adopts it in a follow-up commit by adding `baselined` to its `traceability.yml` and calling the rule from `tspec check`.

## Open Questions

None blocking. The typo-opt-out marker, if ever needed, is a later change and does not alter this rule's shape.
