## Context

See proposal.md — Why. The partial-to-page map is built once per
`contentClassified` event in `registerContentClassifier`, then consumed by
`buildXref` (relationship macros) and by the matrix `LinkResolver` via
`this.partialPageMap`. Both look the target up by version:

- `buildXref`: `partialPageMap.get(partialTargetKey(...))?.find((target) => !item.version || !target.version || target.version === item.version)`
- `LinkResolver.resolvePartialTarget`: the same `.find(...)` predicate.

So the consumer already filters by version; the producer was the only place
that threw the version away. Deduplicating on `sourceFile` alone means the
multi-version candidate list never contains a second version to match against,
and `.find` returns `undefined`, which `buildXref` turns into the
same-page `xref:#ID` fallback.

## Goals / Non-Goals

**Goals:**
- The partial page map holds one target per (page path, version) rather than
  one per page path.
- Existing consumers need no change — they already filter by version.

**Non-Goals:**
- Changing `partialTargetKey`; the map key is already correct (it is scoped to
  the partial, not the including page).
- Changing the fallback behavior for genuinely unresolved partials.

## Decisions

**Extend the dedup predicate, do not change the map key.** The map is keyed by
the *partial* (`component:module:partialPath`); the value is the list of pages
that include it. Making the key version-aware would be wrong: a partial has no
version of its own, and the same partial is included from many pages and
versions. The list is the right place for the version dimension, and the
predicate that guards the push is where the version was dropped.

**Match on `version` equality, consistent with the consumers.** The
`.find(...)` predicate treats a missing version on either side as "match
anything". The dedup mirrors that: two targets collapse only when both their
`sourceFile` and `version` are equal. A page without version metadata still
dedups against another version-less page for the same path, preserving the
prior single-version behavior.

## Risks / Trade-offs

- [A build that publishes the same page path at two versions now keeps two
  entries, so a version-less target could match either] → The `find` predicate
  prefers an exact match; only an item with no version of its own falls through
  to the first candidate, which is the prior behavior for version-less builds.
- [Larger target lists for multi-version sites] → Bounded by the number of
  versions; negligible against the file scan that builds the map.

## Migration Plan

None. Internal map only; no public API, config, or output-schema change.
