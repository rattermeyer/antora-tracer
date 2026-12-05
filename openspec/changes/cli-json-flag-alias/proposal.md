## Why

Survey: `../CLI-SYMMETRY-SURVEY.md`, finding 3.

Two commands emit JSON one way and four another. `matrix` and `process` produce JSON only through `-f json`; `query`, `supersession`, `diff`, and `diff-graphs` produce it through `--json`. Same intent, two contracts — a user who learned `--json` from the query commands is surprised that `matrix` rejects it, and a wrapper script that appends `--json` uniformly breaks on two of six commands.

## What Changes

- Let `matrix` and `process` accept `--json` as an alias for `-f json`, so `--json` works on every command that can emit JSON.
- When both are given, `--json` wins: it names the format unambiguously, while `-f` is the general escape hatch.
- Keep `-f json` working unchanged.

## Capabilities

### New Capabilities
- `cli-json-flag`: Every command that can emit machine-readable JSON accepts `--json`, and `matrix` and `process` accept it as an alias for `-f json`.

## Impact

- `src/cli.ts` — `matrix` and `process` gain `--json`; their format selection checks the flag first.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc` — the `matrix` and `process` entries document `--json` and its precedence over `-f`.
- `test/cli.test.ts`, `test/matrix-generator.test.ts` — coverage for `--json` on `matrix` and `process`.
- No engine change.
