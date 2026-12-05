## 1. Rename

- [ ] 1.1 Rename `site-graph`'s `-o, --out <path>` to `-o, --output <path>` — verify `site-graph <playbook> --output <file>` writes the snapshot and `-o <file>` is unchanged

## 2. Confirm the old spelling is gone

- [ ] 2.1 Verify `site-graph <playbook> --out <file>` exits non-zero with an unknown-option error
- [ ] 2.2 Verify `site-graph --help` spells the long flag `--output`, and no other command still uses `--out`

## 3. Documentation

- [ ] 3.1 Update the `site-graph` entry in `examples/tracer/modules/ROOT/pages/reference/cli.adoc`
- [ ] 3.2 Update `site-graph … --out graph.json` examples in `how-to/query-graph.adoc` to `--output`
- [ ] 3.3 Record the rename under `### Changed` in `CHANGELOG.md` for the next release, marking it breaking

## 4. Verification

- [ ] 4.1 Add a test that `--output` writes and `--out` is rejected
- [ ] 4.2 Run `pnpm test` and confirm the suite passes
- [ ] 4.3 Run `pnpm run lint` and confirm no new findings
- [ ] 4.4 Run `vale --config src/vale/.vale.ini` on the changed prose pages
- [ ] 4.5 Build the example site with `pnpm exec antora antora-playbook.yml` and confirm no new warnings
