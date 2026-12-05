# CLI JSON Flag

## Purpose

Every command that can emit machine-readable JSON accepts `--json`, so one flag requests JSON on any command and a wrapper script can append it uniformly.

## Requirements

### Requirement: --json is the uniform machine-readable flag

Every command that can emit machine-readable JSON SHALL accept `--json`, and `matrix` and `process` SHALL accept it as an alias for `-f json`.

#### Scenario: JSON via the flag on a command that only had -f

- **WHEN** `antora-tracer matrix -i docs --config traceability.yml -t requirements-tests --json` is run
- **THEN** stdout SHALL be the JSON document alone

#### Scenario: process accepts --json

- **WHEN** `antora-tracer process -i docs --json` is run
- **THEN** stdout SHALL be the JSON document alone

#### Scenario: The existing spelling still works

- **WHEN** `antora-tracer matrix … -f json` is run
- **THEN** the behaviour SHALL be unchanged

#### Scenario: The flag wins over a conflicting format

- **WHEN** a command is given both `--json` and `-f csv`
- **THEN** the output SHALL be JSON, because `--json` names the format unambiguously

#### Scenario: Commands that already had the flag are unchanged

- **WHEN** `query`, `supersession`, `diff`, or `diff-graphs` is run with `--json`
- **THEN** its behaviour SHALL be unchanged
