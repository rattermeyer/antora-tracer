## Why

When a site publishes two versions of a component that share the same page and
partial paths, the partial-to-page target map deduplicates on `sourceFile`
alone. The page path is identical in both versions, so every version after the
first is dropped, and `buildXref` (and the matrix `LinkResolver`) falls back to
a same-page fragment for the dropped version. The generated link then points at
`#DC-0001` on a page that does not define it, producing a `possible invalid
reference` message and a broken HTML link. A single-version build never
collides, so the defect only surfaces on multi-version sites.

## What Changes

- Deduplicate partial page targets by `sourceFile` **and** `version`, so each
  component version keeps its own target entry.
- Add a regression test that builds two versions of the same component, each
  including the same partial, and asserts both versions resolve the
  partial-defined item to their own including page rather than a same-page
  fragment.

No public API, configuration, or CLI-option change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `traceability-links-macro`: the "Cross-module and cross-component xref
  resolution" requirement gains a multi-version obligation — partial target
  lookup SHALL retain one target per component version instead of one per page
  path.
- `matrix-item-linking`: the "Matrix links resolve partial-defined items to
  rendered pages" requirement gains the same multi-version obligation for the
  matrix `LinkResolver` target map.

## Impact

- `src/antora-extension.ts` — partial page map dedup key (version-aware).
- `test/antora-extension.test.ts` — multi-version regression test.
- `openspec/specs/traceability-links-macro/spec.md` — multi-version scenario.
- `openspec/specs/matrix-item-linking/spec.md` — multi-version scenario.
