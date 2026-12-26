## 1. Configuration key

- [ ] 1.1 Add `historyRelations?: string[]` to the configuration type beside the other top-level keys (`src/config/TraceabilityConfig.ts`)
- [ ] 1.2 Parse and validate it: each name resolves against the declared relation types in either spelling, a reverse name resolving to its primary, and an unknown name fails loading with a message naming `historyRelations` and the name (mirror the `workflow.<role>.baselined` validation)
- [ ] 1.3 Expose the resolved set through an accessor beside `baselinedStates()`, normalized to primary spellings
- [ ] 1.4 Tests in `test/config-loader.test.ts`: absent key leaves the pair alone, a declared name is accepted, a reverse spelling resolves, an undeclared name fails loading, a non-list value fails loading
- [ ] 1.5 Document the key in `examples/tracer/modules/ROOT/pages/reference/configuration.adoc` beside the `workflow` section, and extend the freeze rule's sentence to the relation set

## 2. Classification at the review sites

- [ ] 2.1 Add the review predicate — the implicit pair plus the configured names — and use it in `getFunctionalLinksInvolving` (`src/TraceabilityGraph.ts`), leaving `isHistoryRelation` as the literal pair
- [ ] 2.2 Confirm the consumers follow without change: `linkInheritance`, the orphan predicate, and the `stale_link` diagnostic
- [ ] 2.3 Tests in `test/graph-and-api.test.ts`: a configured type is not a functional link, `supersession check --inherited` reports no decision for it, `validate` warns on no stale link for it, and an unclassified relation to the same superseded item is still reported
- [ ] 2.4 Test that the severity site is untouched: a dangling link of a configured type is still a validation error, and a dangling `supersedes` link stays advisory

## 3. Immutability report

- [ ] 3.1 Compare the relationship set of a baselined item in `immutabilityViolations` (`src/GraphDiff.ts`): report a type missing toward an endpoint the baseline held, or held toward a different endpoint; do not report a gained relationship
- [ ] 3.2 Keep `BODY_FIELDS` and the existing `content`/`title` reporting unchanged, and carry the relation finding in the same violation entry and the same `--json` field
- [ ] 3.3 Tests in `test/immutability.test.ts` and `test/graph-diff.test.ts`: a retargeted relation is reported with its type and lost endpoint, a dropped relationship is reported, a gained relationship is not, a superseded item is still not reported, and `content`/`title` reporting is unchanged

## 4. Example site, ADR, and mirror

- [ ] 4.1 Write the ADR for the key: what it classifies, why the implicit pair is not replaceable, why referential severity and the diff are out of scope
- [ ] 4.2 Allocate requirement IDs and add one item per requirement added by this change to `examples/tracer/modules/requirements/pages/index.adoc`, body text from the specs
- [ ] 4.3 Add a test-plan case per scenario in `examples/tracer/modules/self-traceability/test-plan.adoc`, and point the `addresses:`/`verifies:` links of the items this change adds at them
- [ ] 4.4 Update `examples/tracer/modules/ROOT/pages/explanation/architecture.adoc`, `explanation/processing-pipeline.adoc`, and any how-to or reference page that lists the sibling configuration keys or the supersession worklist
- [ ] 4.5 Add the mirror item for the modified `baselined-item-immutability` requirement, superseding nothing: the requirement's identity is unchanged, so the mirror item is updated in place with its `verifies:` links intact

## 5. Verification

- [ ] 5.1 `openspec validate --strict history-relations` passes with no `>500 characters` info for the touched capabilities
- [ ] 5.2 `pnpm test` passes, including the new cases
- [ ] 5.3 `pnpm run lint` passes
- [ ] 5.4 `pnpm exec antora antora-playbook.yml` rebuilds the example site with the new items rendered and covered in the matrices
- [ ] 5.5 Manual end-to-end on a copy of a consumer project: supersede an item that five changes and five designs point at, once with the key absent and once with those relation types declared, and record the two `supersession check --inherited` counts and the `validate` warning counts
- [ ] 5.6 Manual end-to-end: retarget a relation on a baselined item that no successor supersedes and confirm `diff` reports it, then append one and confirm it does not
