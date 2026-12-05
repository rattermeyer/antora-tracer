# CLI Output Flag

## Purpose

A command that writes to a file spells its long output option `-o, --output`, so one spelling covers every file-writing command.

## Requirements

### Requirement: file-writing commands spell the output flag the same

A command that writes to a file SHALL use `-o, --output`, and `site-graph` SHALL accept `-o, --output` rather than `-o, --out`.

#### Scenario: site-graph accepts --output

- **WHEN** `antora-tracer site-graph antora-playbook.yml --output graph.json` is run
- **THEN** the snapshot SHALL be written to the file

#### Scenario: The short flag is unchanged

- **WHEN** `-o graph.json` is used with any file-writing command
- **THEN** it SHALL write to that file

#### Scenario: The old long spelling is gone

- **WHEN** `site-graph <playbook> --out graph.json` is run
- **THEN** the command SHALL reject the unknown option
- **AND** exit non-zero

#### Scenario: Every file-writing command agrees

- **WHEN** `matrix`, `seed`, `export neo4j`, and `site-graph` are inspected via `--help`
- **THEN** each SHALL spell the long flag `--output`
