## Why

An item declared in a partial can only be reused by including the whole file, so
two pages that need the same item either include the same partial twice (the
`multiple-partial-includers` lint warning; links land on the first including page)
or duplicate the item, which the duplicate-ID gate rejects. Neither lets a page
show *one item* that lives in a page full of other items, and neither gives the
item one obvious anchor. This adds the embedding half of the include-once pattern:
include the definition once, embed the item elsewhere by ID.

## What Changes

- Add an `embed` block macro — `tracer:embed[ID]` (and the `traceability:` alias the
  other rendering macros accept) — that renders an item defined elsewhere as a
  read-only block on the current page.
- The embedded copy carries **no anchor**: the definition keeps `id="ID"`, an
  embed renders the block without the `id` so a page never carries the ID twice.
  This is what makes embedding safe where a second `include::` is not.
- An embed of an ID that is not in the graph stays literal and reports a warning,
  matching how an unresolvable `include::` in an item body behaves.
- An embed is skipped inside verbatim fences and inline code spans, like every other
  macro scan.
- The embedded copy renders the item's title and body with the same styling as its
  definition (status class included). Relationship rendering inside the copy is
  **not** re-run — it reflects the definition's own `:traceability-links:` state,
  because the graph stores one item, not one per render site.

## Capabilities

### New Capabilities

- `item-embed-macro`: the `tracer:embed[ID]` block macro — its syntax, the
  no-anchor contract, the unresolved-ID fallback, and how it interacts with the
  existing item and link passes.

### Modified Capabilities

_None._ The macro is additive; `include::` and partial processing are unchanged.

## Impact

- `src/antora-extension.ts` — a Pass 2c that expands `tracer:embed[ID]` from the
  completed graph, after Pass 1 and before link substitution.
- `src/types.ts` — `embed` joins the rendering-macro namespace list.
- `test/` — expansion, no-anchor, unresolved-ID warning, fence skip, and
  same-page-duplication guard.
- Docs: a section in `reference/traceability-macros.adoc`; the include-once section
  of `how-to/partials.adoc` gains the embed as the second half of the pattern.
- Example site: at most one demonstration; no behavior change to existing pages.

## Non-Goals

- Re-running relationship/`traceability:links[]` expansion per embed site. The graph
  has one item; a per-site render would need a per-site relationship view, which is
  a larger change with its own spec.
- Embedding across component versions. An embed resolves within the enclosing
  page's version, consistent with xrefs (REQ-249).
- Making whitespace or surrounding context configurable (callouts, title override).
  Start with the item's own title and body; add knobs only if a real need appears.
