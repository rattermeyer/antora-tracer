## MODIFIED Requirements

### Requirement: Item headers support role classes and an ID

The system SHALL recognize `[.class#ID, item, ...]` as an item declaration equivalent to `[#ID, item, ...]` with respect to the item's ID, role, title, status, additional attributes, content, and relationships, for any single role class and for multiple role classes in one header (for example `[.tracer.status-draft#ID, item, ...]`). The recognized set of prefixes SHALL NOT be limited to the `tracer` role. Existing `[#ID, item, ...]` and `[.tracer#ID, item, ...]` declarations SHALL remain supported.

The system SHALL emit the `tracer` role class on every rendered item block, whether or not the header declares it, so that `.openblock.tracer` is a reliable selector for item blocks. An authored `tracer` role class SHALL NOT be duplicated. Emitting the class SHALL NOT alter the item's ID, role, title, status, content, relationships, or the authored header text in the source file.

#### Scenario: Parse a tracer-role item header
- **WHEN** an AsciiDoc document contains `[.tracer#REQ-001, item, role=requirement, title="Example"]` followed by a valid item block
- **THEN** the system registers one item with ID `REQ-001`, role `requirement`, and title `REQ-001 — Example`
- **AND** the item content and relationships are processed as for the equivalent existing header

#### Scenario: Parse a header carrying an additional role class
- **WHEN** an AsciiDoc document contains `[.tracer.status-draft#REQ-001, item, role=requirement]` followed by a valid item block
- **THEN** the system registers one item with ID `REQ-001` and role `requirement`
- **AND** the item content and relationships are processed as for the equivalent `[.tracer#REQ-001, item, role=requirement]` header

#### Scenario: Preserve existing item header behavior
- **WHEN** an AsciiDoc document contains `[#REQ-001, item, role=requirement, title="Example"]` followed by a valid item block
- **THEN** the system registers the item with the same ID, role, title, status, content, and relationships as before this change
- **AND** the rendered block keeps the `REQ-001` anchor and the `REQ-001 — Example` title

#### Scenario: Render the tracer role and ID
- **WHEN** an item declared with `[.tracer#REQ-001, item, ...]` is rendered by Asciidoctor
- **THEN** the item block has the `REQ-001` anchor and the `tracer` CSS role class
- **AND** any semantic role class such as `requirement` remains present

#### Scenario: Render an item header that omits the tracer role
- **WHEN** an item declared with `[#REQ-001, item, role=requirement, title="Example"]` is rendered by Asciidoctor
- **THEN** the item block has the `REQ-001` anchor, the `requirement` CSS role class, and the `tracer` CSS role class
- **AND** the `tracer` class appears exactly once

#### Scenario: Render an item that authors the tracer role
- **WHEN** an item declared with `[.tracer#REQ-001, item, role=requirement, ...]` is rendered by Asciidoctor
- **THEN** the item block has the `tracer` CSS role class exactly once

#### Scenario: Render an item that declares a status
- **WHEN** an item declared with `[#REQ-001, item, role=requirement, status="draft"]` is rendered by Asciidoctor
- **THEN** the item block has the `tracer` CSS role class and the `tracer-status-draft` CSS role class
- **AND** the title is prefixed with the item ID

#### Scenario: Render multiple role classes and the ID
- **WHEN** an item declared with `[.tracer.status-draft#REQ-001, item, ...]` is rendered by Asciidoctor
- **THEN** the item block has the `REQ-001` anchor, the `tracer` CSS role class, and the `status-draft` CSS role class
- **AND** any semantic role class such as `requirement` remains present

#### Scenario: Render an embedded item copy
- **WHEN** an item is copied into another page with `tracer:embed[...]`
- **THEN** the rendered copy carries the `tracer` CSS role class in addition to the copied item's semantic role class

#### Scenario: Add the class to the render buffer only
- **WHEN** the extension renders an item declared without the `tracer` role
- **THEN** the `tracer` class is added to the in-memory content the extension hands to the converter
- **AND** the extension writes no file, so the authored header on disk is unchanged
