# Stats Playbook Input

## Purpose

Let the `stats` command read an Antora playbook and summarize the complete cross-source graph — every component and repository the playbook aggregates — as an alternative to a single local `-i/--input` path.

## Requirements

### Requirement: stats accepts a playbook

The `stats` command SHALL accept an Antora playbook path as an alternative to `-i/--input`, and SHALL build its statistics from every component and repository the playbook aggregates.

#### Scenario: Playbook spans repositories

- **WHEN** `antora-tracer stats antora-playbook.yml --config traceability.yml` is run against a playbook aggregating components from multiple repositories
- **THEN** the reported item counts SHALL cover the items from every aggregated component
- **AND** the total item count SHALL equal the sum across them

#### Scenario: Same ID in two components counts twice

- **WHEN** two components each define an item with the same ID
- **THEN** both items SHALL be counted
- **AND** the command SHALL NOT fail on the repeated ID

#### Scenario: Relationship summary matches the harvested graph

- **WHEN** `stats <playbook>` is run
- **THEN** the reported relationship total SHALL equal the relationship count of the harvested graph

#### Scenario: Playbook and input are mutually exclusive

- **WHEN** a playbook path and `-i/--input` are both given
- **THEN** the command SHALL exit non-zero with an error stating that only one may be used

#### Scenario: Local input is unchanged

- **WHEN** `antora-tracer stats -i <dir>` is run on a local directory
- **THEN** the output SHALL be unchanged from the current behavior

#### Scenario: Neither input is given

- **WHEN** `stats` is run with neither `-i/--input` nor a playbook
- **THEN** the command SHALL exit non-zero with an error naming both accepted inputs

### Requirement: stats help documents both inputs

The `stats` command's help SHALL list the playbook argument alongside `-i/--input`.

#### Scenario: Help lists the playbook form

- **WHEN** `antora-tracer stats --help` is run
- **THEN** the output SHALL show the playbook argument
- **AND** SHALL show `-i/--input`
