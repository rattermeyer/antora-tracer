## Context

`DocumentParser.parse` receives a file's content as a string and extracts item bodies from it (`src/DocumentParser.ts`). The body extraction is byte-range based: it finds the delimiters and slices the text between them. Nothing in that path can see another file, so a body that is `include::X[]` stays a directive.

Two callers already have the file set in hand:
- `RequirementsTraceability.processFiles(files)` (`src/index.ts:193`) receives every page and partial as `{ path, content }`.
- The Antora extension builds `partialPageMap` from the content catalog (`src/antora-extension.ts:1462`).

The CLI's `collectAdocFiles` already returns pages and partials together.

See proposal.md — Why.

## Goals / Non-Goals

**Goals:**
- `Item.content` equals the text a reader sees.
- Resolution is opt-in via an injected resolver, so `DocumentParser` keeps working when used standalone.
- Cycles, depth, and missing targets are bounded and reported, never silent.

**Non-Goals:**
- Resolving AsciiDoc `include::` in any other position (outside item bodies).
- Resolving attribute-driven or conditional includes (`ifdef::`), or tag/line-range selectors on the include target.
- Changing how partials are registered as items — that path is separate and already covered by `partial-file-processing`.
- Adding a new CLI flag; resolution follows from the file set the caller already passes.

## Decisions

### Resolver injected into the parser, not a global file read
The parser gains an optional resolver function (`(target: string, fromFile: string) => string | undefined`). The extension and CLI build it from the files they already hold; a standalone parser call passes nothing and keeps today's behavior. This avoids `fs` in the parser and keeps the Antora path working from the content catalog rather than the filesystem.

**Alternative considered:** have the parser read files itself. Rejected — it would break the Antora path, where content comes from the catalog and may not exist on disk at a stable path, and would make the parser untestable without a fixture tree.

### Target resolution follows the existing partial-key convention
`include::partial$quality/qa-performance.adoc[]` and `include::ROOT:partial$quality/qa-performance.adoc[]` name the same partial by different routes. The existing `partialTargetKey(component, module, path)` already normalizes this for the partial-to-page map; resolution reuses that convention rather than inventing a second one.

### Relationship macros in included text report the item header line
A macro's line is in the included file, not the item's file. Reporting the included file's line with the item's `sourceFile` would point a reader at the wrong file, so an include-originated relationship reports the item header's line and the item's file — consistent with how header-attribute relations already report (`source-position-fidelity`: "Header-attribute relations keep the header line").

### Unresolvable include is preserved, not blanked
Dropping the directive would leave an item with empty content and no trace of why. Keeping the text and warning matches the parser's existing posture for other malformed input (`invalid_attribute`, `unmatched_fence` warnings).

### Content origin recorded on the item
`Item` gains an optional origin field naming the file the content came from. Consumers that care about provenance (matrix source links, review tooling) can use it; consumers that do not are unaffected. Absent for literal bodies.

## Risks / Trade-offs

- **[Resolving includes changes existing item content, so snapshots and exports differ]** → Expected and intended; the change is a content correction. Snapshot comparisons in tests that pin the old directive text must be updated.
- **[A partial included by many pages yields the same text in many items]** → Already true for the rendered site; the graph now matches. Item identity is still the item's own ID, not the partial.
- **[Depth limit chosen arbitrarily]** → Set it generously (the example site nests one level) and report when it trips, so the limit is visible rather than silent.
- **[Cycles in real content would previously have been invisible]** → They become a warning; the example site has none.

## Migration Plan

1. Add the resolver hook and the item origin field.
2. Implement resolution in `DocumentParser` body extraction with depth and cycle guards.
3. Wire the extension and CLI to pass a resolver built from the content catalog / collected files.
4. Add tests.
5. Rebuild the example site and confirm the eight quality items and `ARC-002` carry real content.

Rollback: the resolver is optional and injected; omitting it restores the previous behavior exactly.

## Open Questions

None.
