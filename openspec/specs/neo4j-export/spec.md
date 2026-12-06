# Neo4j Export

## Purpose

Let the `export neo4j` command build its graph from the complete cross-source catalog — every component and repository in an Antora playbook — instead of only a single local directory.

## Requirements

### Requirement: export neo4j accepts a local directory or a playbook
The `export neo4j` command SHALL accept either `-i <dir>` to process a local directory, or a playbook path to harvest every component and repository in that playbook.
It SHALL accept `--json`, emitting the export result as one JSON object on standard output; without the flag it SHALL print its human receipt as before.

#### Scenario: local directory
- **WHEN** `antora-tracer export neo4j -i docs/` is run
- **THEN** the command processes the files under `docs/` and exports them to Neo4j

#### Scenario: playbook
- **WHEN** `antora-tracer export neo4j antora-playbook.yml` is run
- **THEN** the command harvests every component and repository in the playbook and exports the complete graph to Neo4j

#### Scenario: JSON emits the export result
- **WHEN** `antora-tracer export neo4j -i docs/ --json` is run
- **THEN** standard output is a single JSON object carrying the format, the output directory, the node and relationship counts, and the paths of the files written
- **AND** no human receipt line is written to standard output

#### Scenario: JSON under dry run describes the plan
- **WHEN** `antora-tracer export neo4j -i docs/ --json --dry-run` is run
- **THEN** standard output is a JSON object describing the planned export — its format and output directory — with no file paths and no counts
- **AND** no file is written

#### Scenario: The human receipt is unchanged without the flag
- **WHEN** `antora-tracer export neo4j -i docs/` is run without `--json`
- **THEN** it prints the same lines as before this change

### Requirement: export neo4j requires an input
The `export neo4j` command SHALL require exactly one input — either `-i <dir>` or a playbook path — and SHALL exit with an error when neither is provided.

#### Scenario: missing input
- **WHEN** `antora-tracer export neo4j` is run with neither `-i` nor a playbook path
- **THEN** the command exits with a non-zero code and an error message

#### Scenario: missing input under JSON follows the error contract
- **WHEN** `antora-tracer export neo4j --json` is run with no input
- **THEN** it writes the error envelope to standard error and exits `2`, with no export document on standard output

### Requirement: playbook export spans repositories
When a playbook is given, the exported graph SHALL include items from every component and repository in that playbook, rather than a single component.

#### Scenario: multi-repository export
- **WHEN** a playbook aggregates components from multiple repositories
- **THEN** the Neo4j export includes nodes and relationships from all of them

### Requirement: Neo4j exports preserve scoped item identity
Neo4j exports from a playbook SHALL distinguish items by component, version when present, and item ID, so items with the same ID from different component versions remain distinct. Exports from unscoped local input SHALL continue to identify items by bare ID.

#### Scenario: CSV preserves cross-component nodes and relationships
- **WHEN** a playbook contains same-ID items and relationships in multiple components and is exported as CSV
- **THEN** the node data SHALL distinguish each item's component-qualified identity
- **AND** relationship endpoints SHALL refer to the corresponding scoped nodes

#### Scenario: Cypher preserves cross-version nodes and relationships
- **WHEN** a playbook contains same-ID items in multiple versions of a component and is exported as Cypher
- **THEN** the export SHALL create distinct nodes for those scoped items
- **AND** relationship endpoints SHALL refer to the corresponding scoped nodes

#### Scenario: Local input retains bare-ID identity
- **WHEN** an unscoped local directory is exported to either Neo4j format
- **THEN** items SHALL retain their bare-ID identity
