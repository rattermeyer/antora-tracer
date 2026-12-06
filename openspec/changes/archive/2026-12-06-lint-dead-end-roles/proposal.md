## Why

The lint catalogue reports conditions that are wrong but legal, and the `authoring-lint` spec fixes the boundary: a check whose result `validate`, a query, or a matrix already renders is not a lint rule.

Two conditions a project can be in have **no reader anywhere**:

- **A declared role nothing relates to.** `roles` lists a role, but no entry in `relations` names it as a source or a target, so no item of that role can ever carry a relationship. In the example site, `constraint` is exactly this: five `CON-*` items, zero edges in either direction. The graph holds them; nothing can trace them; `validate` is silent (a role with no relations is legal), `query isolated` reports the *items* but not the *cause*, and no matrix covers the role.
- **A declared relation type the graph never authors.** `relations` declares a type no item ever uses. The example site declares `refines` and `conflicts_with` and authors neither. A declared type is a promise the project can trace along that edge; an unused one is either dead configuration or a modelling gap.

Neither is a `validate` error — both are legal. Neither has another surface: `query isolated` answers "which items lack edges", not "which declaration lacks items", and no matrix reports an empty *declaration*. So they satisfy the boundary rule above and belong in the catalogue.

## What Changes

- Add a graph+config lint rule that reports a role declared in `roles` which no `relations` entry names as a source or a target — a **dead-end role**.
- Add a config+graph lint rule that reports a relation type declared in `relations` which the graph never authors — an **unused relation type**. Auto-derived reverse names are not declarations, so the rule compares the graph's stored (canonical) edge types against declared **primaries** only; a type whose reverse is authored counts as used.
- Keep both non-blocking by default: a dead-end role is a `warning`, an unused relation type is `info`, so neither fails a build unless the project raises its own bar.

## Capabilities

### New Capabilities
- `lint-unused-declarations`: the lint catalogue reports declared roles and relation types that the graph never exercises, so configuration that names something the project does not use is visible on a surface that reads both the graph and the configuration.

## Impact

- `src/LintRules.ts` — two rules added to `LINT_RULES`; the existing `getDeclaredRelationTypes`, `getConfig().roles`, and `getRelations()` supply the inputs.
- `openspec/specs/authoring-lint/spec.md` — no change; its "Configuration-level checks" requirement states a lower bound ("SHALL include checks that read the configuration alone") that stays true.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc` — the `lint` rule table gains the two rules.
- `examples/tracer/modules/ROOT/pages/how-to/lint-authoring.adoc` — a short note on reading the two new findings.
- `test/lint.test.ts` — fire and quiet cases for each rule.
- No engine change; no new configuration key.
