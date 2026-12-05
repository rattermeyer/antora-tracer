## 1. validate

- [x] 1.1 Add `.argument("[playbook]", …)` to `validate` and branch on `options.input` first, `playbook` second, and verify `validate -i docs` output is unchanged
- [x] 1.2 Wire the playbook branch to `harvestIntoGraph(extension, playbook)` and verify against this repository that `validate antora-playbook.yml` reports the same relationship count as `validate -i examples/tracer/modules` (541)
- [x] 1.3 Add the empty-harvest guard after harvesting — zero items exits non-zero naming the playbook — and verify a git repository with no commits fails instead of reporting a pass
- [x] 1.4 Verify `validate -i <dir>` on an item-less directory still exits 0 with the zero-item summary

## 2. matrix

- [x] 2.1 Add `.argument("[playbook]", …)` to `matrix` and branch on `options.input` first, `playbook` second, harvesting through `harvestIntoGraph`, and verify `matrix -i docs -t <type>` output is unchanged
- [x] 2.2 Verify a two-component fixture with a cross-component relationship renders the link in the generated matrix
- [x] 2.3 Verify `matrix` with neither a playbook nor `-i` still exits non-zero with the "No data in graph" error

## 3. query

- [x] 3.1 Add `--playbook <path>` to the `query` parent command and list it in `query --help`
- [x] 3.2 Extract the three inline snapshot blocks (`siblings`, `by-role`, `linked`) into one graph-resolution helper that takes `input`, `playbook`, or `snapshot`, and verify the snapshot tests in `test/query-command.test.ts` still pass
- [x] 3.3 Make the helper reject `--playbook` combined with `--snapshot` and with `--input`, exiting non-zero naming the conflict
- [x] 3.4 Verify `query --playbook antora-playbook.yml reverse <id>` resolves an item that a local scan of one directory cannot see

## 4. Mutual exclusion and help

- [x] 4.1 Add the playbook-with-`-i` conflict check to `validate` and `matrix`, matching `stats`, and verify each exits non-zero naming the conflict
- [x] 4.2 Verify `validate --help` and `matrix --help` list the playbook argument alongside `-i/--input`

## 5. Documentation

- [x] 5.1 Update the `matrix` and `validate` entries in `examples/tracer/modules/ROOT/pages/reference/cli.adoc` to document the playbook form
- [x] 5.2 Update the `query` entry in that file to document `--playbook` and its conflict with `--snapshot`/`--input`
- [x] 5.3 Update `examples/tracer/modules/ROOT/pages/how-to/query-graph.adoc` so the cross-source section shows `query --playbook` beside the snapshot workflow
- [x] 5.4 Note the git-worktree-with-a-commit requirement and the empty-harvest failure on the `validate` entry

## 6. Supersession

- [x] 6.1 Delete `openspec/changes/playbook-input-for-validate/` — this change covers `validate` and adds `matrix` and `query`; verify `openspec list` no longer shows it

## 7. Verification

- [x] 7.1 Add tests covering playbook validation with the empty-harvest guard, playbook matrix generation, `query --playbook`, the mutual-exclusion errors, and the `-i` regression for each of the three commands
- [x] 7.2 Run `pnpm test` and confirm the suite passes
- [x] 7.3 Run `pnpm run lint` and confirm no new findings
- [x] 7.4 Build the example site with `pnpm exec antora antora-playbook.yml` and confirm the self-traceability graph is unchanged
