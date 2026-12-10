## Why

`DEC-004` states the rule the workflow already relies on: an approved requirement is immutable — a change to its meaning supersedes it with a new requirement, never an in-place edit. tracer-spec repeats it in `explanation/workflow.adoc`. Nothing checks it.

The consequence is silent and compounding. A baselined item edited in place keeps its identity while its meaning changes, so every `addresses`, `verifies`, and `refines` link that pointed at it now points at something else. `validate` cannot see it: the graph is structurally valid, the ID resolves, no link dangles. The `tspec-archive` baseline diff would show the modification, but only if a human reads the delta and notices a row that is neither `added` nor `removed`.

The pieces to detect this already exist and are unused for it: `diffGraphs` reports per-field `modified` rows (`content`, `title`, `status`, …), and `tspec-archive` already builds a `HEAD` worktree baseline to diff against. What is missing is (a) a way to declare which states are frozen, and (b) a rule that turns "a baselined item's body changed and it was not superseded" into a reported finding.

## What Changes

- **Declare frozen states in config.** `WorkflowDefinition` gains `baselined?: string[]` — the states whose items are immutable. `requirement: [approved]`, `architecture: [accepted]`, and so on. Absent, no state is frozen and the rule is inert.
- **Detect in-place edits in core.** A new `immutabilityViolations(prev, next, config)` compares two graphs and reports each item that was baselined in `prev`, changed in `content` or `title`, and is not superseded in `next`. Field-level comparison reuses `diffGraphs`; supersession reuses `isSuperseded`/`getSuccessors`.
- **Surface it on the `diff` command.** `antora-tracer diff --from <baseline> --to <current>` reports the violations alongside the delta, as an advisory section and in `--json`. The `diff` command already loads both sides; the rule is a projection of the delta it computes.
- **Accept a snapshot baseline.** The rule compares graphs, so a `--baseline <snapshot.json>` (a `site-graph` output) works without a git worktree — the CI case where the baseline is a published artifact, not a checkout.
- **Enforce in tracer-spec.** `tspec check` builds the `HEAD` baseline with the worktree dance `tspec-archive` already uses, applies the rule, and reports warnings. `validate` stays structural.

Advisory, not an error. `DEC-004` permits editing typos in place, and "typo versus meaning" is the semantic judgment core's own docs call unreviewable by a linter. The rule reports the candidates; a human decides. This matches the `stale_link` warning precedent.

## Capabilities

### New Capabilities
- `baselined-item-immutability`: a baselined item whose body changes without being superseded is reported as an in-place edit, from a git or snapshot baseline.

### Modified Capabilities
- `graph-diff`: the diff gains a baselined-item immutability projection over the delta it already computes.

## Impact

- `src/config/TraceabilityConfig.ts` — `WorkflowDefinition.baselined`, validated against `states`.
- `src/GraphDiff.ts` — `immutabilityViolations` over two graphs, reusing the field comparison and supersession derivation.
- `src/cli.ts` — `diff` reports violations; `--baseline <snapshot.json>` as an alternative to `--from`.
- `src/index.ts` — export the new function and type.
- `test/immutability.test.ts` — the rule's cases; `test/graph-diff` additions for the projection.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc` and `reference/configuration.adoc` — the `baselined` key and the `diff` output.
- tracer-spec `src/change-status.js` + `tspec check` — the baseline and the report (separate repo, follow-up commit).
- No change to `validate`: it stays structural, and a baselined item that is edited in place is still structurally valid.
