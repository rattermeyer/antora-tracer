## 1. Parser support

- [x] 1.1 Add an optional include resolver to `ParserOptions` with signature `(target: string, fromFile: string) => string | undefined`, and verify an existing parser call without it behaves unchanged by running the current test suite
- [x] 1.2 Add the optional content-origin field to `Item` in `src/types.ts` and verify snapshot serialization still round-trips by running the graph-snapshot tests
- [x] 1.3 Implement include resolution in the item body extraction in `src/DocumentParser.ts`, replacing each resolvable `include::` directive with the referenced text, and verify with a unit test that a body of `include::x.adoc[]` yields the file's text

## 2. Bounds and diagnostics

- [x] 2.1 Add a nesting depth limit and cycle detection, and verify a self-including partial terminates with a warning naming the item and file
- [x] 2.2 Preserve an unresolvable `include::` directive in the content and emit a warning naming the item and target, and verify with a unit test that a missing partial keeps the directive and warns
- [x] 2.3 Verify that with no resolver supplied, content is byte-identical to the pre-change output and no resolution warning is emitted

## 3. Position fidelity

- [x] 3.1 Keep the item's `sourceFile` and `sourceLine` pointing at the item header when the body came from an include, and verify with a unit test
- [x] 3.2 Record the content-origin file on the item when the body came from an include, and verify it is absent for a literal body
- [x] 3.3 Register relationship macros found in included text as relationships of the including item, reporting the item header's line, and verify with a unit test that a `leads_to:` macro in a partial registers against the item

## 4. Wiring

- [x] 4.1 Build the resolver in `RequirementsTraceability.processFiles` from the `{ path, content }` set it already receives, and verify a multi-file run resolves a cross-file include
- [x] 4.2 Build the resolver in the Antora extension from the content catalog's partials, reusing the existing `partialTargetKey` normalization, and verify a site build resolves an included item body
- [x] 4.3 Verify the CLI path resolves includes by running `antora-tracer process` on a fixture with an included item body

## 5. Verification

- [x] 5.1 Add tests covering: single include, include with surrounding prose, nested include, cycle, depth limit, missing target, no resolver, and a relationship macro inside included text
- [x] 5.2 Run `pnpm test` and confirm the suite passes
- [x] 5.3 Rebuild the example site with `node examples/run-example.js` and confirm the eight `QA-0xx` items and `ARC-002` no longer have `include::` as their content
- [x] 5.4 Confirm no item in the exported graph has content beginning with `include::`
