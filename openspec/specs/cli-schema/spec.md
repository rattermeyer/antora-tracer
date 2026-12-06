# cli-schema

## Purpose

Expose the CLI's own command tree — commands, positional arguments, options,
`--json` availability, and the exit-code vocabulary — as one machine-readable
JSON document, derived from the registered command tree so a consumer can
discover capability without scraping help text.

## Requirements

### Requirement: A schema command dumps the command tree

The CLI SHALL provide a `schema` command that writes one JSON document to
standard output describing every registered command: its name, description,
full command path, nested subcommands, positional arguments, options, and
whether it accepts `--json`.

#### Scenario: The document lists every command

- **WHEN** `antora-tracer schema` is run
- **THEN** standard output is a single JSON document
- **AND** it contains an entry for every command the CLI registers, including
  nested ones such as `query reverse` and `preset init`

#### Scenario: Each command entry carries its arguments and options

- **WHEN** the entry for a command with a positional argument and a value-taking
  option is read, for example `role-guidance`
- **THEN** the entry names the argument with whether it is required
- **AND** it names each option with its flags and description
- **AND** it records whether the option takes a value

#### Scenario: Fixed-choice options list their values

- **WHEN** an option declares a fixed choice set, for example `--format`
- **THEN** the option entry lists those choices

#### Scenario: --json availability is recorded

- **WHEN** a command accepts `--json`
- **THEN** its entry records that, so a consumer can tell which commands emit
  machine-readable output

#### Scenario: Schema accepts --json for symmetry

- **WHEN** `antora-tracer schema --json` is run
- **THEN** its output is identical to `antora-tracer schema` without the flag

### Requirement: The dump is derived from the registered command tree

The document SHALL be produced by reading the command tree the CLI registers, not
a second hand-maintained list, so it cannot drift from the commands that actually
exist.

#### Scenario: A registered command appears without a separate edit

- **WHEN** a command is registered on the Commander program
- **THEN** it appears in the schema output without any change to a schema-specific
  list
- **AND** a command that is not registered does not appear

#### Scenario: The failure path follows the error contract

- **WHEN** `schema` fails for any reason
- **THEN** it follows the CLI error contract: a non-zero exit with the reason on
  standard error, and the error envelope under `--json`

### Requirement: The document carries the exit-code vocabulary

The schema document SHALL state the exit-code vocabulary once at its root — the
codes `0`, `1`, and `2` and what each means — so a consumer reading the dump
learns how to interpret a run's exit status along with the commands.

#### Scenario: Exit codes are documented in the dump

- **WHEN** the schema document is read
- **THEN** it maps `0` to success, `1` to a completed run that found a problem,
  and `2` to a rejected invocation
