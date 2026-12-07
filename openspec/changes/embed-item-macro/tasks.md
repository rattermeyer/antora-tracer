## 1. Macro recognition

- [ ] 1.1 Add `embed` to the rendering-macro namespace so `tracer:embed[…]` and `traceability:embed[…]` are recognized and never parsed as an inline relationship; verify the inline-macro parser ignores both spellings
- [ ] 1.2 Define the embed scan: line-anchored `(?:tracer|traceability):embed\[(.+?)\]`, skipping verbatim fences and inline code spans, with a quote-aware scan to the real closing `]`; verify a documented macro inside a `----` fence is left literal

## 2. Expansion pass (Pass 2c)

- [ ] 2.1 Add Pass 2c to `contentClassified`, after relationship-macro expansion and before link substitution; verify a page's `tracer:embed[ID]` expands when the item exists and the pass order keeps the copy's inline macros handled by Pass 3
- [ ] 2.2 Reconstruct the copy from the `Item` (title, body, role, status class) with **no** `id` attribute; verify the rendered page carries `id="ID"` zero times for an embedding-only page and the copy shows the title and status class
- [ ] 2.3 Guard recursion with a depth bound and a visited-ID set; verify self-embed and a two-item cycle terminate and warn rather than loop
- [ ] 2.4 Unresolved ID: leave the macro literal and warn naming the ID and file; verify with an unknown `NO-SUCH-ID`
- [ ] 2.5 Resolve the ID within the enclosing page's component version only; verify an item defined only in another version does not embed (stays literal)

## 3. Interaction with existing passes

- [ ] 3.1 Verify an embedded copy's title is not double-prefixed by `injectTitleIds`, and its inline relationship macros are stripped by Pass 3 exactly once
- [ ] 3.2 Verify relationship macros inside an embedded item render as at the definition, and no automatic link block is added solely because of the embed

## 4. Include-once integration

- [ ] 4.1 Verify embedding does not register an including page, so `multiple-partial-includers` does not fire when one page includes a partial and others embed its items

## 5. Documentation and example

- [ ] 5.1 Add the `tracer:embed[]` section to `reference/traceability-macros.adoc`: syntax, the no-anchor contract, the unresolved-ID warning, and the no-re-expansion rule
- [ ] 5.2 Extend the include-once section of `how-to/partials.adoc` with the embed as the second half of the pattern (include once, embed elsewhere)
- [ ] 5.3 Add at most one embed to the example site to exercise the macro end to end; confirm the Antora build renders it with no duplicate `id`
