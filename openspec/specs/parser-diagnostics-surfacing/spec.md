# parser-diagnostics-surfacing Specification

## Purpose
Parser-produced diagnostics describe defects the graph can no longer represent — a header that never became an item, a fence that swallowed a file, an `include::` left literal. Surfacing them at every consumer makes a malformed source visible instead of silently absent from the graph.

## Requirements

### Requirement: Parser warnings are surfaced to CLI validation

The `validate` command SHALL report every parser warning produced while reading the validated source, naming the warning's message, file, and line, alongside the graph warnings it already reports.
A parser warning SHALL NOT change the command's exit code.

#### Scenario: Unclosed item macro is reported

- **WHEN** an item header has no closing `]` and `validate -i <dir>` reads it
- **THEN** the command SHALL report a parser warning naming the file and line of the header

#### Scenario: Item without a content block is reported

- **WHEN** an item header is followed by no delimited body and `validate -i <dir>` reads it
- **THEN** the command SHALL report a parser warning naming the item header line

#### Scenario: Missing role is reported

- **WHEN** an item declaration omits the `role` attribute
- **THEN** the command SHALL report a parser warning naming the item and the line

#### Scenario: Unmatched verbatim fence is reported

- **WHEN** a file opens a `----` or `....` fence that never closes
- **THEN** the command SHALL report a parser warning naming the file and the opening fence line

#### Scenario: Unresolvable include is reported

- **WHEN** an item body contains an `include::` directive whose target is not in the validated file set
- **THEN** the command SHALL report a parser warning naming the item and the unresolved target

#### Scenario: Warnings alone leave the exit code at zero

- **WHEN** the validated source produces parser warnings and no errors
- **THEN** the command SHALL exit 0
- **AND SHALL** still print the item and relationship summary

### Requirement: A playbook harvest returns parser diagnostics

The harness that builds a graph from an Antora playbook SHALL return the parser warnings and errors accumulated while ingesting the harvested files, so the caller reports them exactly as it does for local input.

#### Scenario: Harvest reports warnings

- **WHEN** a harvested file produces a parser warning
- **THEN** the harvest SHALL return that warning with its file and line

#### Scenario: Harvest reports errors

- **WHEN** a harvested file produces a parser error
- **THEN** the harvest SHALL return that error with its file and line

#### Scenario: A clean harvest returns empty diagnostics

- **WHEN** every harvested file parses without warnings or errors
- **THEN** the harvest SHALL return empty warning and error lists

### Requirement: The Antora build logs parser warnings

The extension SHALL log every parser warning produced during content processing, naming the file and line, and SHALL continue the build.

#### Scenario: Warning is logged during the build

- **WHEN** a processed file produces a parser warning
- **THEN** the extension SHALL emit a warning-level log entry naming the file and line
- **AND** the build SHALL complete

#### Scenario: A clean build stays quiet

- **WHEN** every processed file parses without warnings
- **THEN** the extension SHALL log no parser warning

#### Scenario: Duplicate IDs still fail the build

- **WHEN** a processed file defines the same ID twice and duplicates are not allowed
- **THEN** the build SHALL still fail as it does today
- **AND** the duplicate SHALL be reported once, not twice
