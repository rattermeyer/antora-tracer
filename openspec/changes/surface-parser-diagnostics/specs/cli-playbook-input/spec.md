## MODIFIED Requirements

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