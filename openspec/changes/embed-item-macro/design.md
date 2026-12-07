## Context

See `proposal.md` — Why.

The extension already expands block macros in a fixed pass order inside
`contentClassified` (`src/antora-extension.ts`):

```
Pass 1  parse items + relationships -> graph
Pass 2  traceability:outgoing[]/incoming[]/links[]  (relationship macros)
Pass 2b traceability:graph[]/graph-coverage[]/config-graph[]  (diagram macros)
Pass 3  strip inline relation macros; inject title IDs; unindent
```

Every macro scan shares two disciplines: it skips verbatim ranges and inline code
spans (`findVerbatimRanges` / `getInlineCodeRanges`), and it works on the
in-memory buffer, never the file on disk.

An item's block is delimited by `--` or `====` (`ItemBlockBounds`). `injectTitleIds`
is what turns `[#ID, item, title="X"]` into a titled, ID-anchored open block in the
output — the `id="ID"` a link targets comes from the header `[#ID`.

Two facts constrain the design:

- An embed needs the **definition's source text**, but `Item.content` holds only the
  body — not the header (`title`, `role`, `status`). Those live as item fields, so a
  copy can be reconstructed from the `Item`, not from re-reading the file.
- An `include::` of the same partial on two pages is exactly the duplicate-anchor
  problem: both render `id="ID"`. Embedding must not reproduce it, so the copy is
  emitted **without** the `id`.

## Goals / Non-Goals

**Goals**

- `tracer:embed[ID]` expands to a read-only copy of the item's block, no anchor.
- Reuse the existing pass scaffolding and skip ranges; add one pass (2c).
- A missing ID behaves like a missing `include::` — literal + warning.

**Non-Goals**

- Per-embed relationship rendering (one item, one relationship view).
- Cross-version embeds.
- A configurable wrapper (admonition, callout, title override).

## Decisions

### Decision 1 — a new Pass 2c, after Pass 2 and before Pass 3

Expansion runs after relationship macros (Pass 2) so a copy already contains the
definition's expanded links, and before Pass 3 so the copy's inline macros are
handled by the same substitution pass that handles the rest of the page.

*Alternatives:* expand during Pass 1 (graph incomplete — the target may be defined
in a later file); expand in Pass 3 (inline macros in the copy would already have
been stripped from the whole buffer, but the copy does not exist yet, so its macros
would survive).

### Decision 2 — reconstruct the block from the `Item`, not from file text

Emit `[#ID, item, role=…, status=…, title=…]` + the item's `content` as a fresh
open block, **minus the `#ID`** (emit `[.tracer, item, …]` or a bare attribute list
that carries `title`/role/status but no anchor). The item fields are already
normalized (`statusClass` derives the class); no second parse of the source.

*Alternative:* copy the original `blockText` from `ItemBlockBounds` and strip the
ID — rejected, it re-reads source the graph already holds and would duplicate the
header-scanning grammar.

### Decision 3 — the copy declares no anchor; the definition keeps it

The emitted header omits `#ID`. Asciidoctor then renders no `id` for the copy, so
`id="ID"` appears only where the item is defined. A link to `ID` thus resolves to
the definition, and the page carrying the copy is a display-only reuse — the same
guarantee the include-once convention gives, but for one item out of many.

*Alternative:* copy keeps the ID — rejected: duplicate IDs in one page, invalid and
breaks anchor resolution.

### Decision 4 — unresolved ID: literal + warning

If `graph.getItem(ID, component, version)` misses, leave the macro text and warn via
the same channel Pass 1 uses for a bad item header. Matches `ItemBodyIncludes`'
unresolvable-`include::` behavior, so the two "missing target" cases read alike.

### Decision 5 — no relationship re-expansion

The copy is the item's block as the graph holds it. `traceability:links[]` inside it
renders once, at Pass 2, for the definition; the embed does not re-run it. The
alternative (per-site rendering) needs a per-site relationship projection the graph
does not model — deferred, spec'd as a Non-Goal.

## Risks / Trade-offs

- **Recursion / self-embed.** An item embedding itself, or A embeds B embeds A. →
  Expand with a depth counter and a visited-ID set, exactly as `ItemBodyIncludes`
  bounds nested includes; beyond the bound, leave literal + warn.
- **Two scans agree on skip ranges but not on macro shape.** The embed regex must
  respect quoted `]` in attributes like the item header scan does. → Reuse the same
  "scan to the real closing `]`" helper the header parser uses.
- **Pass 2c ordering vs. `injectTitleIds` (Pass 3).** A copy added in 2c is a fresh
  header; Pass 3's `injectTitleIds` would run over it too. → Emit the copy already in
  final title form and mark it (or place 2c so Pass 3 sees it consistently); a test
  asserts the copy's title is not double-prefixed.

## Migration Plan

Additive. No existing page changes behavior unless it authors `tracer:embed[…]`.
`embed` joins the rendering-macro namespace list so the inline-macro parser and the
fence scanners treat it as a known macro (never an inline relationship).

## Open Questions

_None._ The anchor contract (no `id` on the copy), the fallback (literal + warn), and
the no-re-expansion rule are all fixed above; the task list does not depend on an
open choice.
