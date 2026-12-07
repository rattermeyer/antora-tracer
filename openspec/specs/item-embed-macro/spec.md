# item-embed-macro Specification

## Purpose
Render an item defined elsewhere as a read-only block on another page via `tracer:embed[ID]`, so an item declared once (in a page or a partial) can appear on many pages without a second definition and without a duplicate anchor.

## Requirements

### Requirement: The embed macro renders an item defined elsewhere

The system SHALL provide a `tracer:embed[ID]` block macro, with the `traceability:` alias, that expands to the named item's rendered block — its title and body, with the item's status class applied — resolved from the completed traceability graph. The macro SHALL be recognized only inside the same component version as the containing page.

#### Scenario: An item is embedded on another page

- **WHEN** a page contains `tracer:embed[ARC-005]` and `ARC-005` is defined in that component version
- **THEN** the macro expands to `ARC-005`'s title and body as a block
- **AND** the block carries the item's status class when it declares a status

#### Scenario: The alias resolves the same item

- **WHEN** a page contains `traceability:embed[ARC-005]`
- **THEN** it expands exactly as `tracer:embed[ARC-005]` does

### Requirement: An embedded copy carries no anchor

An embedded copy SHALL NOT emit the `id` attribute, because the definition owns the item's anchor and a page must never carry the same ID twice. This is the property that distinguishes embedding from a second `include::` of the defining file.

#### Scenario: The definition keeps the anchor, the embed does not

- **WHEN** a page that defines `ARC-005` also embeds another item, and a second page embeds `ARC-005`
- **THEN** the rendered HTML SHALL contain `id="ARC-005"` exactly once, on the definition's page
- **AND** neither embedded copy SHALL contain `id="ARC-005"`

#### Scenario: Two pages embed the same item

- **WHEN** two pages each contain `tracer:embed[ARC-005]`
- **THEN** neither page SHALL carry `id="ARC-005"`

### Requirement: An unresolved embed stays literal and warns

When the embedded ID is not in the graph, the system SHALL leave the macro in place as literal text and report a warning naming the ID and the file, so a typo or a missing item never silently renders nothing.

#### Scenario: Unknown embed target

- **WHEN** a page contains `tracer:embed[NO-SUCH-ID]` and no such item exists
- **THEN** the macro SHALL remain as literal text in the rendered output
- **AND** a warning SHALL name `NO-SUCH-ID` and the source file

### Requirement: The embed scan skips verbatim content

The macro SHALL be expanded only where it is real markup: a `tracer:embed[…]` shown inside a verbatim fence or an inline code span SHALL NOT be expanded, so a page that documents the macro is unaffected.

#### Scenario: A documented macro is not expanded

- **WHEN** a page shows `tracer:embed[ARC-005]` inside a `----` fence or an inline code span
- **THEN** the macro SHALL remain literal and SHALL NOT render the item

### Requirement: An embed does not re-run relationship rendering

The embedded copy SHALL reflect the item as the graph stores it, and the system SHALL NOT re-run relationship-link expansion for the embed site. A single item has one relationship view, so `traceability:links[]` inside an embedded item renders as it does at the definition.

#### Scenario: Relationship macros inside an embedded item

- **WHEN** an embedded item's body contains `traceability:links[]`
- **THEN** the copy SHALL show the same relationship output as the definition's block does
- **AND** no additional automatic link block SHALL be added solely because of the embed

### Requirement: Embedding complements the include-once convention

The system SHALL leave `include::` include-once semantics unchanged, so an author can include an item-defining partial from one page and embed its items on others. The `multiple-partial-includers` lint rule SHALL continue to flag more than one real includer; embedding SHALL NOT count as an includer.

#### Scenario: Embed does not count as an including page

- **WHEN** one page includes an item-defining partial and three other pages embed the item by ID
- **THEN** `multiple-partial-includers` SHALL NOT fire, because only one page includes the partial
