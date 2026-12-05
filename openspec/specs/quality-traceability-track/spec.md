# Quality Traceability Track

## Purpose

The example site's quality branch as a registered three-rung chain — quality attribute, quality scenario, design — where each rung is a traceable item and the scenario carries the measurable acceptance criteria.

## Requirements

### Requirement: Quality attributes are registered as their own role
The example site SHALL register each quality attribute as an item with `role=quality_attribute`, so quality requirements are distinguishable from functional requirements in the graph and in generated matrices.

#### Scenario: Quality attribute carries the quality role
- **WHEN** the example site build processes `QA-055`
- **THEN** the item is registered with `role=quality_attribute`
- **AND** it is not registered as `role=requirement`

#### Scenario: Quality attributes are excluded from the functional requirement role
- **WHEN** a query lists items with `role=requirement`
- **THEN** no `QA-0xx` item is returned

#### Scenario: Existing quality attribute IDs and titles are preserved
- **WHEN** the eight quality attributes are migrated
- **THEN** each keeps its `QA-0xx` ID and its existing title

### Requirement: Each quality scenario is a registered item
The example site SHALL register each arc42 quality-scenario page as an item with `role=quality_scenario`, so the scenario that makes a quality attribute measurable is part of the traceability graph.

#### Scenario: Quality scenario page is an item
- **WHEN** the example site build processes `explanation/quality/performance.adoc`
- **THEN** the page's scenario is registered as an item with `role=quality_scenario`
- **AND** the item is queryable by its ID

#### Scenario: Every quality attribute has exactly one scenario
- **WHEN** the quality branch is built
- **THEN** each of the eight quality attributes has exactly one `characterized_by` relationship to a quality scenario
- **AND** each quality scenario is the target of exactly one `characterized_by` relationship

### Requirement: Quality scenario body is self-contained
A quality scenario item's body SHALL contain its own acceptance criteria as AsciiDoc prose, and SHALL NOT consist of an `include::` directive or contain section headings, because a delimited block does not create sections and a directive would leave the graph holding a reference instead of the content.

#### Scenario: Scenario body holds the criteria
- **WHEN** a quality scenario item is read from the graph
- **THEN** its content contains the acceptance criteria text
- **AND** its content does not start with `include::`

#### Scenario: Scenario body has no section headings
- **WHEN** a quality scenario item's body is inspected
- **THEN** it contains no line beginning with two or more `=` followed by a space

### Requirement: Quality branch is traceable end to end
The example site SHALL express the quality branch as `quality_attribute --characterized_by--> quality_scenario --drives--> design`, with every edge validated against the example traceability configuration.

#### Scenario: Attribute to scenario edge validates
- **WHEN** the site builds with the quality roles configured
- **THEN** each `characterized_by` edge from a quality attribute to its scenario is accepted
- **AND** no invalid-relation warning is reported for it

#### Scenario: Scenario to design edge validates
- **WHEN** a design item addresses a quality attribute
- **THEN** the edge is authored from the design item as `is_driven_by` targeting the scenario
- **AND** the canonicalized edge is stored as `scenario --drives--> design`
- **AND** no invalid-relation warning is reported for it

#### Scenario: Verification targets the scenario
- **WHEN** a test item verifies a quality attribute
- **THEN** the `verifies` edge targets the quality scenario
- **AND** the edge validates against the configuration

### Requirement: Shared quality partials are removed
The example site SHALL NOT keep the eight `ROOT/partials/quality/qa-*.adoc` fragments once their content lives in the scenario items, so the acceptance criteria have a single home.

#### Scenario: Partials are gone
- **WHEN** the quality branch migration is complete
- **THEN** no file matching `ROOT/partials/quality/qa-*.adoc` exists

#### Scenario: No dangling include remains
- **WHEN** any AsciiDoc file in the example site is scanned
- **THEN** no file contains an `include::` directive naming a removed quality partial

### Requirement: Quality branch renders in the documentation
The example site SHALL keep the quality documentation readable as user-facing Explanation pages after the scenario pages become items.

#### Scenario: Quality index still links every scenario
- **WHEN** a reader opens `explanation/quality/index.adoc`
- **THEN** it links to all eight quality scenario pages

#### Scenario: Quality section remains in the Explanation navigation
- **WHEN** the example site is built
- **THEN** the Quality Attributes pages remain reachable from the Explanation section

#### Scenario: Requirement index still shows the quality attributes
- **WHEN** a reader opens the requirements page's Quality Requirements section
- **THEN** the eight quality attributes are listed with their ISO 25010 grouping
- **AND** each links to its full scenario
