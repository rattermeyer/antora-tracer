## Purpose

The lint catalogue reports declared roles and relation types the graph never exercises, so configuration that names something the project does not use is visible on a surface that reads both the graph and the configuration.

## ADDED Requirements

### Requirement: A declared role with no relations is reported

The lint catalogue SHALL report a role declared in `roles` that no entry in `relations` names as either a source or a target, because no item of that role can ever carry a relationship.

#### Scenario: An unconnected role is reported

- **WHEN** a role is declared in `roles`
- **AND** no `relations` source or target names it
- **THEN** a warning SHALL name the role
- **AND** SHALL state that no relation connects it

#### Scenario: A role used only as a target is not reported

- **WHEN** a role is named only as a relation target, never as a source
- **THEN** no finding SHALL be reported for it, because items of that role can still be pointed at

#### Scenario: A role used only as a source is not reported

- **WHEN** a role is named only as a relation source, never as a target
- **THEN** no finding SHALL be reported for it

#### Scenario: A fully connected role is not reported

- **WHEN** a role is named in `relations` as both a source and a target
- **THEN** no finding SHALL be reported for it

#### Scenario: A configuration with no relations reports every role

- **WHEN** `roles` is non-empty and `relations` is empty
- **THEN** every declared role SHALL be reported, because none can be connected

### Requirement: A declared relation type the graph never authors is reported

The lint catalogue SHALL report a relation type declared in `relations` that the graph never authors, comparing declared primaries against the allow-list of relation types permitted for the edge's role pair, and counting a type as used when either the primary or its declared reverse appears on an edge.

#### Scenario: An unauthored type is reported

- **WHEN** `relations` declares a type and no edge in the graph carries it or its declared reverse
- **THEN** an informational finding SHALL name the type

#### Scenario: A type used only through its reverse counts as used

- **WHEN** an edge stores the declared reverse of a type rather than the primary spelling
- **THEN** no finding SHALL be reported, because the declaration is exercised

#### Scenario: A type used on a disallowed role pair is still reported

- **WHEN** an edge carries a declared type for a role pair the configuration does not permit, so the edge is rejected or reclassified
- **THEN** the finding SHALL be based on the types the graph actually stores as accepted edges, so a rejected edge does not count as use

#### Scenario: An auto-derived reverse name is not itself a declaration

- **WHEN** a reverse name appears only as the derived counterpart of a primary
- **THEN** it SHALL NOT be reported as an unused declaration of its own

### Requirement: The new rules do not replace an existing surface

Neither rule SHALL duplicate `validate` or a query: a dead-end role is not an error (a role with no relations is legal), and the item-level view stays with `query isolated`. A finding names the *declaration* the project never exercises, not the items.

#### Scenario: Legal configuration is not an error

- **WHEN** the configuration declares a role or type the graph does not use
- **THEN** the finding SHALL be a warning for a dead-end role and informational for an unused type
- **AND** SHALL NOT fail the command's exit code by default

#### Scenario: The item-level view is unchanged

- **WHEN** items of a dead-end role exist
- **THEN** `query isolated` SHALL still report those items
- **AND** the new rule SHALL report the declaration in addition, not instead
