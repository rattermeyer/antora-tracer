## Why

A failed CLI command today exits `1` for every failure class and reports the
reason as colourised prose on stderr — `error: unknown option '--bogus'`,
`Item not found: NOPE`, `error: required option '-p, --prefix <prefix>' not
specified`. A caller cannot tell a bad invocation from a bad ID from a broken
config without scraping English, and `--json` changes nothing on the failure
path. Agents and CI wrappers, the CLI's growing machine consumers, have no
parseable failure contract; the success path already has one (`--json`).

## What Changes

- Define a fixed exit-code vocabulary: `0` success, `1` expected failure (the
  run completed and found a problem: a bad ID, a failing validation, a lint
  error), `2` usage error (the invocation was rejected before it ran).
  `2` matches Commander's own convention for parse failures today.
- Define a single structured error envelope for the machine-readable path:
  every command accepting `--json` emits exactly one JSON object on **stderr**
  on failure, carrying a stable `code`, a human `message`, and a small `context`
  map. **BREAKING** for a consumer that today greps the red stderr text.
- Add a `--json` flag where the failure contract must reach machine callers:
  `validate`, `stats`, `seed`, `next-id`. On success these keep
  their current stdout contract; with `--json` their success output also becomes
  a JSON document. (`role-guidance --json` ships separately in
  `role-guidance-json`; this change only guarantees the envelope on its failure
  path.)
- Emit the envelope while keeping stdout byte-identical to today: stdout carries
  the success document only, the envelope goes to stderr, so
  `cli-json-flag`'s "stdout is the JSON document alone" still holds.
- Document exit codes and the failure envelope once in `reference/cli.adoc`,
  next to the existing Output streams section.

Non-goals: a capability-dump / manifest command, CI-annotation rendering, and a
`--json` flag on commands that only ever print prose help (`preset list`,
`completion`, `skills install`). Those stay out of scope.

## Capabilities

### New Capabilities

- `cli-error-contract`: the CLI's machine-observable failure behaviour — a fixed
  exit-code vocabulary, a single structured error envelope on stderr for the
  `--json` path, and the requirement that stdout is unchanged by failure output.

### Modified Capabilities

<!-- None: `cli-json-flag` states stdout carries the JSON document alone. The
     envelope goes to stderr, so that requirement is unchanged. -->

## Impact

- `src/cli.ts`: the ~20 `console.error(chalk.red(...)) + process.exit(1)` sites
  and the Commander parse-failure path (`exitOverride`, or a wrapping layer);
  new `--json` flags on `validate`, `stats`, `seed`, `next-id`.
- Commander 12's default parse-failure exit code is `1`; producing a `2` for
  usage errors requires `program.exitOverride()` plus a re-throw/handler, or
  `configureOutput` — a decision recorded in `design.md`.
- `test/cli-*.test.ts` and any test asserting an exit code or stderr string.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc`: new exit-code table
  and envelope section.
- No new dependency; no change to the success-path output of any command.
