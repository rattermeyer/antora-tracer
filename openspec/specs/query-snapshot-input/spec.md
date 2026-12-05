# Query Snapshot Input

## Purpose

Every `query` subcommand reads the cross-source graph from a canonical `site-graph` snapshot, as an alternative to local input or a playbook, so a multi-source query is one command per question regardless of which question is asked.

## Requirements

### Requirement: every query subcommand accepts a snapshot

Every `query` subcommand SHALL accept `--snapshot <path>` as an alternative to local input and to `--playbook`, and SHALL answer from the snapshot's items and relationships.

#### Scenario: Snapshot on a subcommand that previously lacked it

- **WHEN** `antora-tracer query reverse REQ-001 --snapshot site-graph.json` is run
- **THEN** the result SHALL be computed from the snapshot's items and relationships
- **AND** no local AsciiDoc SHALL be scanned

#### Scenario: Reported relationships carry the snapshot's data

- **WHEN** `antora-tracer query outgoing DES-001 --snapshot graph.json --json` is run
- **THEN** each returned relationship SHALL come from the snapshot, with its relation type and endpoint IDs

#### Scenario: Traversal commands read the snapshot

- **WHEN** `impact`, `path`, `isolated`, or `orphaned` is run with `--snapshot`
- **THEN** each SHALL traverse the snapshot's graph

#### Scenario: All subcommands list the option

- **WHEN** `antora-tracer query <subcommand> --help` is run for any subcommand
- **THEN** the output SHALL list `--snapshot <path>`

#### Scenario: Snapshot remains mutually exclusive

- **WHEN** `--snapshot` is combined with `--input`
- **THEN** the command SHALL exit non-zero naming the conflict
- **WHEN** `--snapshot` is combined with `--playbook`
- **THEN** the command SHALL exit non-zero naming the conflict

#### Scenario: Local default is unchanged

- **WHEN** no `--snapshot` is supplied
- **THEN** the command SHALL scan the local input as before
