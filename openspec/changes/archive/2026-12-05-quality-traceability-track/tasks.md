## 1. Configuration

- [x] 1.1 Add `quality_attribute` and `quality_scenario` to `roles` in `examples/traceability.yml`, and the three relation pairs (`quality_attribute → quality_scenario: characterized_by`, `quality_scenario → design: drives`, `test → quality_scenario: verifies`) — verify with `antora-tracer config validate` or by loading the config, and confirm no role or relation is reported as unknown
- [x] 1.2 Verify `QS-` is unused as a prefix in the example site and confirm `antora-tracer next-id --prefix QS -i examples/tracer/modules` returns `QS-001`

## 2. Quality attributes

- [x] 2.1 Change the eight `QA-055`…`QA-062` headers in `requirements/pages/index.adoc` from `role=requirement` to `role=quality_attribute`, keeping IDs and titles — verify no item in the file uses `role=requirement` for a `QA-` ID
- [x] 2.2 Verify the eight items still appear in the Quality Requirements section under their ISO 25010 groupings, each with its "See full scenario" link

## 3. Quality scenarios

- [x] 3.1 Restructure `explanation/quality/performance.adoc` into a self-contained `QS-001` item: description-list labels for Context and Trigger, the acceptance criteria inlined, no section headings inside the body, no `include::` — verify the item parses and its graph content does not start with `include::`
- [x] 3.2 Restructure `zero-operational-overhead.adoc` into `QS-002` the same way
- [x] 3.3 Restructure `configurable-without-code.adoc` into `QS-003` the same way
- [x] 3.4 Restructure `fail-fast-diagnostics.adoc` into `QS-004` the same way
- [x] 3.5 Restructure `no-side-effects.adoc` into `QS-005` the same way
- [x] 3.6 Restructure `testability-by-design.adoc` into `QS-006` the same way
- [x] 3.7 Restructure `pdf-compatibility.adoc` into `QS-007` the same way
- [x] 3.8 Restructure `platform-stability.adoc` into `QS-008` the same way
- [x] 3.9 Add the eight `characterized_by:QS-00N[]` edges, one per quality attribute, in the attribute's item body — verify each of the eight attributes reports exactly one outgoing `characterized_by` edge

## 4. Edge migration

- [x] 4.1 Retype the seven design edges in `ROOT/partials/04-solution-strategy.adoc` from `addresses:QA-0NN[]` to `is_driven_by:QS-00N[]` — verify no `addresses:` line in the file targets a `QA-` ID
- [x] 4.2 Retype the six design edges in `explanation/architecture.adoc` (`ARC-013`, `ARC-014`, `ARC-015`, `ARC-016`, `ARC-018`, `ARC-024`) — verify the `addresses=` attributes no longer contain `QA-` IDs and the new `is_driven_by` edges target `QS-` IDs
- [x] 4.3 Retarget the two test edges in `self-traceability/test-plan.adoc` from `verifies:QA-058[]`/`verifies:QA-060[]` to their scenarios — verify both validate
- [x] 4.4 Verify no file in the example site contains a reference to a `QA-0xx` ID as a relationship target

## 5. Remove the shared partials

- [x] 5.1 Delete the eight `ROOT/partials/quality/qa-*.adoc` files — verify `ls ROOT/partials/quality/` returns no `qa-*.adoc` and the directory is removed if empty
- [x] 5.2 Verify no remaining AsciiDoc file contains an `include::` naming a removed partial

## 6. Documentation

- [x] 6.1 Update `self-traceability/our-traceability-model.adoc` to list the quality roles and the quality relations — verify the role count and the relation tables match `examples/traceability.yml`
- [x] 6.2 Remove or correct the stale `user_need` role section in `our-traceability-model.adoc`, which describes a role the config does not declare — verify the page no longer documents an undeclared role
- [x] 6.3 Write `explanation/adr/0018-per-kind-traceability-ladder.adoc` recording that `use_case` is a mandatory rung for functional requirements only, and that quality and process requirements have their own tracks — verify the ADR is registered in `adr/index.adoc`
- [x] 6.4 Verify the `explanation/quality/index.adoc` still links all eight scenario pages

## 7. Verification

- [x] 7.1 Run `node examples/run-example.js` and confirm the export completes with no validation errors
- [x] 7.2 Compare item and relationship counts against the pre-change export; confirm the item delta equals the number of scenarios added and the relationship delta equals edges added minus edges removed
- [x] 7.3 Run `pnpm exec antora antora-playbook.yml` and confirm the build succeeds with no traceability warnings
- [x] 7.4 Confirm the generated graph contains eight `role=quality_attribute` items, eight `role=quality_scenario` items, and no `include::` content on any of them
- [x] 7.5 Run `pnpm test` and confirm the suite passes, including `doc-example-validation` (which validates the example site's item blocks against the config)
