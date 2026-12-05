## Why

The parser already computes diagnostics that no consumer reads. `DocumentParser` emits five warning classes — `invalid_attribute`, `missing_role`, `unknown_role`, `unmatched_fence`, `unresolved_include` — and the same-file `duplicate_id` error. The CLI's `validate` command keeps only `result.errors` from the local-input path; the playbook harvest (`harvestIntoGraph`) discards the entire parse result; the Antora build reads only `duplicate_id`. A malformed item header, an unmatched fence that makes the rest of a file verbatim, an unresolvable `include::`, or a missing role is therefore invisible in every delivered surface. An author who writes a broken item gets a clean build and a green CI, and the item is simply absent from the graph.

The playbook form of `validate` is worse: it reports `parserErrors = []` unconditionally, so a same-file duplicate ID passes validation when the graph is harvested from a playbook but fails when the same files are read through `-i`. The two input modes disagree on whether the same source is valid.

## What Changes

- `harvestIntoGraph` returns the accumulated parser diagnostics (warnings and errors) instead of `void`, so the playbook path has the same information the local path already has.
- `antora-tracer validate` reports parser warnings in both input modes, alongside the graph warnings it already prints. Parser `duplicate_id` errors reach the failure set in playbook mode, as they already do in `-i` mode.
- The Antora build logs every parser warning with `file:line` instead of only collecting `duplicate_id`.
- Parser warnings stay non-fatal: they do not change the exit code and do not fail the build. Only parser errors (`duplicate_id`) fail, matching today's `-i` behavior.
- Documentation of `validate` and the processing pipeline states that parser diagnostics are surfaced.

**BREAKING**: none. Warning output grows on stderr/stdout; exit codes are unchanged.

## Capabilities

### New Capabilities

- `parser-diagnostics-surfacing`: how parser-produced warnings and errors reach the CLI `validate` command and the Antora build, in both local-input and playbook-harvest modes.

### Modified Capabilities

- `cli-validate`: the command's reported set gains parser warnings; playbook mode gains parser errors.
- `cli-playbook-input`: a playbook harvest surfaces parser diagnostics the same way local input does.

## Impact

- `src/SiteGraph.ts` — `harvestIntoGraph` return type and accumulation.
- `src/cli.ts` — `validate` action wiring for both branches.
- `src/antora-extension.ts` — `processAsciiDocFile` logging.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc`, `explanation/processing-pipeline.adoc` — documented behavior.
- Tests: `test/cli.test.ts`, `test/antora-extension.test.ts`, `test/playbook-input.test.ts`.