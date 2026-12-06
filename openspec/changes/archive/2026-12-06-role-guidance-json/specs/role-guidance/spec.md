## MODIFIED Requirements

### Requirement: CLI resolves and reports guidance
The CLI SHALL provide a `role-guidance <role>` command that resolves the guidance through the `extends` chain and reports the resolved page path and `idPrefix`.
The command SHALL accept `--json`, and with it SHALL write a single JSON object to standard output containing the role, the resolved page path, and the `idPrefix` when one exists; `--content` SHALL add the page body to that object. Without `--json`, the command SHALL keep printing the prose `page:` and `idPrefix:` lines unchanged.

#### Scenario: resolved guidance for a known role
- **WHEN** `antora-tracer role-guidance requirement` runs against a project extending `requirements-engineering`
- **THEN** the output SHALL include the resolved page path and the `REQ` idPrefix

#### Scenario: role without guidance
- **WHEN** `antora-tracer role-guidance` runs for a role that has no `roleGuidance` entry anywhere in the chain
- **THEN** the command SHALL report that no guidance exists for that role

#### Scenario: resolved guidance as JSON
- **WHEN** `antora-tracer role-guidance requirement --json` runs against a project extending `requirements-engineering`
- **THEN** standard output SHALL be a single JSON object
- **AND** that object SHALL carry the role name, the resolved page path, and the `REQ` idPrefix

#### Scenario: idPrefix absent from the JSON object
- **WHEN** `role-guidance <role> --json` resolves a role whose guidance declares no `idPrefix`
- **THEN** the JSON object SHALL carry the role and the page path
- **AND** it SHALL omit the `idPrefix` field rather than emit a null

#### Scenario: page body included on request
- **WHEN** `role-guidance requirement --json --content` runs
- **THEN** the JSON object SHALL include the guidance page body as a field
- **AND** without `--content` that field SHALL be absent

#### Scenario: prose output unchanged without the flag
- **WHEN** `role-guidance requirement` runs without `--json`
- **THEN** it SHALL print the same `page:` and `idPrefix:` lines as before this change
