# cli-error-contract

## Purpose

Define the CLI's machine-observable failure behaviour: a fixed exit-code
vocabulary, one structured error envelope on stderr for the `--json` path, and a
guarantee that stdout stays reserved for a command's success document.

## Requirements

### Requirement: Exit code vocabulary

Every CLI command SHALL terminate with one of three exit codes that distinguish
success, a completed run that found a problem, and an invocation rejected before
it ran. The code SHALL be determined by the failure class, not by the individual
command.

- `0` — success, including success with an empty result.
- `1` — expected failure: the command ran to completion and reported a problem
  (an unknown item ID, failing validation, a lint error, an unreachable
  configured allocator, an unreadable but present file).
- `2` — usage error: the invocation was rejected before the command ran (unknown
  option, missing required option, a value outside a declared choice set, two
  mutually exclusive graph sources combined).

#### Scenario: Success exits zero

- **WHEN** a command runs and reports a result, including a legitimately empty
  one such as `query isolated` with no isolated items
- **THEN** it exits with code `0`

#### Scenario: A completed run that found a problem exits one

- **WHEN** `query reverse NOPE -i docs/` names an ID absent from the graph
- **THEN** it exits with code `1`
- **AND** the same code `1` applies to a failing `validate` and to `lint` whose
  errors exceed `--max-warnings`

#### Scenario: A rejected invocation exits two

- **WHEN** the CLI is given an unknown option (`query reverse --bogus`), omits a
  required option (`next-id` without `--prefix`), passes a value outside a
  declared choice set (`matrix -f xml`), or combines mutually exclusive sources
  (`lint --snapshot s.json -i docs/`)
- **THEN** it exits with code `2` before running the command

#### Scenario: Exit code is class-based, not command-based

- **WHEN** any command is invoked with a usage error
- **THEN** it exits `2`, regardless of which command it is
- **AND** the code is the same whether the offending argument is positional or
  supplied through a flag

### Requirement: Structured error envelope

Every command that accepts `--json` SHALL, on a non-zero exit, write exactly one
JSON object — the error envelope — to standard error, and SHALL NOT write it to
standard output. The envelope SHALL carry a stable `code` identifying the failure
class, a human-readable `message`, and a `context` object whose keys are specific
to that code. The `code` values SHALL form a fixed vocabulary documented in the
CLI reference, so a caller can branch on `code` without matching message text.

#### Scenario: Failure with --json emits the envelope on stderr

- **WHEN** `query reverse NOPE --json -i docs/` is run
- **THEN** standard output is empty
- **AND** standard error contains exactly one JSON object
- **AND** that object has `code` `item-not-found`, a `message` naming `NOPE`, and
  a `context` identifying the requested ID

#### Scenario: The envelope is absent without --json

- **WHEN** the same failing command runs without `--json`
- **THEN** standard error carries the human-readable message only
- **AND** no JSON object is written to either stream

#### Scenario: Usage errors reach the envelope under --json

- **WHEN** a usage error occurs on a command given `--json`, such as an unknown
  option or a missing required option
- **THEN** the CLI exits `2` and writes the envelope with a usage-appropriate
  `code` to standard error

#### Scenario: A code from the fixed vocabulary

- **WHEN** the envelope is emitted for any failure
- **THEN** its `code` is one of the documented values, and two failures of the
  same class carry the same `code` even when their `message` text differs

### Requirement: Failure does not disturb the success contract

A command's standard output SHALL carry only its success document, and failure
output SHALL NOT change it or interleave with it. The envelope goes to standard
error so that a caller reading stdout parses success as documented, and a caller
checking the exit code then reads the envelope from stderr.

#### Scenario: Stdout is empty or a valid document on failure

- **WHEN** any command fails with `--json`
- **THEN** standard output is either empty or a complete, valid JSON document
- **AND** the error envelope is never present on standard output

#### Scenario: Progress lines stay on stderr

- **WHEN** a command emits progress lines and then fails
- **THEN** stdout still carries only the success document (or nothing)
- **AND** the progress lines and the envelope both appear on standard error

### Requirement: --json on validation and inspection commands

The commands that report validation, statistics, and ID allocation —
`validate`, `stats`, `seed`, and `next-id` — SHALL accept `--json`, following the
same convention as the commands that already support it: on success, standard
output is the JSON document alone.

#### Scenario: validate --json emits findings as JSON

- **WHEN** `validate -i docs/ --json` runs on sources with a dangling reference
- **THEN** standard output is a JSON document listing the validation errors
- **AND** the exit code is `1`
- **AND** standard error carries no error envelope, because the command produced
  its result

#### Scenario: Envelope for a result the command could not produce

- **WHEN** a findings command is invoked but cannot produce its result, for
  example `validate -i docs/ --json` where no configuration can be loaded
- **THEN** it exits `1` (or `2` for a usage error) and writes the error envelope
  to standard error
- **AND** standard output carries no findings document

#### Scenario: next-id --json emits the allocated ID

- **WHEN** `next-id --prefix REQ -i docs/ --json` succeeds
- **THEN** standard output is a JSON object carrying the next ID string

#### Scenario: Unchanged without the flag

- **WHEN** any of these commands runs without `--json`
- **THEN** its existing output is unchanged
