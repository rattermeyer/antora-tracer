# Validate Requires Input

## Purpose

The `validate` command requires an explicit graph source and fails closed when none is given, so a CI step that loses its input path fails instead of reporting a pass over an empty graph.

## Requirements

### Requirement: validate requires an input

The `validate` command SHALL require exactly one graph source — `-i/--input <path>` or a playbook — and SHALL exit non-zero naming both when neither is given.

#### Scenario: No input fails closed

- **WHEN** `antora-tracer validate` is run with neither `-i` nor a playbook
- **THEN** the command SHALL exit non-zero
- **AND** the output SHALL name both accepted inputs
- **AND** the output SHALL NOT report that validation passed

#### Scenario: Consistent with sibling commands

- **WHEN** `validate`, `stats`, and `seed` are each run with no input
- **THEN** all three SHALL exit non-zero with an error of the same shape

#### Scenario: An explicit input is unchanged

- **WHEN** `validate -i <dir>` or `validate <playbook>` is run
- **THEN** its behaviour SHALL be unchanged

#### Scenario: A chosen empty directory still passes

- **WHEN** `validate -i <dir>` is run on a directory whose files define no items
- **THEN** the command SHALL report the zero-item summary
- **AND** exit 0, because an explicit directory is not a missing input
