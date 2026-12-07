# cli-config-resolution Specification

## Purpose
Give every CLI command that builds a graph one configuration-resolution order, so a command run against an Antora playbook reads the same traceability configuration the site build does — the `configPath` the playbook's tracer extension declares — rather than silently falling back to the default preset.

## Requirements

### Requirement: A playbook's configPath is used

When a graph-building command is given an Antora playbook, and no explicit `--config` is supplied, the CLI SHALL load the configuration file the playbook's tracer extension declares via `configPath`, resolved relative to the playbook's directory, so the command reads the same roles and relations the site build does.

#### Scenario: A relative configPath loads

- **WHEN** a playbook's tracer extension declares `configPath: ../Doc/DesignControl/traceability.yml`
- **AND** `antora-tracer lint <playbook>` is run with no `--config`
- **THEN** the command SHALL load the configuration at that path, resolved against the playbook's directory
- **AND** its findings SHALL reflect that configuration's roles and relations, not the default preset's

#### Scenario: An absolute configPath loads

- **WHEN** the playbook's `configPath` is absolute
- **THEN** the command SHALL load exactly that path

#### Scenario: Applies to every playbook-harvesting command

- **WHEN** `validate`, `matrix`, `stats`, `seed`, `export neo4j`, `site-graph`, `next-id`, or `query --playbook` is given a playbook
- **THEN** each SHALL load the playbook's declared `configPath`, matching `lint`

### Requirement: Explicit config wins, discovery and preset still fall back

An explicit `--config` SHALL take precedence over the playbook's `configPath`.
When the playbook declares no `configPath`, the command SHALL keep its existing discovery and preset fallback unchanged.

#### Scenario: Explicit config overrides the playbook

- **WHEN** both `--config <path>` and a playbook with a declared `configPath` are given
- **THEN** the command SHALL load `<path>` and ignore the playbook's `configPath`

#### Scenario: No configPath falls back

- **WHEN** the playbook's tracer extension declares no `configPath`
- **THEN** the command SHALL discover a `traceability.yml`/`traceability.yaml` as before
- **AND** fall back to `--preset` when none is found

#### Scenario: Local input is unchanged

- **WHEN** the command is given `-i <dir>` rather than a playbook
- **THEN** its configuration resolution SHALL be unchanged
