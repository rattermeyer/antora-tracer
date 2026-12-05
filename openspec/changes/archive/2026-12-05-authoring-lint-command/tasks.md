## 1. The two correctness fixes (land first)

- [x] 1.1 Make `TraceabilityGraph.validate`'s "target not found" suppression case-insensitive on the ID character class, and verify with a test that an existing lowercase ID produces no dangling warning
- [x] 1.2 Widen the inline-macro target grammar to accept lowercase IDs, and verify `addresses:req-7[]` registers a relationship and a missing `req-7` reports dangling

## 2. Rule catalogue

- [x] 2.1 Define the `Finding` type and the rule interface (`name`, `severity`, `scope`, `check`), and verify a stub rule's finding serializes to JSON with rule name, severity, message, file, and line
- [x] 2.2 Add the graph-only rules (padding drift, relation-type casing split, status outside workflow, status/supersession disagreement, isolated item, missing matrix coverage), each verified by one test against a fixture graph
- [x] 2.3 Add the config-only rules (unknown `coverageRelations` type, unknown `labels` key, missing guidance page, `validation` status unreachable, row role with no items), each verified by one test against a fixture config
- [x] 2.4 Add the graph+config rule (authored prefix vs `idPrefix`), verified by a fixture where a `TST`-prefixed test item carries a requirement prefix

## 3. Config accessors

- [x] 3.1 Expose declared relation types (primary + reverse) and per-role workflow states as read-only accessors on `ConfigLoader`, verified by tests asserting the sets for the `requirements-engineering` preset

## 4. CLI

- [x] 4.1 Add `lint` with mutually exclusive `-i` / playbook / `--snapshot`, reusing the graph resolution `query` already has, verified by a test asserting a conflict exits non-zero
- [x] 4.2 Print human findings grouped by severity, and `--json` as machine output; verify exit 0 with warnings alone and non-zero when `--max-warnings` is exceeded
- [x] 4.3 Implement `--fix` for the mechanical classes only, verified by a test that a padding fix rewrites the ID and every reference, and a test that a non-mechanical-only run writes nothing

  _Correction (2026-12-06): this said "three mechanical classes". Only two were implemented; the third, reverse-authored direction, was correctly dropped because a reverse name is a legal authoring form. See `openspec/specs/authoring-lint/spec.md`._

## 5. Documentation

- [x] 5.1 Add a `lint` section to `reference/cli.adoc` listing the command, its options, severities, threshold, and exit codes
- [x] 5.2 Add a how-to page describing a pre-commit lint gate, and cross-reference it from `reference/cli.adoc`

## 6. Verify

- [x] 6.1 Run `pnpm test` and `pnpm run lint`; both green
- [x] 6.2 Run `node lib/src/cli.js lint -i examples/tracer/modules --config examples/traceability.yml` and confirm the example site lints clean or reports only intentional findings