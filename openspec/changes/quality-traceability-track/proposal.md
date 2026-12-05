## Why

The example site's quality branch exists in full but is invisible to the graph. Eight quality attributes are registered as `role=requirement` items, eight arc42 quality-scenario pages exist with the correct `Context / Trigger / Acceptance Criteria` structure but carry **no item header at all**, and eight design items address the attributes. The middle rung of the intended `quality_attribute → quality_scenario → design` chain is therefore missing, and the flattened `requirement` role cannot express it.

This also resolves a contradiction: the `requirements-engineering-max` preset declares a separate quality track that bypasses `use_case`, but the example config declares neither quality role, so quality had nowhere to go.

## What Changes

- Add `quality_attribute` and `quality_scenario` roles to `examples/traceability.yml`, with `characterized_by` / `characterizes` between them, `drives` / `is_driven_by` from scenario to design, and `verifies` / `verified_by` from test to scenario.
- **BREAKING (example content)**: change the eight `QA-055`…`QA-062` items from `role=requirement` to `role=quality_attribute`. IDs and titles are kept.
- Restructure the eight `explanation/quality/*.adoc` pages so each is a single `quality_scenario` item whose body is self-contained (Context, Trigger, Acceptance Criteria) — no `include::`, no section headings inside the item body.
- Delete the eight shared `ROOT/partials/quality/qa-*.adoc` fragments; their SHALL text moves into the scenario item bodies.
- Retarget and retype the design edges: 13 `design --addresses--> QA-0xx` edges become `design --is_driven_by--> QS-0xx`.
- Retarget the 2 test edges: `test --verifies--> QA-0xx` becomes `test --verifies--> QS-0xx`.
- Add 8 `characterized_by` edges from each quality attribute to its scenario.
- Record the per-kind ladder decision in an ADR.

## Capabilities

### New Capabilities
- `quality-traceability-track`: The example site's quality branch as a registered three-rung chain — quality attribute, quality scenario, design — with each rung an item and the scenario carrying the acceptance criteria.

### Modified Capabilities
- `doc-self-traceability`: The self-traceability model description and the requirements index change, because the quality items move out of the `requirement` role and the quality section gains scenario items.

## Impact

- `examples/traceability.yml` — roles and relations.
- `examples/tracer/modules/requirements/pages/index.adoc` — 8 role changes.
- `examples/tracer/modules/ROOT/pages/explanation/quality/*.adoc` — 8 pages restructured.
- `examples/tracer/modules/ROOT/partials/quality/qa-*.adoc` — 8 files deleted.
- `examples/tracer/modules/ROOT/partials/04-solution-strategy.adoc` — 7 edges retyped.
- `examples/tracer/modules/ROOT/pages/explanation/architecture.adoc` — 6 edges retyped.
- `examples/tracer/modules/ROOT/pages/self-traceability/test-plan.adoc` — 2 edges retargeted.
- `examples/tracer/modules/ROOT/pages/self-traceability/our-traceability-model.adoc` — role list and relation tables.
- `examples/tracer/modules/ROOT/pages/explanation/adr/` — new ADR plus index entry.
- No engine change: the config-driven relation model already supports every edge above.
