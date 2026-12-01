## MODIFIED Requirements

### Requirement: query impact — find all items connected to a given ID
The CLI SHALL provide `query impact <id>` that returns all items transitively connected to the given item (its connected component, excluding the item itself), following relationships in both directions.
The command SHALL accept an optional `--distance <n>` that limits results to items within `n` hops of the given item, where `--distance 1` returns its direct neighbors in either direction.
The command SHALL reject a `--distance` that is not a positive integer with a non-zero exit code.
When `--distance` is omitted, the command SHALL return the whole connected component.

#### Scenario: Item with related items
- **WHEN** user runs `antora-tracer query impact REQ-001`
- **THEN** output lists every item transitively connected to REQ-001, with its role and title

#### Scenario: Item with no related items
- **WHEN** user runs `antora-tracer query impact TST-010` and TST-010 has no relationships in either direction
- **THEN** output is empty and exit code is 0

#### Scenario: Direct neighbors only
- **WHEN** user runs `antora-tracer query impact REQ-001 --distance 1`
- **AND** REQ-001 has one incoming and one outgoing relationship
- **THEN** output lists exactly the items at the other end of those relationships
- **AND** items reachable only through a further hop are excluded

#### Scenario: Depth bounds the walk
- **WHEN** user runs `antora-tracer query impact REQ-001 --distance 2`
- **THEN** output lists items reachable in one or two hops in either direction
- **AND** items three or more hops away are excluded

#### Scenario: Invalid distance is rejected
- **WHEN** user runs `antora-tracer query impact REQ-001 --distance 0`
- **THEN** the CLI exits with a non-zero code and reports that `--distance` must be a positive integer
