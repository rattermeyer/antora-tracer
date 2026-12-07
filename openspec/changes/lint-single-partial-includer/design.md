## Context

See `proposal.md` — Why.

The data this rule needs is **not in the graph**. `TraceabilityGraph` holds items
and relationships; "which pages include this partial" is derived from page source
text at build time, and in the Antora extension lives in the `partialPageMap` the
`contentClassified` handler builds. `LintContext` today is `{ graph, configLoader }`
— no file text at all.

So the rule cannot be a graph rule or a config rule. It reads a third input: the
file set. That input already exists at the call sites — `collectAdocFiles()` for
`-i`, and `SiteGraph.harvestSiteFiles()` for a playbook — and is already read there
before the graph is built (`src/cli.ts`).

Two facts fix the shape of "which pages include this partial":

```
include::partial$X[]   line-anchored, in page content, NOT inside a fence or
                       inline code span  ->  page includes partial X
partials/X.adoc        declares >= 1 [#ID, item, ...]  ->  item-defining
```

The fence exclusion is the same correction the including-page scan just took
(`fix(antora): a fenced include outline is not an including page`): a directive
shown inside `----`/`....` or `` `…` `` is documentation.

## Goals / Non-Goals

**Goals**

- One lint rule that flags an item-defining partial with more than one real includer.
- One implementation of "which pages include this partial", shared with the
  extension's link resolution, so the two can never disagree.
- A lint context that can carry source text, so future source-level rules need no
  new plumbing.

**Non-Goals**

- Any change to link resolution itself (already fixed: first including page wins).
- The `tracer:include[ID]` remedy (separate change).
- Reporting a partial whose items render nowhere (a different condition).

## Decisions

### Decision 1 — extend `LintContext` with the file set, not the graph

Add `files?: Array<{ path: string; content: string }>` to `LintContext`, populated
by the CLI from the same source it parses.

*Alternatives:* (a) put includer info in the graph — rejected, the graph is
graph-shaped and a snapshot legitimately has none of it; (b) give the rule its own
parameter path — rejected, it would bypass the rule catalogue's uniform
scope-gating. The file set is the only input this rule needs and the context is
where a rule declares its inputs.

### Decision 2 — a new `LintScope`, `"source"`, gated on the file set

`LintScope` is `"graph" | "config" | "both"`. Add `"source"`. `lintGraph` currently
skips any non-`graph` rule without a `configLoader`; extend the gate so a `source`
rule runs iff `context.files` is present (a snapshot has none). A rule that reads
files and the config together, if ever needed, would be `"source-config"` — not
introduced until a second such rule exists (YAGNI).

### Decision 3 — extract the includer scan to one helper

Move the page→partials scan (line-anchored regex + fence/inline-code skip) out of
`antora-extension.ts` into a small shared module, e.g.
`findPartialIncluders(files) -> Map<partialKey, pageRef[]>` in
`ItemBodyIncludes.ts` (already the home of include-target logic) or a new
`PartialIncluders.ts`. The extension's `partialPageMap` build calls it; the lint
rule calls it. `partialTargetKey`/`normalizePartialPath` (in `LinkResolver.ts`)
already key this map — reuse them so the keys match by construction.

*Alternative:* leave the extension scan alone and write a second scan in the rule —
rejected: two implementations of "is this a real include" is exactly the drift that
produced the fence bug.

### Decision 4 — warning severity, one finding per partial

Severity `warning`: the project still builds and links resolve deterministically.
Emit **one** finding per offending partial (not per item, not per page pair), with a
message naming the partial path, its item IDs, and the including pages. This keeps
`--max-warnings` meaningful. `lint` exits 0 by default; the rule is a nudge, and
`--max-warnings` is the lever for teams that want it to fail.

## Risks / Trade-offs

- **The file set is the raw source, but the extension sees Antora post-aggregation
  content.** A `-i` and a playbook run can differ in which files exist (includes
  resolved elsewhere, excluded components). → The rule reports what the given file
  set contains; the playbook path already filters `excludeComponents`. Accept the
  difference rather than unify: it mirrors how every other lint rule reads a
  concrete input.
- **Version-scoped includers.** The extension keys includers per component version;
  a flat file set has no versions. → For lint, key by partial path only; a
  multi-version monorepo can produce a false "several includers" across versions.
  Mitigation: match the extension's keying when the file set carries component/
  version (the playbook harvest does), else fall back to path-only. Documented, not
  guessed at — see Open Question.
- **Cost.** One linear pass over page files, reusing the parse the CLI already does.
  No new I/O.

## Migration Plan

Purely additive: a new rule and an optional context field. Existing `lint` runs
without a `source`-scoped rule and without `files` behave exactly as before. A
project that adopts the include-once convention sees no findings; one that does not
gets a warning it can silence with `--max-warnings` or by splitting the partial.

## Open Questions

- **Cross-version keying.** Should the rule, given a file set that carries
  component/version (playbook harvest), key includers by component:version:path
  (matching the extension, no false positives across versions), and path-only
  otherwise? Deferrable: the spec's scenarios use a single version; the task list
  can start with path-only and refine.
