## ADDED Requirements

### Requirement: query outgoing — find all items a given ID points at
The CLI SHALL provide `query outgoing <id>` that returns all items the given item references through its relationship macros — its direct outgoing edges, the mirror of `query reverse <id>`.
Output SHALL list, for each outgoing relationship, the target item's ID, its role, the relationship type, and the source file and line where the relationship is authored.

#### Scenario: Item has outbound relationships
- **WHEN** user runs `antora-tracer query outgoing DES-001` and DES-001 declares `addresses:REQ-001[]` and `addresses:REQ-003[]`
- **THEN** output lists REQ-001 and REQ-003, each with the relationship type and the source file and line

#### Scenario: Item has no outbound relationships
- **WHEN** user runs `antora-tracer query outgoing REQ-999` and no relationship is authored with REQ-999 as its source
- **THEN** output is empty (table with header only, or empty JSON array) and exit code is 0

#### Scenario: Unknown item ID
- **WHEN** user runs `antora-tracer query outgoing UNKNOWN-001` and UNKNOWN-001 does not exist as an item in the graph
- **THEN** CLI prints a warning that the item was not found and exits with code 1

#### Scenario: JSON output
- **WHEN** user runs `antora-tracer query outgoing IMP-001 --json`
- **THEN** output is a JSON array where each element contains the target item and the relationship, matching the `Item` and `ItemRelationship` interfaces
