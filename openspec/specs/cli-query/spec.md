# CLI Query

## Purpose

Provide a `query` subcommand on the CLI that parses AsciiDoc source files directly — without an Antora build — and answers structural questions about the traceability graph: reverse edges, connected items, orphans, and shortest paths.

## Requirements

### Requirement: CLI exposes a query subcommand
The CLI SHALL provide a `query` subcommand that reads AsciiDoc source files and answers one structural question about items and their relationships per invocation.
No Antora build SHALL be required.

#### Scenario: Help lists all query subcommands
- **WHEN** user runs `antora-tracer query --help`
- **THEN** output lists all available query subcommands with a one-line description each

#### Scenario: Default input directory is current directory
- **WHEN** user runs `antora-tracer query reverse REQ-001` without `--input`
- **THEN** the CLI parses `.adoc` files in the current working directory recursively

#### Scenario: Explicit input directory
- **WHEN** user runs `antora-tracer query reverse REQ-001 --input docs/`
- **THEN** the CLI parses `.adoc` files under `docs/` recursively

### Requirement: query reverse — find all items that point at a given ID
The CLI SHALL provide `query reverse <id>` that returns all items whose relationship macros reference the given item ID.

#### Scenario: Item has inbound relationships
- **WHEN** user runs `antora-tracer query reverse REQ-005`
- **THEN** output lists every item that references REQ-005 via any relationship macro, including the relationship type and the source file and line

#### Scenario: Item has no inbound relationships
- **WHEN** user runs `antora-tracer query reverse REQ-999` and no item references REQ-999
- **THEN** output is empty (table with header only, or empty JSON array) and exit code is 0

#### Scenario: Unknown item ID
- **WHEN** user runs `antora-tracer query reverse UNKNOWN-001` and UNKNOWN-001 does not exist as an item in the graph
- **THEN** CLI prints a warning that the item was not found and exits with code 1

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

### Requirement: query impact — find all items connected to a given ID
The CLI SHALL provide `query impact <id>` that returns all items transitively connected to the given item (its connected component, excluding the item itself), following relationships in both directions.
The command SHALL accept an optional `--distance <n>` that limits results to items within `n` hops of the given item, where `--distance 1` returns its direct neighbors in either direction.
The command SHALL reject a `--distance` that is not a positive integer with a non-zero exit code.
When `--distance` is omitted, the command SHALL return the whole connected component.

#### Scenario: Item with related items
- **WHEN** user runs `antora-tracer query impact REQ-001`
- **THEN** output lists every item transitively connected to REQ-001, with its role and title

#### Scenario: Item with no related items
- **WHEN** user runs `antora-tracer query impact TST-010` and TST-010 has no relationships in either direction
- **THEN** output is empty and exit code is 0

#### Scenario: Direct neighbors only
- **WHEN** user runs `antora-tracer query impact REQ-001 --distance 1`
- **AND** REQ-001 has one incoming and one outgoing relationship
- **THEN** output lists exactly the items at the other end of those relationships
- **AND** items reachable only through a further hop are excluded

#### Scenario: Depth bounds the walk
- **WHEN** user runs `antora-tracer query impact REQ-001 --distance 2`
- **THEN** output lists items reachable in one or two hops in either direction
- **AND** items three or more hops away are excluded

#### Scenario: Invalid distance is rejected
- **WHEN** user runs `antora-tracer query impact REQ-001 --distance 0`
- **THEN** the CLI exits with a non-zero code and reports that `--distance` must be a positive integer

### Requirement: query isolated — find items with no relationships
The CLI SHALL provide `query isolated` that returns all items that have neither incoming nor outgoing relationships in the graph.

#### Scenario: Isolated items exist
- **WHEN** user runs `antora-tracer query isolated`
- **THEN** output lists every item with no relationships, including its role, title, and source file

#### Scenario: No isolated items
- **WHEN** user runs `antora-tracer query isolated` and every item has at least one relationship
- **THEN** output is empty and exit code is 0

#### Scenario: Isolated filtered by role
- **WHEN** user runs `antora-tracer query isolated --role requirement`
- **THEN** output lists only isolated items whose role matches `requirement`

### Requirement: query orphaned — find superseded items with no functional links
The CLI SHALL provide `query orphaned` that returns all effectively superseded items that are orphaned. An item is orphaned when no functional (non-history) relationship involves it at either endpoint — whether the superseded item is the relationship's stored source or its stored target.

#### Scenario: Orphaned items exist
- **WHEN** user runs `antora-tracer query orphaned`
- **AND** REQ-042 is superseded by REQ-043
- **AND** no functional relationship involves REQ-042
- **THEN** output lists REQ-042 including its role, title, source file, and direct successors

#### Scenario: Superseded but still in use is excluded
- **WHEN** REQ-042 is superseded by REQ-043
- **AND** ARC-001 still declares `addresses:REQ-042[]`
- **THEN** `query orphaned` does NOT list REQ-042

#### Scenario: Superseded item as the stored source of a functional link is excluded
- **WHEN** REQ-042 is superseded by REQ-043
- **AND** a test authors `verifies:REQ-042[]`, storing REQ-042 as the relationship's source
- **THEN** `query orphaned` does NOT list REQ-042

#### Scenario: History links do not prevent orphan status
- **WHEN** REQ-042 is superseded by REQ-043
- **AND** the only relationship involving REQ-042 is `REQ-043 supersedes REQ-042`
- **THEN** `query orphaned` lists REQ-042

#### Scenario: Orphaned filtered by role
- **WHEN** user runs `antora-tracer query orphaned --role requirement`
- **THEN** output lists only orphaned items whose role matches `requirement`

### Requirement: query path — find the shortest path between two items
The CLI SHALL provide `query path <from-id> <to-id>` that returns the shortest relationship path between two items in the graph.

#### Scenario: Path exists
- **WHEN** user runs `antora-tracer query path REQ-001 TST-012`
- **THEN** output lists the sequence of items and relationship types from REQ-001 to TST-012

#### Scenario: No path exists
- **WHEN** user runs `antora-tracer query path REQ-001 TST-099` and no path connects them
- **THEN** CLI prints "No path found" and exits with code 1


### Requirement: query siblings — find items sharing neighbors with a given ID
The CLI SHALL provide `query siblings <id>` that returns all items sharing at least one typed neighbor with the given item, following the sibling query semantics of the functional-siblings capability.
Output SHALL list each sibling with its role, title, the shared neighbor IDs, and its supersession status.
The command SHALL accept a canonical `site-graph` snapshot as input, so sibling queries work on the cross-source graph built from an Antora playbook, and SHALL reject combining a snapshot with an explicit local input directory.

#### Scenario: Item has siblings
- **WHEN** user runs `antora-tracer query siblings PRQ-004` and PRQ-009 validates the same requirement as PRQ-004
- **THEN** output lists PRQ-009 with its role, title, shared neighbor, and supersession status

#### Scenario: Siblings filtered by relation type
- **WHEN** user runs `antora-tracer query siblings PRQ-004 --relation validates`
- **THEN** output lists only siblings whose shared-neighbor connection uses the `validates` relation type

#### Scenario: Siblings queried from a cross-source snapshot
- **WHEN** user runs `antora-tracer query siblings <id> --snapshot site-graph.json` with a snapshot built from a multi-source Antora playbook
- **THEN** output lists siblings discovered across all sources in the snapshot, not only items from a single local directory

#### Scenario: Snapshot combined with explicit input is rejected
- **WHEN** user runs `antora-tracer query siblings <id> --snapshot site-graph.json --input docs/`
- **THEN** the CLI exits with code 1 and an error stating that snapshot and input cannot be combined

#### Scenario: Item has no siblings
- **WHEN** user runs `antora-tracer query siblings REQ-999` and no item shares a neighbor with REQ-999
- **THEN** output is empty (table with header only, or empty JSON array) and exit code is 0

#### Scenario: Unknown item ID
- **WHEN** user runs `antora-tracer query siblings UNKNOWN-001` and UNKNOWN-001 does not exist as an item in the graph
- **THEN** CLI prints a warning that the item was not found and exits with code 1


### Requirement: query by-role — extract items of one role
The CLI SHALL provide `query by-role <role>` that returns all current (non-superseded) items of the given role, each with its ID, role, title, content, source file, and source line, ordered by source position within each document.
The command SHALL accept an optional document path filter, an optional skeleton-context flag, and SHALL support cross-source `site-graph` snapshots, and SHALL reject combining a snapshot with an explicit local input directory.

#### Scenario: Extract a role across all scanned documents
- **WHEN** user runs `antora-tracer query by-role requirement -i docs/`
- **THEN** output lists every current requirement item with its ID, title, source file, and source line, grouped in document order

#### Scenario: Extract a role from one document
- **WHEN** user runs `antora-tracer query by-role design --document explanation/architecture`
- **THEN** output lists only the design items whose source file matches the given path

#### Scenario: Extraction filtered by role with no matches
- **WHEN** user runs `antora-tracer query by-role risk` and no item has the role `risk`
- **THEN** output is empty (table with header only, or empty JSON array) and exit code is 0

#### Scenario: Superseded items are excluded
- **WHEN** the requested role includes superseded items
- **THEN** output lists only current items

#### Scenario: Skeleton context included
- **WHEN** user runs `antora-tracer query by-role design --document explanation/architecture --context`
- **THEN** JSON output carries the document's other-role items as ID and title alongside the extracted slice

#### Scenario: Snapshot combined with explicit input is rejected
- **WHEN** user runs `antora-tracer query by-role design --snapshot graph.json --input docs/`
- **THEN** the CLI exits with code 1 and an error stating that snapshot and input cannot be combined

### Requirement: JSON output flag
All `query` subcommands SHALL accept a `--json` flag that switches output to a machine-readable JSON array.

#### Scenario: Human-readable default
- **WHEN** user runs `antora-tracer query reverse REQ-001` without `--json`
- **THEN** output is a formatted table with columns appropriate to the subcommand

#### Scenario: JSON output
- **WHEN** user runs `antora-tracer query reverse REQ-001 --json`
- **THEN** output is a JSON array where each element contains the full item or relationship fields matching the existing `Item` and `ItemRelationship` interfaces

#### Scenario: JSON output is valid for empty results
- **WHEN** user runs `antora-tracer query reverse UNKNOWN-001 --json` and no results exist
- **THEN** output is `[]` and exit code is 0 (unless item not found, in which case exit code is 1)

### Requirement: query linked — find reachable items by role
The CLI SHALL provide `query linked <id> <role>` that returns each distinct item with the requested role reachable from the starting item by following outgoing graph relationships. Traversal SHALL follow relationships across any number of edges, continue through items of every role, and exclude the starting item from results. Results SHALL include each matching item once, including when paths converge or contain cycles.

#### Scenario: Find matching items through intermediate roles
- **WHEN** the graph contains `CHG-001 -> UC-001 -> REQ-001`, `REQ-002`, and `REQ-003`
- **AND** the user runs `antora-tracer query linked CHG-001 requirement`
- **THEN** output lists REQ-001, REQ-002, and REQ-003, even though they are more than one relationship away

#### Scenario: Traverse through items that do not match the requested role
- **WHEN** a reachable item has a different role from the requested role and has outgoing relationships to matching-role items
- **THEN** traversal continues through that item and returns the matching-role descendants

#### Scenario: Follow outgoing relationships only
- **WHEN** an item is connected to the starting item only by a relationship directed toward the starting item
- **THEN** that item is not considered reachable from the starting item

#### Scenario: Deduplicate convergent paths and terminate on cycles
- **WHEN** multiple paths reach the same matching-role item or the graph contains a cycle
- **THEN** the item appears once and traversal terminates

#### Scenario: No matching reachable items
- **WHEN** the starting item exists but no other item of the requested role is reachable by outgoing relationships
- **THEN** output is empty (header-only table or empty JSON array) and the command exits 0

#### Scenario: Unknown starting item
- **WHEN** the starting ID does not exist in the selected graph
- **THEN** the CLI reports that the item was not found and exits 1

#### Scenario: Local source input
- **WHEN** the user runs `antora-tracer query linked CHG-001 requirement --input docs/`
- **THEN** the CLI builds the graph from `.adoc` files under `docs/` and applies the linked query

#### Scenario: Complete Antora graph from a snapshot
- **WHEN** the user builds a snapshot with `antora-tracer site-graph antora-playbook.yml --out graph.json`
- **AND** runs `antora-tracer query linked CHG-001 requirement --snapshot graph.json`
- **THEN** the query searches items and relationships from the complete playbook content graph, including links across repositories

#### Scenario: Select one graph source
- **WHEN** the user explicitly supplies both `--snapshot` and local `--input` options
- **THEN** the CLI reports the conflicting graph sources and exits non-zero

#### Scenario: JSON output
- **WHEN** the user runs `antora-tracer query linked CHG-001 requirement --json`
- **THEN** output is a JSON array of matching full item objects, or `[]` when there are no matches

### Requirement: Multi-source linked queries require globally unique IDs
A complete multi-source graph query SHALL document globally unique item IDs as a prerequisite for unambiguous results. The CLI is not required to detect or reject duplicate IDs. Documentation SHALL recommend allocating IDs through the provided `@antora-tracer/id-server`, seeded from the Antora playbook and configured with shared allocation settings that keep IDs unique across included sources.

#### Scenario: Multi-source IDs are unique
- **WHEN** a snapshot contains globally unique item IDs across its source repositories
- **THEN** `query linked` resolves the start item and relationships by ID across the complete graph

#### Scenario: Multi-source ID uniqueness is documented
- **WHEN** a project configures linked queries over multiple repositories
- **THEN** the documented setup identifies globally unique IDs as a prerequisite and points to the provided ID server and playbook-based seed command

### Requirement: Structured output goes to stdout, progress to stderr
Every CLI command SHALL write only its primary output to stdout and SHALL write progress, status, and confirmation lines to stderr, so a command's stdout can be piped directly into a parser. This applies to machine-readable output (`matrix -f json|csv`, `seed`, `site-graph`, `diff-graphs --json`, `query --json`) and to human-facing banners and confirmations alike.

#### Scenario: matrix JSON is parseable without stripping a line
- **WHEN** user runs `antora-tracer matrix -i docs --config traceability.yml -t requirements-tests -f json` and captures stdout
- **THEN** stdout SHALL be the JSON document alone
- **AND** parsing it SHALL succeed with no line skipped

#### Scenario: matrix CSV starts at the header row
- **WHEN** user runs the same command with `-f csv`
- **THEN** the first line of stdout SHALL be the CSV header row

#### Scenario: seed output is parseable YAML
- **WHEN** user runs `antora-tracer seed -i docs` and captures stdout
- **THEN** stdout SHALL be the YAML document alone

#### Scenario: Progress is still visible to a human
- **WHEN** any command writes a progress or confirmation line
- **THEN** it SHALL appear on stderr
- **AND** it SHALL NOT appear on stdout

#### Scenario: Writing to a file leaves stdout empty
- **WHEN** a command writes its output to a file via `-o`
- **THEN** stdout SHALL be empty
- **AND** the confirmation SHALL appear on stderr
