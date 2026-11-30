## 1. Fix the version-blind dedup

- [x] 1.1 Extend the partial page map push guard in `registerContentClassifier` to compare `version` as well as `sourceFile`, so each component version keeps its own target entry
- [x] 1.2 Confirm `buildXref` and `LinkResolver.resolvePartialTarget` need no change (both already filter by version via `.find(...)`)

## 2. Regression coverage

- [x] 2.1 Add an Antora extension test that builds two versions of the same component, each including the same partial, and asserts both versions resolve the partial-defined item to their own including page
- [x] 2.2 Confirm the test fails when the version check is removed and passes with it

## 3. Verify and document

- [x] 3.1 Run `pnpm exec tsc -p tsconfig.test.json` and the extension + matrix test files
- [x] 3.2 Sync the delta specs into `openspec/specs/traceability-links-macro/spec.md` and `openspec/specs/matrix-item-linking/spec.md`
