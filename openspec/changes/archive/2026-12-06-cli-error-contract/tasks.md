## 1. Failure core

- [x] 1.1 Add `CliError` (`class`, `code`, `message`, `context`), the class→exit-code map (usage→2, expected→1, internal→1), `fail()` (writes the envelope to stderr under `--json`, else the red message), and `wantsJson(cmd)` (parsed options, else argv scan on the failure path); verify a unit test over `fail()` shows stderr-only output and both renderings.
- [x] 1.2 Call `program.exitOverride()`, wrap `program.parse` in a top-level `try/catch`, map `CommanderError` usage codes to `usage` class and exit `2`, and pass `commander.helpDisplayed`/`commander.version` through exiting `0`; verify `--help` and `--version` still exit 0 with output on stdout, and `query reverse --bogus` exits 2.

## 2. Migrate failure sites

- [x] 2.1 Replace every `console.error(chalk.red(...)) + process.exit(1)` in `src/cli.ts` with `throw new CliError(...)`, classifying each (usage for missing/mutually-exclusive-source messages, expected for "Item not found"/"No path found"/allocator errors, internal for caught `error.message`); verify the count of `process.exit(1)` sites drops to the intentional few and the suite passes.
- [x] 2.2 Verify each of `query reverse NOPE -i docs/`, `lint --snapshot x -i docs/` (mutually exclusive), and `next-id` (missing `--prefix`) exits with the spec's class code (1, 2, 2 respectively) and keeps prose on stderr without the flag.

## 3. Envelope on the machine path

- [x] 3.1 Verify `query reverse NOPE --json -i docs/` writes stdout empty and exactly one JSON envelope on stderr with `code: item-not-found` and a `context`.ID, and that without `--json` no JSON appears on either stream.
- [x] 3.2 Verify a usage error under `--json` such as `query reverse --bogus --json` exits 2 and emits the envelope on stderr.

## 4. --json on the new commands

- [x] 4.1 Add `--json` to `validate`: stdout is a JSON document of the validation errors, exit 1 on findings with no envelope; verify against sources with a dangling reference and confirm prose output is unchanged without the flag.
- [x] 4.2 Add `--json` to `stats`: stdout is the per-role/relationship JSON object; verify counts match the prose run without the flag.
- [x] 4.3 Add `--json` to `seed`: stdout is the `prefixes` JSON object; verify it matches the YAML seed for the same input.
- [x] 4.4 Add `--json` to `next-id`: stdout is `{ id }`; verify local and configured-allocator paths produce it, and an unreachable allocator exits 1 with the envelope under `--json`.

## 5. Tests

- [x] 5.1 Extend `test/cli.test.ts` with the three-class exit-code matrix and the envelope shape (one object on stderr, stdout untouched); verify the suite passes.
- [x] 5.2 Update the existing exit-code assertions that covered usage errors from 1 to 2; verify no test still expects 1 for an unknown/missing option.

## 6. Documentation

- [x] 6.1 Add an exit-code table and a "Failure output" subsection (envelope keys, stderr-only) to the Output streams area of `reference/cli.adoc`, using one sentence per line; verify the example site still builds (`pnpm exec antora antora-playbook.yml`).
- [x] 6.2 Add the `--json` row to the option tables of `validate`, `stats`, `seed`, and `next-id` in `reference/cli.adoc`; verify each documented flag exists (`antora-tracer <cmd> --help`).
