## 1. Require the paths

- [ ] 1.1 Change `diff`'s `--from` and `--to` to required options, matching `diff-graphs` — verify bare `antora-tracer diff` exits non-zero naming the missing options

## 2. One-sided input

- [ ] 2.1 Verify `diff --from <path>` alone exits non-zero naming the missing `--to`
- [ ] 2.2 Verify `diff --to <path>` alone exits non-zero naming the missing `--from`

## 3. Preserve behaviour

- [ ] 3.1 Verify `diff --from <a> --to <b>` is unchanged, and `--json` still yields the delta
- [ ] 3.2 Verify `diff --from . --to .` is accepted (self-comparison still expressible)
- [ ] 3.3 Verify `diff-graphs` is unchanged

## 4. Documentation

- [ ] 4.1 Update the `diff` entry in `examples/tracer/modules/ROOT/pages/reference/cli.adoc` to state both paths are required
- [ ] 4.2 Add a line to `how-to/diff-versions.adoc` that a bare `diff` errors

## 5. Verification

- [ ] 5.1 Add tests for `diff` with no path and with one path, and keep the two-path test
- [ ] 5.2 Run `pnpm test` and confirm the suite passes
- [ ] 5.3 Run `pnpm run lint` and confirm no new findings
- [ ] 5.4 Run `vale --config src/vale/.vale.ini` on the changed prose pages
