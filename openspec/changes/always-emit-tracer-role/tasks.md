## 1. Emit the tracer class on rendered item blocks

- [x] 1.1 Add the `tracer` role class in the page render pass (`injectTitleIds`) and in embedded item copies (`renderEmbeddedItem`) in `src/antora-extension.ts`
- [x] 1.2 Add tests: an unmarked `[#ID, item, ...]` header renders with `tracer`; an authored `.tracer` renders exactly once; a status item carries both `tracer` and `tracer-status-<slug>`; an embedded copy carries `tracer`
- [x] 1.3 Verify the item's ID, role, title, status, and content are unchanged by the added class

## 2. Document the contract

- [x] 2.1 Update `reference/item-macro.adoc` so the `tracer` role is described as always emitted, and refresh the rendered-HTML examples
- [x] 2.2 Update `explanation/adr/0017-status-as-css-class.adoc` (the rendered example is now `class="openblock requirement tracer"`)
- [x] 2.3 Run the focused Antora extension, embed, parser, and CLI tests plus `openspec validate`
