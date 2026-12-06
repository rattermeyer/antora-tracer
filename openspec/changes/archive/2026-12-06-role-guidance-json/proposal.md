## Why

`role-guidance` is the only CLI command an agent skill drives today, and it is
driven by string-parsing: `skills/write-item` step 2 runs
`antora-tracer role-guidance <role> --content` and reads the ad-hoc
`page:` / `idPrefix:` prose lines and the raw page body appended after a blank
line. Any wording tweak to those lines breaks the skill. The command has no
machine-readable form, so a consumer cannot get the resolved page path as data.

## What Changes

- Add `--json` to `role-guidance`, emitting one JSON object to standard output:
  the role, the resolved guidance page path, the `idPrefix` when present, and —
  only when `--content` is also given — the page body.
- Keep the existing prose output unchanged when `--json` is absent, so current
  callers and the existing `--content` behaviour are untouched.
- Adopt the flag in `skills/write-item`, replacing the string parse with a JSON
  parse in step 2.

Scope note: failure handling (a role with no guidance) is **not** changed here.
The structured error envelope on the failure path is defined by the separate
`cli-error-contract` change; this change only adds the success shape. Until that
landed, a failure keeps today's prose message and exit `1`.

## Capabilities

### New Capabilities

<!-- None. -->

### Modified Capabilities

- `role-guidance`: the "CLI resolves and reports guidance" requirement gains a
  `--json` form whose stdout is one JSON object, while the existing prose output
  stays the default.

## Impact

- `src/cli.ts`: the `role-guidance` command action gains a `--json` branch; the
  prose path is unchanged.
- `skills/write-item/SKILL.md`: step 2 switches from parsing `page:`/`idPrefix:`
  lines to parsing the JSON object.
- `test/cli.test.ts` (or `test/role-guidance.test.ts`): a test that runs the
  binary with `--json` and asserts the object, plus one asserting the prose path
  is unchanged.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc`: `--json` and
  `--content` options in the `role-guidance` section.
- No new dependency; no change to the prose output, the resolved paths, or the
  guidance pages themselves.
