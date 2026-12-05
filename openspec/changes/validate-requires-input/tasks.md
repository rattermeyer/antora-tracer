## 1. Fail closed

- [x] 1.1 Remove the `validate` action's exit-0 no-input branch and exit non-zero naming `-i <dir>` and a playbook when neither is given — verify bare `antora-tracer validate` exits non-zero and does not report a pass

## 2. Preserve the legitimate paths

- [x] 2.1 Verify `validate -i <dir>` is unchanged for a populated directory
- [x] 2.2 Verify `validate -i <dir>` on an item-less directory still exits 0 with the zero-item summary
- [x] 2.3 Verify `validate <playbook>` is unchanged

## 3. Consistency

- [x] 3.1 Verify `validate`, `stats`, and `seed` each exit non-zero with an error of the same shape when run with no input

## 4. Documentation

- [x] 4.1 Update the `validate` entry in `examples/tracer/modules/ROOT/pages/reference/cli.adoc` to state that an input is required

## 5. Verification

- [x] 5.1 Add a test for `validate` with no input (exit non-zero, message names both inputs) and keep the empty-directory exit-0 test
- [x] 5.2 Run `pnpm test` and confirm the suite passes
- [x] 5.3 Run `pnpm run lint` and confirm no new findings
- [x] 5.4 Run `vale --config src/vale/.vale.ini` on the changed prose page
