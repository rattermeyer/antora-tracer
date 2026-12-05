# Diff Requires Paths

## Purpose

The `diff` command requires explicit `--from` and `--to` paths, so a forgotten argument fails loudly instead of reporting a vacuous clean diff.

## Requirements

### Requirement: diff requires both paths

The `diff` command SHALL require both `--from` and `--to`, and SHALL exit non-zero naming the missing option rather than defaulting either side to the current directory.

#### Scenario: Neither path given

- **WHEN** `antora-tracer diff` is run with no `--from` and no `--to`
- **THEN** the command SHALL exit non-zero
- **AND** the output SHALL name the missing options

#### Scenario: One path given

- **WHEN** only `--from <path>` is supplied
- **THEN** the command SHALL exit non-zero naming the missing `--to`
- **WHEN** only `--to <path>` is supplied
- **THEN** the command SHALL exit non-zero naming the missing `--from`

#### Scenario: Both paths given

- **WHEN** `antora-tracer diff --from docs-v1 --to docs-v2` is run
- **THEN** its behaviour SHALL be unchanged

#### Scenario: JSON output is unchanged

- **WHEN** `--json` is added to a two-path invocation
- **THEN** the output SHALL be machine-readable JSON containing the delta

#### Scenario: A self-comparison is still expressible

- **WHEN** a user wants to compare a tree with itself
- **THEN** passing `--from . --to .` SHALL be accepted
