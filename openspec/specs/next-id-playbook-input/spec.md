# next-id-playbook-input Specification

## Purpose
Let `next-id` compute the next ID from an Antora playbook — every component and repository it aggregates — matching its sibling `seed`, and count component-scoped items, whose graph key is a scoped identity rather than the authorable identifier.

## Requirements

### Requirement: next-id accepts a playbook

The `next-id` command SHALL accept an Antora playbook path as an alternative to `-i/--input`, and SHALL compute the next ID from the graph built from every component and repository the playbook aggregates.

#### Scenario: Next ID spans every component

- **WHEN** `antora-tracer next-id -p REQ <playbook>` is run against a playbook whose components hold `REQ-001` and `REQ-054`
- **THEN** the output SHALL be `REQ-055`
- **AND** SHALL NOT be `REQ-001`, the answer a single-component scan would give

#### Scenario: JSON form is unchanged

- **WHEN** `--json` is added to a playbook invocation
- **THEN** the output SHALL be `{"id":"REQ-055"}`

#### Scenario: Local input is unchanged

- **WHEN** `antora-tracer next-id -p REQ -i <dir>` is run
- **THEN** its output and exit code SHALL be unchanged

### Requirement: playbook and local input are mutually exclusive

The command SHALL reject a playbook combined with `-i/--input`, and SHALL require one of the two when no allocator is configured.

#### Scenario: Both sources given

- **WHEN** a playbook path and `-i/--input` are both given
- **THEN** the command SHALL exit non-zero with an error stating that only one may be used

#### Scenario: Neither source given

- **WHEN** `antora-tracer next-id -p REQ` is run with no `-i` and no playbook, and no `idAllocation` endpoint is configured
- **THEN** the command SHALL exit non-zero naming both accepted inputs

### Requirement: a component-scoped item counts toward the next ID

`getNextId` SHALL derive the maximum from each item's identifier, not from the key under which the graph stores it, so an item harvested with component/version scope is counted.

#### Scenario: A scoped item is counted

- **WHEN** the graph holds only `REQ-054`, stored under a component-scoped identity
- **THEN** `getNextId("REQ")` SHALL return `REQ-055`
