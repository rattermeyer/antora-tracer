# partial-file-processing

## Purpose

Process items defined in AsciiDoc partial files (`family: partial`) during the `contentClassified` event, alongside page files. Partial items are registered in the traceability graph with source references pointing into the repository — the view URL for hosted content sources, the repository-relative path otherwise — so the item's source provenance and matrix tooltip are a repository reference rather than a build-machine path. All three passes — graph population, macro expansion, and link substitution — apply to partials, because partial content is inlined into pages and reaches the browser.

## Requirements

### Requirement: Items defined in partials are registered in the graph
The system SHALL process items defined in AsciiDoc partial files alongside page files, registering them in the traceability graph.

#### Scenario: Partial item enters the graph
- **WHEN** a content catalog contains a partial file with a valid item declaration during `contentClassified`
- **THEN** the item is registered in the traceability graph with its ID and role

#### Scenario: A partial included by several pages registers its items once
- **WHEN** two or more pages include the same partial file
- **THEN** the partial's items are registered in the traceability graph exactly once
- **AND** the build does not fail with a duplicate-ID error, because the item is defined once in the partial, not once per including page

### Requirement: Partial items use a repository source reference
The system SHALL derive the source file reference of an item defined in a partial file from the file's repository view URL when the content source provides an `http(s)` URL, and from the file's repository-relative source path otherwise, so that the item's source provenance is a repository reference and no build-machine filesystem location is recorded.

#### Scenario: Partial item uses the source view URL
- **WHEN** a partial item is registered and the partial has an `http(s)` repository view URL
- **THEN** the item's `sourceFile` is set to that view URL

#### Scenario: Local content source falls back to the repository-relative path
- **WHEN** a partial item is registered and the partial's view URL is a local filesystem location (a `file://` URL)
- **THEN** the item's `sourceFile` is set to the partial's repository-relative source path, with the `.adoc` extension stripped
- **AND** the item's `sourceFile` contains no `file://` prefix and no absolute directory from the build machine

#### Scenario: Partial without a view URL falls back to the repository-relative path
- **WHEN** a partial item is registered and the partial has no view URL
- **THEN** the item's `sourceFile` is set to the partial's repository-relative source path

#### Scenario: No filesystem location reaches published artifacts
- **WHEN** the traceability graph is published to a `graph.json` snapshot, a Neo4j export, or `query --snapshot` output
- **THEN** no partial item's source reference exposes a build-machine filesystem location

### Requirement: All processing passes apply to partial files
The system SHALL apply graph population, macro expansion, and link substitution passes to partial files in the same way as page files, because partial content is inlined into pages and reaches the browser.

#### Scenario: Item in a partial is registered in the graph
- **WHEN** a partial file contains `[#REQ-100, item, role=requirement]`
- **AND** the partial is processed during `contentClassified`
- **THEN** the item is registered in the traceability graph
- **AND** the item's `sourceFile` is set to the partial's repository view URL when one is provided, or its repository-relative source path otherwise

#### Scenario: Partial items appear in matrices with source links
- **WHEN** a matrix is generated that includes items from partials
- **AND** a page known to include the partial is discoverable
- **THEN** the matrix links to that including page's rendered URL with the item's ID fragment
- **AND** the partial source is retained only as the item's source provenance and tooltip, not as a navigable file URL

#### Scenario: Partial item with no discoverable including page
- **WHEN** a matrix is generated for a partial-defined item
- **AND** no page that includes the partial is discoverable
- **THEN** the matrix falls back to the item's anchor rather than emitting a file URL to the partial source

#### Scenario: Inline macros in partials are stripped
- **WHEN** a partial file contains `addresses:QA-055[]` inside an item block
- **AND** the partial is processed during Pass 3 (link substitution)
- **THEN** the inline macro SHALL be stripped from the partial's content
- **AND** the macro SHALL NOT appear as raw text in the rendered HTML output

#### Scenario: Rendering macros in partials are expanded
- **WHEN** a partial file contains `traceability:links[]` inside an item block
- **THEN** the macro SHALL be expanded into a formatted relationship list
- **AND** the expanded content SHALL appear in the rendered HTML when the partial is inlined into a page

#### Scenario: Partial items are version-scoped
- **WHEN** a site is built with multiple component versions
- **THEN** items from partials are grouped by version along with page items
- **AND** items from one version do not leak into another version's graph

#### Scenario: Partial with no items
- **WHEN** a partial file contains no `[item]` blocks
- **THEN** processing completes without error
- **AND** the graph is unchanged

#### Scenario: Duplicate item ID across a page and a partial
- **WHEN** the same item ID appears in both a page file and a partial file
- **THEN** the build fails with an error naming both definitions
