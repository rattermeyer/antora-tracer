## 1. Carry diagnostics out of the harvest

- [x] 1.1 Widen `HarvestTarget.process`'s return type in `src/SiteGraph.ts` to a diagnostics shape (`warnings` + `errors`) and have `harvestIntoGraph` accumulate and return it, verified by a unit-level check that a fixture playbook with one warning- and one error-producing file yields both lists
- [x] 1.2 Confirm the extension's `process()` return remains assignable to that shape (build passes: `pnpm run build`)

## 2. Surface in the CLI

- [x] 2.1 In `src/cli.ts`, capture parser warnings in the `-i` branch and both warnings and errors in the playbook branch, then print them with the graph warnings — verify `validate -i <dir>` on a file with an item missing `role` prints the parser warning and exits 0
- [x] 2.2 Feed the harvest's parser errors into the same failure list as the `-i` branch — verify `validate <playbook>` on a page defining one ID twice exits non-zero naming both lines, and still exits 0 when the same ID sits in two components
- [x] 2.3 Add tests to `test/cli.test.ts` and `test/playbook-input.test.ts` covering the warning and duplicate cases above

## 3. Surface in the Antora build

- [x] 3.1 Log each parser warning in `processAsciiDocFile` with `file:line`, leaving the `duplicate_id` fatal path untouched — verify with a mock-context test in `test/antora-extension.test.ts` asserting the warn entry and a successful build
- [x] 3.2 Add a test asserting a clean build logs no parser warning

## 4. Documentation

- [x] 4.1 Update `reference/cli.adoc` (`validate`) to state that parser warnings are reported and do not affect the exit code, and that playbook mode reports parser errors
- [x] 4.2 Update `explanation/processing-pipeline.adoc` to state that parser warnings are logged during Pass 1

## 5. Verify

- [x] 5.1 Run `pnpm test` (targeted files first: cli, playbook-input, antora-extension) and `pnpm run lint`; both green (698 passing, lint clean but for a pre-existing biome schema-version info)
- [x] 5.2 Rebuild the example site (`pnpm exec antora antora-playbook.yml`) and confirm it produces no new parser warnings — diagram `include::` directives inside item bodies were producing `Unresolved include` on every figure; the resolver now leaves a non-`.adoc` target literal and silent