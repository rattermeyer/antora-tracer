## 1. The flag

- [x] 1.1 Add `--json` to `matrix` and select JSON when it is set, taking precedence over `-f` — verify `matrix -i docs -t <type> --json` writes the JSON document to stdout
- [x] 1.2 Add `--json` to `process` with the same precedence — verify `process -i docs --json` writes the JSON document to stdout

## 2. Precedence

- [x] 2.1 Verify `matrix … --json -f csv` produces JSON, and `matrix … -f json` alone is unchanged

## 3. Regression

- [x] 3.1 Verify `query`, `supersession`, `diff`, and `diff-graphs` still accept `--json` unchanged

## 4. Documentation

- [x] 4.1 Update the `matrix` and `process` entries in `examples/tracer/modules/ROOT/pages/reference/cli.adoc` to document `--json` and its precedence over `-f`

## 5. Verification

- [x] 5.1 Add tests for `--json` on `matrix` and `process`, and for `--json` overriding `-f`
- [x] 5.2 Run `pnpm test` and confirm the suite passes
- [x] 5.3 Run `pnpm run lint` and confirm no new findings
- [x] 5.4 Run `vale --config src/vale/.vale.ini` on the changed prose page
