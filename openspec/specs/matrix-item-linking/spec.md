# matrix-item-linking

## Purpose

Add deep-link navigation from traceability matrix cells to item definitions in rendered HTML.

## Requirements

### Requirement: Matrix displays row items as clickable links
The matrix SHALL render row item IDs as hyperlinks that navigate to the item's definition in the rendered HTML documentation.

#### Scenario: User clicks a row item ID in HTML matrix
- **WHEN** user clicks on a row item ID (e.g., REQ-001) in an HTML matrix
- **THEN** browser navigates to the item's HTML page with fragment identifier (e.g., `../../requirements.html#REQ-001`)
- **AND** navigation opens in the same browser tab

#### Scenario: Row item without source file
- **WHEN** a row item has no `sourceFile` defined
- **THEN** the item ID renders as plain text (no link)

#### Scenario: Row item with subdirectory source
- **WHEN** a row item's source file is in a subdirectory (e.g., `traceability/index.adoc`)
- **THEN** the link navigates to the correct subdirectory path (e.g., `../../traceability/index.html#REQ-035`)

---

### Requirement: Matrix displays cell items as clickable links
The matrix SHALL render cell item IDs as hyperlinks that navigate to the item's definition in the rendered HTML documentation.

#### Scenario: User clicks a cell item ID in HTML matrix
- **WHEN** user clicks on a cell item ID (e.g., ARC-001) in an HTML matrix
- **THEN** browser navigates to the item's HTML page with fragment identifier (e.g., `../../architecture.html#ARC-001`)
- **AND** navigation opens in the same browser tab

#### Scenario: Cell item without source file
- **WHEN** a cell item has no `sourceFile` defined
- **THEN** the item ID renders as plain text (no link)

#### Scenario: Multiple items in a cell
- **WHEN** a matrix cell contains multiple items
- **THEN** each item ID renders as a separate clickable link

---

### Requirement: Links include source file tooltip
The matrix SHALL display the source file name as a tooltip when users hover over item links.

#### Scenario: User hovers over an item link
- **WHEN** user hovers over an item link in the matrix
- **THEN** a tooltip displays the source file path (e.g., "Source: architecture")

---

### Requirement: Matrix links resolve correctly from site output location
The system SHALL generate matrix links that resolve correctly regardless of where the matrix file is served within the Antora site output, resolving each item from the site root via its published URL so same-component and cross-component targets both resolve.

#### Scenario: Link generation in Antora build context
- **WHEN** matrices are generated during Antora build
- **AND** the target item carries a `pubUrl` (its published page URL)
- **THEN** the link SHALL resolve from the site root as `siteRootPath + pubUrl` (e.g., `../../../../tracer/stable/index.html#REQ-109` from a `_attachments/traceability/` matrix)

#### Scenario: Cross-component matrix link resolves
- **WHEN** a matrix registered under one component references an item in a sibling component at the same version
- **THEN** the link SHALL escape to the site root and include the target component and version segment

---

### Requirement: Source file paths are normalized
The system SHALL normalize item source file references so that matrix links resolve to the rendered page URL rather than the AsciiDoc source file path.

#### Scenario: Parsing item from modules/ROOT/pages/architecture.adoc
- **WHEN** DocumentParser processes an item from `modules/ROOT/pages/architecture.adoc`
- **THEN** the item's `sourceFile` is stored as `architecture`

#### Scenario: Parsing item from modules/ROOT/pages/traceability/index.adoc
- **WHEN** DocumentParser processes an item from `modules/ROOT/pages/traceability/index.adoc`
- **THEN** the item's `sourceFile` is stored as `traceability/index`

#### Scenario: Parsing item with non-standard path
- **WHEN** DocumentParser processes an item from a path without `/pages/`
- **THEN** the item's `sourceFile` is stored as the basename without `.adoc` extension

---

### Requirement: Matrix renders correctly without link resolution configured
The system SHALL maintain existing matrix rendering behaviour when link resolution is not configured.

#### Scenario: Matrix generation without LinkResolver
- **WHEN** MatrixGenerator is created without a LinkResolver
- **THEN** items render as plain text (no links)
- **AND** existing matrix HTML structure is preserved

---

### Requirement: Non-HTML matrix outputs unchanged
The system SHALL NOT modify CSV and JSON matrix outputs to include links.

#### Scenario: CSV matrix generation
- **WHEN** user requests CSV matrix output
- **THEN** output contains only item IDs and titles as plain text
- **AND** no link URLs are included

#### Scenario: JSON matrix generation
- **WHEN** user requests JSON matrix output
- **THEN** output contains item data as structured JSON
- **AND** no link URLs are included (optional metadata may be added)

---

### Requirement: Matrix links include module path for module-aware items
When an item has module information, the system SHALL generate HTML links that include the module name so the link navigates to the correct module page.

#### Scenario: Row item link includes module
- **WHEN** a matrix row item has `module: "ROOT"` and `sourceFile: "architecture"`
- **THEN** the HTML link SHALL be `../../ROOT/architecture.html#ID`
- **AND** the link navigates correctly in a multi-module Antora site

#### Scenario: Cell item link includes module
- **WHEN** a matrix cell item has `module: "requirements"` and `sourceFile: "index"`
- **THEN** the HTML link SHALL be `../../requirements/index.html#ID`

#### Scenario: Mixed module items in same matrix
- **WHEN** a matrix contains row items from `ROOT` and cell items from `requirements`
- **THEN** each link SHALL use the correct module for its target item
- **AND** all links navigate correctly

#### Scenario: Item without module generates unscoped link
- **WHEN** a matrix item has `module: undefined`
- **THEN** the HTML link SHALL be `../../page.html#ID` (backward-compatible, no module prefix)

#### Scenario: Existing tooltip behavior is preserved
- **WHEN** hovering over a matrix link for an item with module info
- **THEN** the tooltip SHALL display the source file path as before (e.g., "Source: architecture")

---

### Requirement: Matrix links are compatible with Antora indexify URL style
When Antora's `indexify` URL style is active (root-level pages are served as `pagename/index.html`), the system SHALL generate matrix links that include `index.html` in the path for root-level pages so links from traceability matrices resolve to the correct page.

#### Scenario: Root-level page with indexify
- **WHEN** an item has `sourceFile: "requirements"` and no module
- **AND** indexify URL style is active (default in Antora)
- **THEN** the generated link is `../../requirements/index.html#ID`

#### Scenario: Nested page with indexify (no change)
- **WHEN** an item has `sourceFile: "self-traceability/use-cases"`
- **AND** indexify URL style is active
- **THEN** the generated link is `../../self-traceability/use-cases.html#ID`

#### Scenario: Module-prefixed page with indexify (no change)
- **WHEN** an item has `sourceFile: "index"` and `module: "requirements"`
- **AND** indexify URL style is active
- **THEN** the generated link is `../../requirements/index.html#ID`

---

### Requirement: Matrix links resolve partial-defined items to rendered pages
The HTML matrix SHALL link an item defined in an Antora partial to the page that includes the partial.
The link SHALL use the including page's published URL and the item's explicit ID fragment.
The target lookup SHALL accept partial includes with optional attributes and normalize equivalent absolute and relative partial paths.
The target lookup SHALL retain a distinct including-page target per component version when the same page and partial paths recur across versions, so a link resolves within the item's own version.
The partial source SHALL remain available for source metadata and tooltips but SHALL NOT be emitted as a navigable file URL.

#### Scenario: Matrix row links to an item defined in a partial
- **WHEN** an HTML matrix contains row item `UC-007`
- **AND** `UC-007` is defined in a partial included by `tracer` `ROOT` page `self-traceability/use-cases`
- **THEN** the generated link SHALL resolve to `/tracer/stable/self-traceability/use-cases.html#UC-007`

#### Scenario: Matrix cell links to an item defined in a partial
- **WHEN** an HTML matrix contains `UC-007` as a cell item
- **AND** the partial target page is known
- **THEN** the cell link SHALL use the same rendered page URL and `#UC-007` fragment as a row link

#### Scenario: Partial item source tooltip is preserved
- **WHEN** a matrix link targets an item defined in a partial
- **THEN** its source tooltip SHALL identify the partial source
- **AND** its href SHALL identify the including page rather than the partial source

#### Scenario: Matrix target is unavailable
- **WHEN** a matrix item comes from a partial with no discoverable including page
- **THEN** the matrix SHALL not emit a file URL to the partial
- **AND** existing no-link or safe fallback behavior SHALL be preserved

#### Scenario: A fenced include directive is not an including page
- **WHEN** a page shows an `include::partial$…[]` directive inside a verbatim/source fence or an inline code span, and no page includes that partial for real
- **THEN** that page SHALL NOT be treated as the partial's including page
- **AND** the partial-defined item's link SHALL fall back to the item's anchor

#### Scenario: Matrix link resolves an include with attributes
- **WHEN** an HTML matrix contains an item defined in a partial included with attributes
- **THEN** the item link SHALL target the including page with the explicit item anchor
- **AND** the href SHALL NOT contain the partial source path

#### Scenario: Matrix link resolves an equivalent relative path
- **WHEN** an item source uses an absolute module path
- **AND** the including page uses the equivalent relative partial path
- **THEN** the matrix link SHALL resolve to the including page URL

#### Scenario: Same partial included by two component versions
- **WHEN** two component versions both include the same partial and define the same item
- **THEN** a matrix link for each version SHALL resolve to that version's including page
- **AND** neither version SHALL resolve to a same-page fragment for the item
