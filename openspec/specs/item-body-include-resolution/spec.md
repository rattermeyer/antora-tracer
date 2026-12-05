# Item Body Include Resolution

## Purpose

Item content reflects the text an `include::` directive refers to, so the traceability graph holds the same requirement text the rendered documentation shows, and consumers of item content never read a directive in place of a requirement.

## Requirements

### Requirement: Item bodies resolve include directives
When the parser has access to the referenced files, an item body containing an `include::` directive SHALL store the included file's text as the item's content instead of the directive, so the graph holds the same text the rendered documentation shows.

#### Scenario: Body is a single include
- **WHEN** an item body consists of `include::ROOT:partial$quality/qa-performance.adoc[]`
- **AND** the referenced partial is available to the parser
- **THEN** the item's content is the partial's text
- **AND** the content does not contain the `include::` directive

#### Scenario: Include appears alongside other body text
- **WHEN** an item body contains prose before and after an `include::` directive
- **THEN** the item's content contains the surrounding prose with the included text in place of the directive

#### Scenario: Included text is trimmed like literal body text
- **WHEN** an item body's included text is surrounded by blank lines
- **THEN** the item's content is trimmed the same way a literal body would be

### Requirement: Include resolution handles nesting and cycles
The parser SHALL resolve includes found inside included files, SHALL limit nesting to a bounded depth, and SHALL detect a cycle rather than recursing indefinitely.

#### Scenario: Nested include resolves
- **WHEN** an item body includes a partial that itself includes another partial
- **THEN** the item's content contains the text of the innermost file

#### Scenario: Cyclic include does not hang
- **WHEN** a partial includes itself directly or through a chain
- **THEN** resolution terminates
- **AND** the cycle is reported as a warning naming the item and the file

#### Scenario: Depth limit is enforced
- **WHEN** includes nest beyond the configured depth limit
- **THEN** resolution stops at the limit
- **AND** a warning names the item and the file where it stopped

### Requirement: Unresolvable includes are preserved and reported
An `include::` directive the parser cannot resolve SHALL remain in the item's content as literal text and SHALL be reported as a warning, so a missing or unavailable partial never silently empties an item.

#### Scenario: Missing partial keeps the directive
- **WHEN** an item body includes a file that does not exist
- **THEN** the item's content still contains the `include::` directive
- **AND** a warning names the item and the unresolved target

#### Scenario: No resolver available keeps the directive
- **WHEN** the parser is used without access to the referenced files
- **THEN** item content is unchanged from the current behavior
- **AND** no resolution warning is reported

### Requirement: Source position survives include resolution
An item whose content came from an include SHALL keep its own source file and header line, and SHALL NOT report a position inside the included file.

#### Scenario: Item line still points at the header
- **WHEN** an item with an included body reports its source position
- **THEN** the reported file is the file declaring the item
- **AND** the reported line is the item header's line

#### Scenario: Included content origin is available
- **WHEN** an item's content came from an include
- **THEN** the origin file of that content is recorded on the item
- **AND** the origin is absent for an item whose body is literal text

### Requirement: Relationship macros inside included text are parsed
Relationship macros present in included text SHALL be registered as relationships of the including item, with a source position that points at the item header, because the macro's line is not in the item's own file.

#### Scenario: Relation in an included partial registers
- **WHEN** an included partial contains `leads_to:REQ-001[]`
- **THEN** the relationship is registered from the including item to `REQ-001`

#### Scenario: Relation from an include reports the item header line
- **WHEN** a relationship originates in included text
- **THEN** its reported line is the including item's header line
- **AND** its `sourceFile` is the file declaring the item
