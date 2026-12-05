## Context

The example site's effective config is `requirements-engineering` plus an overlay declaring `use_case` and `process_requirement`. Neither `quality_attribute` nor `quality_scenario` is declared, so the eight quality attributes were written as `role=requirement` and the eight scenario pages were written as plain prose. The design items already point at the attributes, and the attributes are all reachable — the branch renders and reads well; only the graph is blind to its middle rung.

The constraint that shapes everything below: the `requirements-engineering-max` preset already declares the quality track (`quality_attribute --characterized_by--> quality_scenario --drives--> design_concept`), so this change is a **substitution onto existing relation vocabulary**, not an invention. The only adaptation is `design_concept` → `design`, because this project has no `design_concept` role.

See proposal.md — Why.

## Goals / Non-Goals

**Goals:**
- Every rung of the quality branch is a registered item.
- The scenario item body is self-contained and readable from the graph.
- The quality documentation remains a coherent set of Explanation pages.
- The migration is verifiable by counts and by a clean validation run.

**Non-Goals:**
- Resolving `include::` directives in item bodies generally. Item bodies that are an `include::` directive remain unresolved; this change avoids the pattern for the eight scenario items rather than fixing it. See the `resolve-item-body-includes` change.
- Introducing a `user_need` layer, or promoting the use-case `Goal` rows.
- Changing the extension's engine, parser, or CLI.
- Renumbering or renaming any existing item ID.

## Decisions

### Scenario page becomes the item, not the requirement
The scenario page already holds `Context / Trigger / Acceptance Criteria` — exactly what `quality_scenario.adoc` prescribes. The `QA-0xx` items hold the same SHALL statements that the scenario's Acceptance Criteria restate. Keeping both would leave two items per quality concern.

**Alternative considered:** keep `QA-0xx` as `role=requirement` and add scenarios beneath them. Rejected — it preserves a `requirement` node in a branch the max preset deliberately keeps free of `requirement`, and it keeps the duplicate SHALL text.

### Item body is self-contained, sections demoted
A delimited block does not create AsciiDoc sections, so wrapping a page's `== Context` headings inside `--` breaks them. The scenario item body therefore uses description-list labels (`Context::`, `Trigger::`) instead of headings, and inlines the acceptance criteria.

**Alternative considered:** wrap only the Acceptance Criteria section, leaving Context and Trigger as page sections above the item. Rejected — the item then describes only part of its scenario, and the page's H1 duplicates the item's title.

### Design edges retype to `is_driven_by`
`design --addresses--> quality_attribute` is not a declared relation and would be an invalid-relation error. The declared path is `quality_scenario --drives--> design`, authored from the design side as `is_driven_by`. Verified against the loader: `design -is_driven_by-> quality_scenario` is allowed and `design -addresses-> quality_attribute` is not.

### Test edges retarget only
`test --verifies--> quality_scenario` is allowed as declared; only the target changes from `QA-0xx` to `QS-0xx`.

### `ARC-024` keeps its quality edge
`ARC-024` addresses `QA-060` alongside thirteen functional requirements. The quality edge is retargeted to the PDF-compatibility scenario rather than dropped, because the quality concern is real and the edge is the only thing recording it.

### Prefixes
`QA-` is retained for `quality_attribute`; `QS-` is introduced for `quality_scenario`. Both roles declare no `idPrefix` in the max preset, and `QS-` is unused in the example site.

## Risks / Trade-offs

- **[The `doc-self-traceability` requirement "every `role=requirement` is addressed" now has a smaller scope]** → The delta spec records that quality attributes leave that scope explicitly, so the requirement stays checkable rather than silently weakened.
- **[Deleting the shared partials removes the single source for the SHALL text, so a future edit must touch the scenario item]** → Intended: the scenario item is the single home. The include-resolution change covers the general case.
- **[`ARC-024` mixes functional and quality coverage, so its quality edge may read oddly]** → Accepted; the alternative (dropping the edge) loses information.
- **[A reviewer may expect `quality_attribute` to keep a `requirement`-like `addresses` path]** → The max preset's topology is the authority; the ADR records the decision.

## Migration Plan

1. Add the roles and relations to `examples/traceability.yml`.
2. Change the eight `QA-0xx` items to `role=quality_attribute`.
3. Restructure the eight scenario pages into self-contained items and add the `characterized_by` edges.
4. Retype the 13 design edges and retarget the 2 test edges.
5. Delete the eight `qa-*.adoc` partials.
6. Update the model page and write the ADR.
7. Rebuild the example site and compare item/relationship counts.

Rollback: the change is confined to example content plus one config file; reverting the commit restores the previous state.

## Open Questions

None. The shape ((b), self-contained item bodies), the `ARC-024` handling, and the prefix choice are all decided above.
