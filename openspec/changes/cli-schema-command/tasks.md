## 1. Structured walk

- [x] 1.1 Add a `CommandDescription` type and `describeCommands(command)` to `src/Completion.ts`, projecting each `Command` into `{name, path, description, arguments, options, acceptsJson, commands}` from Commander fields (`registeredArguments`, `options`, `argChoices`, `required`/`optional`); verify a unit test over a two-level `Command` lists nested commands, arguments, options, and choices.
- [x] 1.2 Derive the root's `exitCodes` from the class→code table `CliError.ts` owns plus success `0`, so the document states the vocabulary the runtime honours; verify the emitted map is `{0: success, 1: …, 2: …}`.

## 2. The schema command

- [x] 2.1 Register a `schema` command in `src/cli.ts` that prints the version, the `exitCodes` map, and `describeCommands(program)` as one JSON document; verify `antora-tracer schema` emits parseable JSON and `schema --json` is byte-identical.
- [x] 2.2 Verify the failure path follows the error contract: `schema` with no failure modes still exits `0`, and the top-level handler would render any raised `CliError` as the envelope under `--json` (covered by the contract tests).

## 3. Anti-drift test

- [x] 3.1 Add `test/cli-schema.test.ts` asserting every registered command (recursed, `help` excluded) appears in the document with a matching `path`; verify the suite passes.
- [x] 3.2 Assert a value-taking option records `takesValue: true` and a boolean flag `false`, that a fixed-choice option lists its `choices`, and that a command with a `--json` option records `acceptsJson: true`; cross-check the `acceptsJson: true` entries against each command's `--help` containing `--json`.

## 4. Documentation

- [x] 4.1 Add a `schema` section to `reference/cli.adoc` describing the document shape and one example; verify the example site still builds (`pnpm exec antora antora-playbook.yml`).
