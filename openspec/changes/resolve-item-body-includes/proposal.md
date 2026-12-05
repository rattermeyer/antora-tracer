## Why

An item whose body is an `include::` directive stores the directive as its content, not the included text. Eight quality requirements and one design item in the example site are in this state today: their graph content is literally `include::ROOT:partial$quality/qa-performance.adoc[]`. Asciidoctor resolves the include when rendering, so the published site is correct — but every consumer of item content (queries, the abstraction-level review, an LLM judge, snapshots, exports) reads a directive instead of a requirement. The graph and the rendered page disagree.

## What Changes

- Resolve `include::` directives found inside an item body when the parser is given access to the referenced files, so `Item.content` holds the included text.
- Resolve nested includes, with a depth limit and cycle detection.
- Preserve the source position of an item whose body came from an include, so line reporting still points at the item header.
- Leave an unresolvable include in place as literal text and report it as a warning, so a missing partial never silently empties an item.
- Report the file an item's content came from when that differs from the item's own file.

## Capabilities

### New Capabilities
- `item-body-include-resolution`: Item content reflects the text an `include::` directive refers to, so the traceability graph holds the same requirement text the rendered documentation shows.

## Impact

- `src/DocumentParser.ts` — item body extraction gains include resolution.
- `src/index.ts` — supplies the include resolver with the file set it already receives.
- `src/cli.ts` — the file collector already reads pages and partials; the resolver uses that set.
- `src/antora-extension.ts` — the content catalog provides the partials; the resolver uses that set.
- `test/` — new tests for resolution, nesting, cycles, and unresolvable includes.
- Example site: the eight quality items and `ARC-002` gain real content once this lands, independent of the quality-track change.
