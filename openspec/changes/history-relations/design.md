## Context

`baselined-item-immutability` compares `BODY_FIELDS` — `content` and `title` (`src/GraphDiff.ts:228`, read at `:313`) — so a baselined item's relation set is not part of the in-place report.
Relations have been header attributes since `relationship-header-attributes`, so a retarget is a removed and an added relationship row in the diff and nothing else; a consumer recorded that exposure as an accepted decision rather than a bug.

The history class is one literal set, `HISTORY_RELATION_TYPES` (`src/types.ts:130`), read through three kinds of site:

- the review sites — `isHistoryRelation` (`src/TraceabilityGraph.ts:422`), `getFunctionalLinksInvolving` (`:453`, used by `linkInheritance` at `:481` and the orphan predicate at `:505`), and the `stale_link` diagnostic (`:1035`, which reads `linkInheritance`'s verdict at `:1028`);
- the dangling-reference severity rule (`:801-825`), where a history link is advisory and any other type is an error;
- `GraphDiff`, which exempts a history edge from its added-edge rule.

Configuration types and validation sit in `src/config/TraceabilityConfig.ts`: the `WorkflowDefinition`-style interface at `:130`, the `workflow.<role>.baselined` validation at `:1038-1062` (the pattern the new key's rejection mirrors), the declared-relation names at `:887`, and the `baselinedStates()` accessor at `:1659`, which the new accessor sits beside.

## Goals / Non-Goals

**Goals**

- A project states which relation types record history, defaults stay exactly as they are today, and a supersession review lists only links that still claim current state.
- The review of a retired item stays a review: the author still decides every link whose *current* statement is now wrong.
- A relation edit on a frozen item surfaces as a finding, closing the exposure the diff cannot see.

**Non-Goals**

- Removing the implicit pair from the class, or letting a project make `supersedes` functional.
- Changing what a dangling reference of a configured type is worth: referential integrity is not the classification's business.
- Changing the graph diff's edge classification or the `Baselined items edited in place` heading's meaning for `content` and `title`.
- Any preset change: an absent key leaves every project's behaviour byte-identical.

## Decisions

### The configured names join the implicit pair; the pair is not replaceable

The pair is derived from `workflow.<role>.superseded` rather than declared, and it drives more than review: matrix omission, orphan detection, cycle validation, the superseded marker, and the rendering rule.
A project cannot want `supersedes` to become a functional link, and a list that replaced the pair would let a misspelling or an omission turn supersession itself functional.
So `historyRelations` extends the class: history is the pair, plus every name the project declares.

### Two predicates, named for what each reads

`isHistoryRelation` keeps the literal pair, because the dangling-reference rule and the diff depend on the *supersession* pair specifically.
A second predicate answers the review question — "does this link claim current state?" — as the pair plus the configured names, and only `getFunctionalLinksInvolving` uses it; `linkInheritance`, the orphan predicate, and the pending-stale-link worklist follow it unchanged.
One predicate with two meanings is what would let a project's classification weaken referential validation by accident; two names make each call site's question explicit, and a test per site pins the difference.

### A reverse spelling resolves to its primary

Edges are stored with the canonical type, so a configured `updated_by` has to match edges stored as `updates`.
Resolution uses the same declared-relation lookup the reference check uses, and a name that resolves to nothing fails loading, naming the key and the name — the diagnostic `workflow.<role>.baselined` already prints for an unknown state.

### A relation the item gained is not an edit; a dropped or retargeted one is

The repository convention is that an item accumulates one edge per change that has updated it, so appending a bookkeeping edge is routine and would report every baselined item a change has touched.
A dropped or retargeted edge is different in kind: it changes what the item asserts about the graph, it is invisible to every existing report, and a consumer had to repair exactly that case by hand when an edge replaced an earlier one instead of joining it.
Additions therefore stay silent, and removals and retargets are reported with the relation type and the endpoint the item no longer holds.
The report is advisory, as the rest of the immutability rule is, so a project that retargets a relation on a frozen item on purpose sees a finding rather than a failure.

### The config key, its scope, and its documentation ship as one change

The key is a public configuration surface with lasting graph semantics, so it takes an ADR beside the change, and the example site's own requirement mirror and test plan grow with the requirements this change adds — the repository's consistency rules require it in the same commit.

## Risks / Trade-offs

- **A classification can hide a link that needed a decision.** It is the project's own statement about its model, and an unclassified relation keeps today's behaviour; the measured case is a link that records a past action, which no successor can inherit.
- **Orphan detection widens.** An item whose only remaining links are configured history types becomes orphaned. That is what the class means — functional links are current state — and the overview reports it.
- **Two predicates drift apart.** Mitigation: one test asserts a configured type is exempt at the review sites while a dangling link of the same type is still an error.
- **The diff and the immutability report describe the same edit twice.** Deliberate: the diff states the delta, the report names the finding, and the report is the part a gate can read.
- **Requirement length.** `openspec validate` flags a requirement over 500 characters; the added ones are single obligations and stay under it.
