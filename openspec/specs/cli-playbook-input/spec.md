# CLI Playbook Input

## Purpose

Let the graph-building CLI commands `matrix`, `validate`, and `query` source their graph from an Antora playbook, so a multi-source project works across every component and repository the playbook aggregates instead of a single local `-i` path.

## Requirements

### Requirement: validate accepts a playbook

The `validate` command SHALL accept an Antora playbook path as an alternative to `-i/--input`, and SHALL validate the graph built from every component and repository the playbook aggregates.
The command SHALL report the parser warnings and errors produced by the harvested files, exactly as the local-input form does, so the two forms agree on whether the same source is valid.

#### Scenario: Validate a multi-source playbook

- **WHEN** `antora-tracer validate antora-playbook.yml --config traceability.yml` is run against a playbook aggregating components from multiple repositories
- **THEN** the command SHALL validate the items and relationships from every aggregated component
- **AND** the summary item count SHALL equal the total across them

#### Scenario: Same ID in two components stays distinct

- **WHEN** two components each define an item with the same ID
- **AND** the playbook aggregates both
- **THEN** both items SHALL be present in the graph as distinct items
- **AND** no duplicate-ID error SHALL be reported

#### Scenario: Same-file duplicate fails validation

- **WHEN** one harvested file defines the same ID twice
- **THEN** the command SHALL report a duplicate-ID error naming both definitions
- **AND** exit non-zero, the same as the local-input form

#### Scenario: Harvested parser warnings are reported

- **WHEN** a harvested file produces a parser warning
- **THEN** the command SHALL report it with its file and line
- **AND** exit 0 when no errors were found

#### Scenario: Local input is unchanged

- **WHEN** `antora-tracer validate -i <dir>` is run
- **THEN** its output and exit code SHALL be unchanged

### Requirement: an empty harvest is not a pass

When a playbook harvest yields no items, the `validate` command SHALL exit with a non-zero code and SHALL state that the harvest produced no items, rather than reporting that validation found no errors.

#### Scenario: No matching reference

- **WHEN** the playbook's content source matches no reference — a git repository with no commits, or a branch that does not exist
- **THEN** the command SHALL exit non-zero
- **AND** the output SHALL state that no items were harvested
- **AND** the output SHALL NOT report "No validation errors found"

#### Scenario: Empty playbook content

- **WHEN** the playbook aggregates content but no file defines an item
- **THEN** the command SHALL exit non-zero
- **AND** the output SHALL state that no items were harvested

#### Scenario: A local directory with no items still passes

- **WHEN** `validate -i <dir>` is run on a directory whose files define no items
- **THEN** the existing behavior SHALL be unchanged and the command SHALL report the zero-item summary

### Requirement: matrix accepts a playbook

The `matrix` command SHALL accept an Antora playbook path as an alternative to `-i/--input`, and SHALL generate the matrix from the graph built from every component and repository the playbook aggregates.

#### Scenario: Generate a matrix from a playbook

- **WHEN** `antora-tracer matrix antora-playbook.yml -t requirements-to-design -f html` is run
- **THEN** the matrix SHALL be generated from the harvested graph
- **AND** SHALL include rows and links from every aggregated component

#### Scenario: Cross-component link appears in the matrix

- **WHEN** an item in one component traces to an item in another component
- **AND** the playbook aggregates both
- **THEN** the matrix cell for the pair SHALL show the link

#### Scenario: Local input is unchanged

- **WHEN** `antora-tracer matrix -i <dir> -t <type>` is run
- **THEN** its output SHALL be unchanged

#### Scenario: Neither input names both

- **WHEN** `matrix` is run with neither a playbook nor `-i/--input`
- **THEN** the command SHALL exit non-zero with an error naming both accepted inputs

### Requirement: query accepts a playbook

The `query` command group SHALL accept an Antora playbook via `--playbook <path>`, and SHALL answer each subcommand from the graph built from every component and repository the playbook aggregates.

#### Scenario: Query a multi-source graph

- **WHEN** `antora-tracer query --playbook antora-playbook.yml reverse REQ-001` is run
- **THEN** the result SHALL cover every component the playbook aggregates, not only a single local directory

#### Scenario: Applies to every subcommand

- **WHEN** `--playbook` is supplied with any `query` subcommand
- **THEN** that subcommand SHALL resolve items and relationships from the harvested graph

#### Scenario: The playbook option is listed in help

- **WHEN** `antora-tracer query --help` is run
- **THEN** the output SHALL list `--playbook <path>`

#### Scenario: Local default is unchanged

- **WHEN** no `--playbook` is supplied
- **THEN** the command SHALL scan the local input as before

### Requirement: playbook and other graph sources are mutually exclusive

Each command SHALL reject a playbook combined with another graph source, exiting non-zero with an error naming the conflict.

#### Scenario: Playbook and input

- **WHEN** a playbook path and `-i/--input` are both given
- **THEN** the command SHALL exit non-zero with an error stating that only one may be used

#### Scenario: Playbook and snapshot

- **WHEN** `query` is given both `--playbook` and `--snapshot`
- **THEN** the command SHALL exit non-zero with an error stating that only one may be used

### Requirement: help documents both inputs

The `matrix` and `validate` help SHALL list the playbook argument alongside `-i/--input`, and the `query` help SHALL list `--playbook`.

#### Scenario: Help lists the playbook form

- **WHEN** `antora-tracer validate --help` is run
- **THEN** the output SHALL show the playbook argument
- **AND** SHALL show `-i/--input`
