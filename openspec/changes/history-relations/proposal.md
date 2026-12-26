## Why

`reference/configuration.adoc` states the rule a frozen item follows: `baselined` names the states whose items are frozen, and a change to such an item's body requires a new item that `supersedes` it, never an in-place edit.
Superseding is therefore the shipped route to change a baselined item, and `supersession check --inherited` is what makes it a review rather than an edit: it enumerates every functional link that still points at the retired item, so an author decides each one before the item is retired.

That enumeration counts a change's `updates` and a design's `affects` as current-state links, and a link of that kind records what a *past* change did.
Retiring an item that earlier changes touched therefore turns every earlier declarer into repoint work.
Measured on a consumer project that superseded an architecture element whose successor carries the same `realizes` links:

| classification | links requiring a decision | inherited | `validate` lines naming the item |
|---|---|---|---|
| shipped | 9 | 5 | 9 |
| `affects` and `updates` classified as history | 0 | 4 | 0 |

The nine are four changes' `updates` and five designs' `affects`, and not one of them says anything untrue about the retired item.

Nine repoint decisions per retirement is what sends a project back to editing the frozen item in place — and an in-place edit is the class the tooling then fails to report.
`Baselined items edited in place` compares `content` and `title` (`GraphDiff`'s `BODY_FIELDS`), and relations have been header attributes since `relationship-header-attributes`, so an item whose relation set is retargeted in place produces no finding: the diff shows a removed and an added relationship row, and no report names it.
A rule that is expensive to follow and silent when it is broken is the worst of both.

## What Changes

- **`historyRelations` names the relation types that record history.** A top-level configuration list, defaulting to empty, whose names join the implicit `supersedes`/`superseded_by` pair in the history class that the supersession review worklist and the stale-link warning read.
- **The history class leaves the review worklist.** `isFunctional`-style filtering in `getFunctionalLinksInvolving` excludes configured history types, so `supersession check` and its `--inherited` classification report only links that still claim current state, and the validator's `stale_link` diagnostic warns on those alone.
- **Referential validation is not weakened.** A dangling link of a configured type stays a validation error; only the implicit pair keeps the advisory treatment. The graph diff's edge classification is unchanged.
- **A relation the frozen item no longer holds is reported.** `immutabilityViolations` reports a removed or retargeted relationship on a baselined item that no successor supersedes, naming the relation type and the endpoint the item no longer holds. A relationship the item *gained* is not reported, since appending a bookkeeping edge is the accumulation convention rather than a claim about the frozen item.

## Capabilities

### Added Requirements

- `traceable-item-supersession`: the configuration key, the names it accepts, what they classify, and the severity it leaves alone.

### Modified Requirements

- `traceable-item-supersession`: history links leave the stale-link worklist and the `--inherited` classification by configuration as well as by the implicit pair, and orphan detection follows the same class.
- `baselined-item-immutability`: an in-place edit is reported for a relation the baselined item no longer holds, not only for a change to `content` or `title`.

## Impact

- `src/config/TraceabilityConfig.ts` — the key's type, its parse, load-time validation of each name, and an accessor beside `baselinedStates()`.
- `src/TraceabilityGraph.ts` — the review-history predicate reads the configured set; `getFunctionalLinksInvolving` and the `stale_link` diagnostic follow it. The predicate the dangling-reference rule uses keeps the implicit pair.
- `src/GraphDiff.ts` — `immutabilityViolations` compares the relationship set of a baselined item and reports a removal or a retarget; `BODY_FIELDS` keeps its meaning.
- `examples/tracer/modules/ROOT/pages/reference/configuration.adoc` — a `historyRelations` entry beside the `workflow` section, and the freeze rule's sentence extended to the relation set.
- `examples/tracer/modules/requirements/pages/index.adoc`, `examples/tracer/modules/self-traceability/test-plan.adoc` — an item per added requirement and a case per scenario, with the `addresses:` and `verifies:` links of the items this change adds.
- `examples/tracer/modules/ROOT/pages/explanation/adr/` — an ADR for the key, its scope limit, and the relation report.
- `test/config-loader.test.ts`, `test/graph-and-api.test.ts`, `test/immutability.test.ts`, `test/graph-diff.test.ts` — loading, rejection, the classification, and the relation report.
