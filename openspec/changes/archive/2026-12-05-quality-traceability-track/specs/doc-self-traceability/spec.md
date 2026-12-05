## MODIFIED Requirements

### Requirement: Design concepts address functional requirements
Every functional requirement (REQ) in the self-traceability example SHALL be addressed by at least one design concept (ARC item) via an `addresses:REQ-NNN[]` link.

#### Scenario: Each functional requirement has a design concept
- **WHEN** the self-traceability requirements index and architecture document are reconciled
- **THEN** every `role=requirement` item SHALL be referenced by at least one `addresses:REQ-NNN[]` link in `architecture.adoc`

#### Scenario: Quality attributes are out of scope for this requirement
- **WHEN** a `QA-0xx` item is migrated to `role=quality_attribute`
- **THEN** it is no longer in scope for this requirement
- **AND** its design coverage is expressed by the quality branch instead

### Requirement: Self-Traceability section preserves traceable items
The restructuring SHALL keep every traceable `[item]` block in its current AsciiDoc file, except where a change explicitly migrates an item to a different role or location.

#### Scenario: Traceability graph is unchanged after restructuring
- **WHEN** the example site is rebuilt after restructuring
- **THEN** the `run-example.js` script SHALL produce the same item and relationship counts
- **AND** no validation errors SHALL be introduced

#### Scenario: Quality migration accounts for its count changes
- **WHEN** the quality branch migration completes
- **THEN** the item count change SHALL equal the number of quality scenarios added
- **AND** the relationship count change SHALL equal the edges added minus the edges removed by the migration
