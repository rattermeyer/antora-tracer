## Context

See `proposal.md` — Why, and `surface-parser-diagnostics` for the sibling change that already surfaced the parser's diagnostics.

Every rule this change adds reads data the tool already holds:

```
TraceabilityConfig  -- roles, relations (type + reverse), labels, matrices,
                       coverageRelations, roleGuidance (page, idPrefix),
                       workflow (states), validation (role/status/requiresRoles)
TraceabilityGraph   -- items (id, role, status, tags, sourceFile, sourceLine),
                       relationships (from, type, to, sourceFile, line),
                       supersession, isolated/orphaned queries
```

`validate` already reports the illegal cases. Lint's job is the legal-but-suspicious ones, so the two commands must not overlap: a rule belongs in `validate` when the graph is structurally wrong, in `lint` when a human probably meant something else.

## Goals / Non-Goals

**Goals**
- One catalogue, one output shape, three severities, a threshold — fitting beside biome and Vale in a pre-commit hook.
- Run without an Antora build, against `-i`, a playbook, or a snapshot.
- Fix the two latent correctness faults the lint would otherwise report forever.

**Non-Goals**
- Duplicating `validate` (dangling, invalid relation, duplicate, cycle, unmet workflow gate).
- Enforcing `workflow.transitions` — the graph has no authoring order (already documented).
- Semantic judgement ("this link is wrong"), prose-only references, or anything needing rendered HTML.

## Decisions

**A rule catalogue as data, not a class hierarchy.**
Each rule is `{ name, severity, scope: "graph" | "config" | "both", check(context) → Findings[] }`, where the context holds the graph, the config, and the input root (needed only by the guidance-page rule). A flat array of these is the whole extension point; a new rule is one entry, and `--json` output is the finding objects verbatim. Alternatives — one method per rule on a linter class, or a visitor pattern — add ceremony for no gain at this catalogue size.

**Severity is per rule, overridable by a policy file later.**
The proposal fixes three levels and `--max-warnings`. Per-rule overrides are deliberately out: the follow-up that needs them is a policy file, not more CLI flags. This keeps the first version's surface small.

**`--fix` is restricted to two mechanical classes, and refuses the rest.**
Padding normalization and relation-type casing are text-preserving-identity rewrites with a single correct answer. Everything else needs human judgement and MUST NOT be touched. Fixes rewrite the authored source via the same block locator the lifecycle commands use (`ItemBlockBounds`), so a fix cannot corrupt an unrelated block.

_Correction (2026-12-06): this named a third class, reverse-direction canonicalization. That was misclassified — "one unambiguous rewrite" was confused with "the current text is wrong". Both a primary type and its declared `reverse` are authorable, and the graph canonicalizes either into the same edge, so the authored form is not a defect. The durable requirement is in `openspec/specs/authoring-lint/spec.md`._

**Configuration accessors, not a parser for the config.**
Rules needing declared relation types call a new read-only accessor on `ConfigLoader` (a set of primary and reverse names, already computed during validation) instead of re-walking `relations`. Same for workflow states. This keeps rule code declarative and avoids a second interpretation of the same YAML.

**The two correctness fixes are separate, small, and tested first.**
`TraceabilityGraph.validate`'s suppression regex becomes case-insensitive on the ID character class, and the inline-target grammar accepts lowercase. Both are behavior changes to `validate`, recorded in the `cli-validate` delta. Landing them before the catalogue means the catalogue never has to report a false dangling warning.

## Risks / Trade-offs

[Noisy on a legacy repo] → severities plus `--max-warnings` make the first run informational; `--json` filters in CI.

[Fix rewrites source files, unlike every other command] → restricted to the two classes above, run behind the existing block locator, and never enabled implicitly. A `--dry-run` global already exists and applies.

[Rules reading config state couple lint to config internals] → bounded to two read-only accessors; no rule mutates config or graph.

[Overlap with `validate` returning later] → each rule states its scope; the `cli-validate` delta now records the boundary explicitly.

## Migration Plan

Additive. `lint` is a new command; the two fixes remove false diagnostics. No config or schema change, no dependency added.