## 1. Option declaration

- [ ] 1.1 Extract the `--snapshot <path>` declaration into one shared constant and apply it to all nine `query` subcommands — verify `query <sub> --help` lists `--snapshot` for every subcommand

## 2. Wiring

- [ ] 2.1 Pass `cmd.opts().snapshot` to `resolveQueryGraph` in `reverse`, `outgoing`, `impact`, `isolated`, `orphaned`, and `path` — verify `query reverse REQ-001 --snapshot <file>` answers from the snapshot and scans no local AsciiDoc
- [ ] 2.2 Verify the three existing snapshot subcommands (`siblings`, `by-role`, `linked`) still work unchanged

## 3. Guards

- [ ] 3.1 Verify `--snapshot` with `--input` exits non-zero naming the conflict, and `--snapshot` with `--playbook` likewise, on a newly-supported subcommand
- [ ] 3.2 Verify a bare `query reverse REQ-001` (no `--snapshot`) still scans local input

## 4. Documentation

- [ ] 4.1 Update the `query` entry in `examples/tracer/modules/ROOT/pages/reference/cli.adoc` to state `--snapshot` is available on every subcommand
- [ ] 4.2 Update `how-to/query-graph.adoc`'s cross-source section likewise

## 5. Verification

- [ ] 5.1 Add a test that a previously-unsupported subcommand (`reverse` and `outgoing`) reads a snapshot and one that the mutual-exclusion errors still fire
- [ ] 5.2 Run `pnpm test` and confirm the suite passes
- [ ] 5.3 Run `pnpm run lint` and confirm no new findings
- [ ] 5.4 Run `vale --config src/vale/.vale.ini` on the changed prose pages
- [ ] 5.5 Build the example site with `pnpm exec antora antora-playbook.yml` and confirm no new warnings
