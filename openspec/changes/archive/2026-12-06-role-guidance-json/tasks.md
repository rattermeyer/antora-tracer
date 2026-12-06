## 1. Structured output

- [x] 1.1 Add a `--json` option to the `role-guidance` command and a branch that writes a single JSON object (`role`, `page`, `idPrefix` when present, `content` only when `--content` is given) to stdout; verify `role-guidance requirement --json` prints one parseable object and `--json --content` adds the body.
- [x] 1.2 Verify a role whose guidance declares no `idPrefix` omits the field from the object rather than emitting `null`, and that the prose path (`role-guidance requirement`) still prints the same `page:` / `idPrefix:` lines.

## 2. Adopt in the skill

- [x] 2.1 Update `skills/write-item/SKILL.md` step 2 to run `role-guidance <role> --json --content` and parse the JSON object instead of the prose lines; verify the documented command matches `antora-tracer role-guidance --help`.

## 3. Tests

- [x] 3.1 Add a CLI test that runs the binary with `--json` and asserts the object fields (role, page, idPrefix), plus a case for the omitted `idPrefix`; verify the suite passes.

## 4. Documentation

- [x] 4.1 Add the `--json` and `--content` rows to the `role-guidance` option table in `reference/cli.adoc` with a JSON example, one sentence per line; verify the example site still builds (`pnpm exec antora antora-playbook.yml`).
