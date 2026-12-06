## 1. Dead-end role rule

- [x] 1.1 Add a `both`-scope rule that collects the roles named as a source or target in `config.relations` and reports every role in `config.roles` not named by either — verify it fires for the example site's `constraint` role and stays quiet for `use_case` (source-only, so connected)
- [x] 1.2 Verify a configuration with roles but no `relations` reports every role, and one where a role is named only as a target is not reported
- [x] 1.3 Set the rule's severity to `warning` and confirm it does not change the exit code on its own

## 2. Unused relation-type rule

- [x] 2.1 Add a `both`-scope rule that collects each declared type's primary from `config.relations` and reports a primary no stored edge carries — verify it fires for `refines` and `conflicts_with` on the example site
- [x] 2.2 Verify a type whose declared reverse is stored, or whose primary is stored, counts as used and is not reported
- [x] 2.3 Verify an auto-derived reverse name (`addressed_by`, `characterizes`, …) is not reported as an unused declaration of its own — the false positive the naive `getDeclaredRelationTypes()` comparison would produce
- [x] 2.4 Set the rule's severity to `info` and confirm it does not change the exit code

## 3. Catalogue wiring

- [x] 3.1 Add both rules to `LINT_RULES` in reporting order and verify `lint --json` emits their findings with rule name, severity, message, file, and line
- [x] 3.2 Verify both are skipped when no configuration is loaded — matching the existing guidance-page rule. Note: the CLI always loads a configuration (an explicit `--config`, a discovered file, or the default preset), so the no-config path is reached only by a caller that passes no `configLoader`; verified directly against `lintGraph` with an empty context.

## 4. Documentation

- [x] 4.1 Add both rules to the `lint` rule table in `examples/tracer/modules/ROOT/pages/reference/cli.adoc`
- [x] 4.2 Add a short note to `examples/tracer/modules/ROOT/pages/how-to/lint-authoring.adoc` on reading the two findings — a declaration with no items is either dead configuration or a modelling gap

## 5. Verification

- [x] 5.1 Add fire and quiet cases for each rule to `test/lint.test.ts`
- [x] 5.2 Run `pnpm test` and confirm the suite passes
- [x] 5.3 Run `pnpm run lint` and confirm no new findings
- [x] 5.4 Run `vale --config src/vale/.vale.ini` on the two changed prose files
- [x] 5.5 Run `antora-tracer lint antora-playbook.yml` on the example site and confirm the two new findings appear as expected (and nothing else moved)
