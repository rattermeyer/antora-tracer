## Context

See proposal.md — Why.

The catalogue (`src/LintRules.ts`) has three scopes: `graph`, `config`, and `both` (`LintScope`). A rule's `check({ graph, configLoader })` returns `LintFinding[]` and the runner stamps the rule name and severity on. A rule with scope `config` or `both` is skipped when no configuration is loaded (a snapshot has none).

Inputs already available, no new API needed:

- `configLoader.getConfig().roles` — declared roles (normalized lowercase).
- `configLoader.getConfig().relations` — `Record<sourceRole, Record<targetRole, Record<primaryType, { reverse }>>>`.
- `graph.getAllItems()` — `Item[]` with `.role`.
- `graph.getRelationships(id)` / the stored edges — `ItemRelationship.type` is the **canonical** type after merge, so a reverse-authored edge is stored under its primary.
- `configLoader.getDeclaredRelationTypes()` — a `Set` of primaries **and** reverses, lowercased (see its body); for the unused-type rule the primaries alone are needed, so the rule reads `getConfig().relations` directly rather than that helper.

Measured on the example site (2026-12-06): the `constraint` role is declared and named by **no** `relations` entry — five `CON-*` items, zero edges. Declared types `refines` and `conflicts_with` are authored nowhere. Twelve names look unused only because they are auto-derived reverses (`addressed_by`, `characterizes`, …), which is why the rule must compare primaries, not the `getDeclaredRelationTypes()` set.

## Goals / Non-Goals

**Goals:**
- Report a declared role that no relation names (source or target).
- Report a declared relation type the graph never authors, counting a reverse as use.
- Both non-blocking: warning and info respectively.

**Non-Goals:**
- Reporting isolated *items* — `query isolated` owns that; the new rules name the *declaration*.
- Reporting a role that is declared, connected, but happens to have no items — that is `matrix-row-role-empty`'s neighbourhood (an empty matrix row) and depends on the matrix, not on the role graph.
- Judging modelling ("constraints *should* have edges"). The rule reports the declaration is unexercised; whether that is wrong is the project's call.
- Any change to `validate`, the graph, or the configuration schema.

## Decisions

### Dead-end role: a role `relations` never names

A role is connected when at least one `relations` entry names it as a **source** or a **target**. Only a role named by neither is a dead end.

**Alternative considered:** report a role that is a source but never a target (or vice versa). Rejected — an asymmetric role is a legitimate modelling choice (a `use_case` leads to a requirement; nothing leads to a use case), so flagging half-connected roles would be noise. The example site's `use_case` is source-only by design.

### Unused type: compare primaries, count a reverse as use

`relations` declares types via `primary -> { reverse }`. The graph stores canonical types, so an edge carries the primary. "Used" therefore means: some stored edge's type equals a declared primary, **or** equals that primary's declared reverse (a case that should not survive canonicalization, but is counted so a mis-canonicalized edge is not misreported).

Comparing against `getDeclaredRelationTypes()` would be wrong: it includes every reverse spelling, so twelve auto-derived names (`addressed_by`, `characterizes`, …) would each look like an unused declaration. The rule reads `getConfig().relations` and collapses to primaries.

**Alternative considered:** compare the graph's type multiset against the set of *permitted* types per role pair. Rejected as over-build — an edge that survives to the graph is already a permitted pair; the question here is only "does the declaration have any edge", which the stored types answer.

### Severities: warning for the role, info for the type

A dead-end role is more likely a real omission (a role added with intent to trace, with the relations forgotten) than an unused type is — a project may declare a type for authors to grow into. So the role is `warning`, the type `info`. Neither fails by default; `--max-warnings` raises the bar if a project wants to.

### One rule or two?

Two rules, not one, because they read different halves of `relations` and a project may want to gate one and not the other (`--max-warnings` counts warnings, so a role warning and a type info differ in effect). The catalogue is already per-condition; keeping them separate preserves that.

## Risks / Trade-offs

- **[A project declares a type for future authors]** → It reports an `info`, which never fails a run; the finding is advisory.
- **[A project declares a role it keeps documentation-only]** → The warning is correct — the role *is* unexercised — and the project can accept or raise the bar. Suppressing it entirely would need a config knob; not built until asked.
- **[`relations` empty]** → Every role is reported. Correct: no role can be connected. A configuration that declares roles but no relations is a real gap, not a false positive.
- **[A playbook/snapshot lint run without a config]** → Both rules are `config`/`both` scope and are skipped, matching the existing guidance-page rule. No new behaviour for snapshot runs.
- **[Reverse-name false positives]** → Avoided by comparing primaries; pinned by a scenario and a test.
