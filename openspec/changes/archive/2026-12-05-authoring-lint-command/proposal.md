## Why

`antora-tracer validate` answers one question — is the graph structurally legal? — and fails CI on the answer. Everything else an author gets wrong is legal and therefore invisible: an ID the allocator cannot manage (`REQ007`, lowercase targets the inline-macro grammar never sees), a relation type that is really a typo and stays metadata, an authored ID prefix that contradicts `roleGuidance.<role>.idPrefix`, a `status` outside the role's declared `workflow.states`, a `status: superseded` with no `supersedes` link, a `coverageRelations` entry naming a relation type that does not exist, a `labels` key for a relation the config never declares, a `roleGuidance.page` that is not on disk, a configured matrix whose row role has no items.

These are not regressions. They are checks nobody wrote, on data the tool already holds. The parser-warning stream landed separately (`surface-parser-diagnostics`); this change covers the graph, the configuration, and the source-to-config agreements that remain unchecked.

Two are latent correctness bugs rather than missing polish, and are in scope because a lint that names them is cheaper than fixing them twice:

- `TraceabilityGraph.validate` suppresses a "Target item not found" warning by re-reading the ID with `[A-Z0-9_-]+`, so a lowercase ID that *does* exist keeps a false dangling warning.
- The inline-macro grammar accepts only uppercase targets, so `addresses:req-7[]` is not a link at all — it produces no error anywhere.

## What Changes

- A `lint` command (`--playbook`, `--input`, `--snapshot`, `--json`) that runs a check catalogue over the graph, the configuration, and the source-to-config agreements.
- Three severities (error, warning, info) with a `--max-warnings` threshold; exit non-zero only above it. `validate` stays the hard gate and is not modified.
- Checks that read the graph alone: ID padding drift, relation-type casing splits, status values outside `workflow.<role>.states`.
- Checks that read the configuration alone: `coverageRelations` naming undeclared relations, `labels` keys naming undeclared relations, `roleGuidance.page` missing on disk, matrices whose row role has no items, `validation` rules naming a status the role's workflow never declares.
- Checks that read both: an authored ID prefix contradicting `roleGuidance.<role>.idPrefix`.
- Three candidate rules were cut after running them on this repository's own site: per-row matrix coverage (reports what the matrix already renders), isolated items (byte-identical to `query isolated`), and supersession-status disagreement (contradicts ADR-0009, which derives superseded state from links).
- Fixes the uppercase-only suppression in `TraceabilityGraph.validate` and extends the inline-target grammar to accept lowercase IDs, with the two false-negative scenarios covered by tests.
- Optional `--fix` for the mechanical classes only: ID padding normalization and relation-type casing.
  _Correction (2026-12-06): this originally listed a third class, reverse-direction canonicalization._
  It was wrong: both a primary and its declared `reverse` are authorable by design (`reference/configuration.adoc`, `how-to/custom-domain-model.adoc`), and either stores the same canonical edge, so rewriting one would overrule a legal authoring choice.
  The corrected requirement lives in `openspec/specs/authoring-lint/spec.md`._

**BREAKING**: none for existing commands. `lint` is additive; the two correctness fixes remove false diagnostics rather than adding new failures.

## Capabilities

### New Capabilities

- `authoring-lint`: the `lint` command, its check catalogue, severities, threshold, and exit semantics.
- `identifier-shape`: the rules an item ID must satisfy to be allocatable, linkable, and prefix-consistent, and the diagnostics when it does not.

### Modified Capabilities

- `cli-validate`: the dangling-target suppression and inline-target grammar are corrected, so an existing lowercase ID no longer reports a false dangling warning and a lowercase inline target is registered as a relationship.

## Impact

- `src/TraceabilityGraph.ts` — suppression regex at the warning filter; `validate` unchanged otherwise.
- `src/DocumentParser.ts` — inline target character class.
- `src/cli.ts` — new `lint` command and output formatting.
- New `src/LintRules.ts` (or a `src/lint/` module) holding the catalogue.
- `src/config/TraceabilityConfig.ts` — expose the declared relation types and workflow states a rule needs (read-only accessors).
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc` — `lint` reference section.
- Tests: new `test/lint.test.ts`; additions to `test/graph-and-api.test.ts` and `test/v2-unified-item-architecture.test.ts` for the two fixes.