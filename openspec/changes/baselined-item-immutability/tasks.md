## 1. Config: declare frozen states

- [x] 1.1 Add `baselined?: string[]` to `WorkflowDefinition` (`src/config/TraceabilityConfig.ts`)
- [x] 1.2 Validate `baselined` against the role's `states` at config load — a state outside `states` fails naming the role and the state; verify with a config that names a bad state
- [x] 1.3 Add a `getBaselinedStates(role): Set<string>` accessor next to `getWorkflowStates`, lowercased — verify it returns `{approved}` for `requirement` and an empty set when undeclared

## 2. The rule in core

- [x] 2.1 Add `immutabilityViolations(prev, next, config)` to `src/GraphDiff.ts`: project `diffGraphs` rows to those `modified` in `content` or `title`, whose `prev` item was baselined, and whose `next` item is not superseded — verify against the four scenarios in the spec
- [x] 2.2 Return `{ id, changedFields, successors }` per violation, reading `successors` from the `next` graph's `getSuccessors`
- [x] 2.3 Export the function and its result type from `src/index.ts`
- [x] 2.4 Unit tests (`test/immutability.test.ts`): reported, superseded-not-reported, unbaselined-not-reported, metadata-only-not-reported, no-`baselined`-inert, bad-state-fails-load

## 3. Surface on `diff`

- [x] 3.1 Load the baseline graph for `diff` from `--from <dir>` (existing) or `--baseline <snapshot.json>` (new, via `deserializeSnapshot`); reject both together as a usage error
- [x] 3.2 Compute `immutabilityViolations` when a baseline is present and the config declares `baselined` states; append the advisory section to human output
- [x] 3.3 Add the violations array to the `--json` document
- [x] 3.4 Keep exit code `0` when violations are present — verify `diff --json` exit is `0` with a violation
- [x] 3.5 Tests in `test/playbook-input.test.ts` or a new `test/diff-immutability.test.ts`: directory baseline reports, snapshot baseline reports without git, `--from`+`--baseline` rejected

## 4. Documentation

- [x] 4.1 `reference/configuration.adoc` — document `workflow.<role>.baselined` beside the `workflow` key, with a `requirement: [approved]` example
- [x] 4.2 `reference/cli.adoc` — the `diff` entry lists `--baseline` and the immutability section; the `--json` shape gains the violations field
- [x] 4.3 `how-to/supersede-items.adoc` — note that a baselined body change without a successor is reported by `diff`

## 5. Verify

- [x] 5.1 `pnpm test` green, including the new tests
- [x] 5.2 Run `diff` against a baseline with a real in-place edit and confirm the report names the item and the field
- [x] 5.3 Confirm `validate` output is unchanged — an in-place edit is still structurally valid
