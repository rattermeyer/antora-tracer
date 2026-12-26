## Why

Every traceable item renders as an Asciidoctor open block, but that block carries no generic class unless the author opts in by writing `[.tracer#ID, item, ...]`. Consumers therefore have no stable selector for "an item block": the `antora-tracer-ui` theme's `.openblock.tracer > .title` rule matches only the handful of headers an author manually marked — 3 of 563 item blocks in the project's own example site. The `tracer` role exists to be that marker, yet the extension never adds it, so the documented selector only works when an author remembers to write it.

## What Changes

- The Antora extension emits the `tracer` role class on every rendered item block, whether or not the header declares it.
- An author-written `.tracer` role is left as authored — the class is never duplicated.
- Embedded item copies (`tracer:embed[...]`) carry the same class as the item they copy.
- Source files are not rewritten; the class is added to the in-memory render buffer only.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `item-header-syntax`: rendering an item block now always yields the `tracer` role class, so `[#ID, item, ...]` renders with `tracer` alongside its semantic role class. Parsing, IDs, roles, titles, statuses, content, and relationships are unchanged.

## Impact

- `src/antora-extension.ts`: the item render pass (`injectTitleIds`) and `renderEmbeddedItem`.
- `examples/tracer/modules/ROOT/pages/reference/item-macro.adoc`, `examples/tracer/modules/ROOT/pages/explanation/adr/0017-status-as-css-class.adoc`, `CHANGELOG.md`.
- `test/antora-extension.test.ts` and `test/embed-macro.test.ts`.
- No new dependencies. No CLI, config, or macro-syntax change.
