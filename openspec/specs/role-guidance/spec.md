# role-guidance

## Purpose

Per-role authoring guidance (an AsciiDoc page plus an optional idPrefix) declared in the traceability config, shipped as preset defaults, resolvable via CLI, and rendered into the consuming site.

## Requirements

### Requirement: Role guidance is configurable per role
The traceability configuration SHALL support a `roleGuidance` section that maps a role name to a `page` (an AsciiDoc page path) and an optional `idPrefix`.

#### Scenario: config declares guidance for a role
- **WHEN** the config declares `roleGuidance.requirement.page` and `roleGuidance.requirement.idPrefix`
- **THEN** the extension SHALL accept and preserve both values for the `requirement` role

#### Scenario: idPrefix is optional
- **WHEN** the config declares `roleGuidance` with only a `page` and no `idPrefix`
- **THEN** the guidance SHALL resolve with the page and no idPrefix

### Requirement: Default guidance ships with presets
The extension SHALL ship default AsciiDoc authoring guidance for every role declared by every built-in preset. Guidance SHALL describe the role's purpose, provide an applicable item template or explain when a template is not applicable, and give role-specific writing and review criteria. Guidance SHALL use only relationship directions, target roles, lifecycle states, and ID-prefix conventions supported by the preset or project configuration. When role semantics are not established, guidance SHALL ask authors to follow project conventions or clarify them rather than inventing behavior or implying compliance.

#### Scenario: every built-in preset role resolves authoring guidance
- **WHEN** a user resolves authoring guidance for any role declared by a built-in preset
- **THEN** the resolved preset SHALL provide an AsciiDoc guidance page for that role

#### Scenario: preset provides default guidance
- **WHEN** a project extends the `requirements-engineering` preset and declares no `roleGuidance`
- **THEN** the `requirement` role SHALL resolve to the preset's shipped guidance page
- **AND** the page SHALL state the role's purpose and give applicable authoring and quality advice

#### Scenario: role guidance matches preset traceability
- **WHEN** guidance describes a relationship, lifecycle state, or ID prefix for a role
- **THEN** the described relationship and state SHALL be declared by the relevant preset configuration
- **AND** an ID prefix SHALL be included only when established by the preset or existing project convention

#### Scenario: guidance avoids unsupported compliance claims
- **WHEN** a preset is intended for a regulated or standards-based domain
- **THEN** its guidance SHALL describe authoring and traceability practices without claiming that using the preset alone establishes regulatory or standards compliance

#### Scenario: max preset provides business-goal guidance
- **WHEN** a project extends the `requirements-engineering-max` preset and declares no `roleGuidance`
- **THEN** the `business_goal` role SHALL resolve to shipped authoring guidance

#### Scenario: business-goal links are optional and point to goals
- **WHEN** a project uses the max preset's business-goal authoring guidance
- **THEN** the guidance SHALL describe links from downstream items to business goals as optional
- **AND** show the configured inverse relation `is_motivated_by` on a downstream item

#### Scenario: project overrides preset guidance
- **WHEN** a project extends a preset and declares its own `roleGuidance.<role>.page`
- **THEN** the project's page SHALL take precedence over the preset's shipped page

### Requirement: Guidance resolves through the extends chain
The `roleGuidance` section SHALL merge through the preset `extends` chain the same way `relations` does, with the more-derived config overriding the base.

#### Scenario: merged guidance across two levels
- **WHEN** a preset defines `roleGuidance.requirement` and a project config defines only `roleGuidance.design`
- **THEN** the resolved guidance SHALL include both `requirement` (from the preset) and `design` (from the project)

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

### Requirement: Guidance renders into the site
The extension SHALL register the resolved guidance pages into the content catalog at build time so they render in the consuming site.

#### Scenario: default guidance page is rendered
- **WHEN** a project builds with a preset that ships default guidance
- **THEN** the guidance page SHALL be available in the generated site without the project copying it into its own content sources

#### Scenario: project override page renders instead
- **WHEN** a project declares its own `roleGuidance` page
- **THEN** the project's page SHALL be the one rendered for that role

### Requirement: idPrefix is a fallback, not an authority
The `idPrefix` reported by the CLI SHALL be treated as advisory: it is a fallback for when the existing project content does not establish a convention, and it SHALL NOT override an established prefix.

#### Scenario: reported idPrefix is advisory
- **WHEN** the CLI reports `idPrefix: REQ` but the project's items already use a different prefix
- **THEN** a consumer SHALL follow the project's established prefix, not the reported one
