## 1. CLI surface

- [x] 1.1 Add a `[playbook]` argument to `stats`, branch on `options.input` first and `playbook` second, and verify `stats -i <dir>` output is unchanged
- [x] 1.2 Widen the no-input error to name both `-i/--input` and a playbook path, and verify `stats` with neither exits non-zero with that message
- [x] 1.3 Add the mutual-exclusion check so a playbook with `-i` exits non-zero naming the conflict, and verify with a test
- [x] 1.4 Confirm `stats --help` lists the playbook argument alongside `-i/--input`

## 2. Playbook graph

- [x] 2.1 Wire the playbook branch to `harvestIntoGraph(extension, playbook)` and verify against this repository that `stats antora-playbook.yml` reports 457 items and 537 relationships (the local `stats -i examples/tracer/modules` sees 456 — the playbook's `examples/demo` source lies outside that path)
- [x] 2.2 Verify a two-component fixture with a cross-component relationship summarizes both components
- [x] 2.3 Verify a two-component fixture defining the same ID in both components counts both items and does not fail

## 3. Diagnostics

- [x] 3.1 Verify a playbook path that does not exist exits non-zero naming the path
- [x] 3.2 Verify a missing Antora optional dependency surfaces a load error naming the module

## 4. Documentation

- [x] 4.1 Update the `stats` entry in `examples/tracer/modules/ROOT/pages/reference/cli.adoc` to document the playbook form
- [x] 4.2 Check `how-to/troubleshooting.adoc` and any page naming `stats -i` for stale single-input wording

## 5. Verification

- [x] 5.1 Add tests covering: playbook statistics, cross-component counting, same ID in two components, mutual exclusion, missing playbook, and the `-i` regression
- [x] 5.2 Run `pnpm test` and confirm the suite passes
- [x] 5.3 Run `pnpm run lint` and confirm no new findings
- [x] 5.4 Build the example site with `pnpm exec antora antora-playbook.yml` and confirm the self-traceability graph is unchanged
