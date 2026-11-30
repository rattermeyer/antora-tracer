## MODIFIED Requirements

### Requirement: Cross-module and cross-component xref resolution
When an item in one module has relationships to items in other modules or components, the `traceability:outgoing[]` and `traceability:incoming[]` macros SHALL generate xrefs with the correct Antora prefix (`component:module:` or `module:`) so Antora can resolve them correctly.
When a relationship target is defined in an Antora partial, the macros SHALL resolve the target to the Antora page that includes that partial and use the explicit item ID as its fragment.
The target lookup SHALL recognize supported partial include directives with optional attributes and equivalent absolute or relative partial paths.
The generated xref SHALL preserve component and module qualification.
When the same page path and partial exist in more than one component version, the target lookup SHALL retain a distinct including-page target per component version, so a link resolves within the item's own version.
If no including page is discoverable, the implementation SHALL retain the existing safe fallback rather than linking to the partial source file.

#### Scenario: Outgoing xref to an item in a different module
- **WHEN** `:traceability-links: true`
- **AND** an item in the `requirements` module has an outgoing relation to an item in the `ROOT` module (e.g., `REQ-001` addresses `ARC-001` defined in `modules/ROOT/pages/architecture.adoc`)
- **AND** `traceability:outgoing[]` is expanded
- **THEN** the xref for `ARC-001` SHALL be `xref:ROOT:architecture#ARC-001[...]`

#### Scenario: Outgoing xref to an item in a different component
- **WHEN** `:traceability-links: true`
- **AND** an item in component `tracer`, module `ROOT` has an outgoing relation to an item in component `other-comp`, module `ROOT`
- **AND** `traceability:outgoing[]` is expanded
- **THEN** the xref for the target SHALL be `xref:other-comp:ROOT:page#ID[...]`

#### Scenario: Incoming xref from an item in a different module
- **WHEN** `:traceability-links: true`
- **AND** an item in the `requirements` module has an incoming relation from an item in the `ROOT` module (e.g., `ARC-001` addresses `REQ-001`)
- **AND** `traceability:incoming[]` is expanded
- **THEN** the xref for `ARC-001` SHALL be `xref:ROOT:architecture#ARC-001[...]`

#### Scenario: Outgoing xref to an item in the same module
- **WHEN** both the current item and the target item are in the same component and module (`ROOT`)
- **AND** `traceability:outgoing[]` is expanded
- **THEN** the xref SHALL NOT include a module prefix (e.g., `xref:test-plan#TEST-001[...]`)

#### Scenario: Multiple related items across different modules
- **WHEN** an item has outgoing relations to items in two different modules (`ROOT` and `quality`)
- **AND** `traceability:outgoing[]` is expanded
- **THEN** each xref SHALL use the correct module prefix for its target
- **AND** the grouped output SHALL work correctly (list, table, or inline style)

#### Scenario: Item with no component/module info (CLI context)
- **WHEN** the target item has no `component` or `module` fields (e.g., items parsed via CLI)
- **THEN** the xref SHALL have no prefix (backward-compatible)

#### Scenario: Relationship target is defined in a partial
- **WHEN** an item in component `demo` has a relationship to `UC-007`
- **AND** `UC-007` is defined in `tracer` module `ROOT` partial `partials/use-cases/validation-and-maintenance.adoc`
- **AND** that partial is included by `self-traceability/use-cases.adoc`
- **THEN** the generated AsciiDoc link SHALL be `xref:tracer:ROOT:self-traceability/use-cases#UC-007[UC-007]`

#### Scenario: Partial xref is converted by Antora
- **WHEN** Antora processes `xref:tracer:ROOT:self-traceability/use-cases#UC-007[UC-007]`
- **THEN** the rendered link SHALL target `/tracer/stable/self-traceability/use-cases.html#UC-007`

#### Scenario: Partial source remains graph provenance
- **WHEN** an item is discovered in a partial
- **THEN** its graph `sourceFile` SHALL remain the partial source
- **AND** its component, module, and version metadata SHALL remain available for link qualification

#### Scenario: Partial include target is unknown
- **WHEN** an item is defined in a partial with no discoverable including page
- **THEN** link generation SHALL NOT emit a link to the partial source file
- **AND** the existing safe fallback SHALL be used

#### Scenario: Include attributes are present
- **WHEN** a page includes `include::partial$use-cases/validation.adoc[opts=optional]`
- **AND** a relationship targets an item defined in that partial
- **THEN** the relationship xref SHALL target the including page
- **AND** the include attributes SHALL not change target resolution

#### Scenario: Absolute and relative partial paths identify the same target
- **WHEN** the partial source is recorded with an absolute module path
- **AND** the page include uses the equivalent `partials/...` path
- **THEN** the target lookup SHALL resolve them to the same including page

#### Scenario: Same partial included by two component versions
- **WHEN** two component versions both include the same partial
- **AND** the partial defines an item targeted by a relationship in each version
- **THEN** each version's link SHALL target its own including page with the item fragment
- **AND** neither version SHALL fall back to a same-page fragment for the item
