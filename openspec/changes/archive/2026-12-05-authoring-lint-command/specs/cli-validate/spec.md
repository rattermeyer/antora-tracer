## MODIFIED Requirements

### Requirement: CLI exposes a validate command
The CLI SHALL provide a `validate` command that reads AsciiDoc source files (via `-i/--input`) and the traceability configuration (via `--config`) and reports validation errors.
The command SHALL also report the parser warnings produced while reading those files.
`validate` SHALL remain the command that fails on a dangling reference, invalid relation, duplicate ID, cycle, or unmet workflow requirement; it SHALL NOT report a legal but suspicious condition — that is `lint`'s job.
No Antora build SHALL be required.

#### Scenario: Valid input reports no errors
- **WHEN** user runs `antora-tracer validate -i docs/ --config traceability.yml` on a site with no invalid relationships
- **THEN** the command reports no validation errors
- **AND** exits with code 0

#### Scenario: Parser warnings are reported alongside graph warnings
- **WHEN** the validated files produce parser warnings
- **THEN** the command reports each warning with its file and line
- **AND** exits with code 0 when no errors were found

#### Scenario: Invalid relation type is reported
- **WHEN** a relationship uses a relation type that is not configured for the source-target role pair
- **THEN** the command reports it as an error naming the source and target item IDs with roles, the invalid relation type, and the list of allowed alternatives
- **AND** exits with a non-zero code

#### Scenario: Dangling reference is reported
- **WHEN** a relationship references a target item that does not exist
- **THEN** the command reports it as an error naming the file, line, and the missing target
- **AND** exits with a non-zero code

#### Scenario: An existing lowercase target is not reported dangling
- **WHEN** a relationship targets a lowercase ID and that item exists in the graph
- **THEN** no dangling-reference error SHALL be reported for it

#### Scenario: Circular reference is reported
- **WHEN** the graph contains a cycle, including a self-referencing relationship
- **THEN** the command reports the circular reference
- **AND** exits with a non-zero code

#### Scenario: Duplicate item ID is reported
- **WHEN** the same item ID is defined more than once, whether the repeated definitions are in one file or across files
- **THEN** the command reports it as an error naming the duplicate ID and the file and line of both definitions
- **AND** exits with a non-zero code

#### Scenario: Unmet workflow requirement is reported
- **WHEN** the configuration declares `validation.<role>.<status>.requiresRoles`
- **AND** an item has that role and status but has no relationship to an item of a required role
- **THEN** the command reports it as an error naming the item, its role and status, and the required role
- **AND** exits with a non-zero code

#### Scenario: Satisfied workflow requirement passes
- **WHEN** an item's status matches a configured rule
- **AND** the item has a relationship, in either direction, to an item of each required role
- **THEN** the command reports no error for that item