## Context

See `proposal.md` for motivation and `specs/item-header-syntax/spec.md` for the observable contract.

Items are authored as `[#ID, item, ...]` or, optionally, `[.tracer#ID, item, ...]`. The extension already rewrites item headers in the in-memory content buffer before Asciidoctor converts them: `injectTitleIds` prefixes the title with the item ID and, when the item declares a `status`, appends a `tracer-status-<slug>` role class via `addRoleClassToHeader`. `renderEmbeddedItem` builds an equivalent header from scratch for `tracer:embed[...]` copies. The `tracer` role is authored-only today.

## Goals / Non-Goals

**Goals:**
- Give every rendered item block the `tracer` role class, so consumers have one stable selector.
- Keep the authored header forms, IDs, roles, titles, statuses, content, and relationships exactly as they are.
- Reach both render paths: page items and embedded copies.

**Non-Goals:**
- Change item-header syntax, parsing, or the accepted role-class grammar.
- Rewrite item headers in project source files.
- Add or change extension configuration.
- Style anything in the UI theme; this only supplies the class the theme already targets.

## Decisions

### Reuse `addRoleClassToHeader` in the existing render pass

`injectTitleIds` already visits every item header in a file and already calls `addRoleClassToHeader` for the status class. Adding the `tracer` class in the same pass needs no new scan, no new regex, and no change to the header grammar. `addRoleClassToHeader` is idempotent — it returns the header untouched when the class is already present — so an authored `.tracer` is preserved and never duplicated.

### Emit the class at render time, not at parse time

The class is a presentation concern of the rendered HTML. Adding it to the in-memory buffer leaves source files byte-identical, so the CLI lifecycle operations (`archive`, `write-item`) and the parser keep working against the authored text, and no content churn or migration is needed.

### Mirror the class in embedded copies

`renderEmbeddedItem` constructs a header rather than rewriting one, so it needs its own `tracer` entry. Keeping the two paths in step matters because an embedded copy is rendered as an item block in its own right and must satisfy the same selector.

## Risks / Trade-offs

- **A render path is missed** → Cover both the page pass and the embed path with tests asserting the class on the converted HTML.
- **Consumers keying on the absence of `tracer`** → None are known; the class was authored-only and the docs already recommend it as the item marker. The change makes the documented selector work rather than removing one.
- **Class ordering surprises a stylesheet** → Selectors match classes irrespective of order. The class is appended after the semantic role class, consistent with how the status class is already appended.

## Migration Plan

No migration required. Source files are untouched, and the rendered output only gains a class. Reverting restores the previous output; sites that had adopted `[.tracer#ID, item, ...]` keep working either way.
