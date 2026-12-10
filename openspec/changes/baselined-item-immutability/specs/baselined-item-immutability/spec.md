## Purpose

Report an item whose body changed after it was baselined without a superseding successor, so an in-place edit of a frozen item surfaces as a finding instead of staying silent.

## ADDED Requirements

### Requirement: a baselined item's in-place edit is reported

The CLI SHALL report an item as an in-place edit when it was in a `baselined` state in the baseline graph, its `content` or `title` differs in the current graph, and it is not superseded in the current graph. The report SHALL name the item and the changed fields.

#### Scenario: body change on a baselined item is reported

- **WHEN** `REQ-005` is `approved` in the baseline
- **AND** its body differs in the current graph
- **AND** no item supersedes it
- **THEN** the report SHALL list `REQ-005` with `content` among its changed fields

#### Scenario: a superseded item is not reported

- **WHEN** `REQ-005` is `approved` in the baseline
- **AND** its body differs in the current graph
- **AND** `REQ-006` declares `supersedes:REQ-005[]`
- **THEN** the report SHALL NOT list `REQ-005`

#### Scenario: an unbaselined item is not reported

- **WHEN** an item is in a non-baselined state (e.g. `draft`) in the baseline
- **AND** its body differs in the current graph
- **THEN** the report SHALL NOT list it

#### Scenario: a metadata-only change is not reported

- **WHEN** a baselined item's `attributes` or `tags` change but its `content` and `title` do not
- **THEN** the report SHALL NOT list it

### Requirement: frozen states are declared per role

The configuration SHALL accept a `baselined` list on a role's `workflow` entry, naming the states whose items are immutable. A role with no `workflow` entry, or a `workflow` without `baselined`, SHALL have no frozen states.

#### Scenario: baselined states are declared

- **WHEN** `workflow.requirement.baselined` is `[approved]`
- **THEN** an item of role `requirement` with status `approved` in the baseline SHALL be subject to the rule

#### Scenario: a state outside the declared states is rejected

- **WHEN** `baselined` names a state that is not in the role's `states`
- **THEN** configuration loading SHALL fail naming the role and the unknown state

#### Scenario: no baselined declaration is inert

- **WHEN** no role declares `baselined`
- **THEN** no item SHALL be reported, whatever its body change

### Requirement: the baseline may be a git tree or a snapshot

The rule SHALL compare two graphs. The CLI SHALL accept either a baseline source directory or a stored JSON snapshot as the baseline, so a CI run without a git worktree can compare against a published snapshot.

#### Scenario: directory baseline

- **WHEN** `diff --from <baseline-dir> --to <current-dir>` is run
- **THEN** the rule SHALL compare the graph of the baseline directory against the graph of the current directory

#### Scenario: snapshot baseline

- **WHEN** `diff --baseline <snapshot.json> --to <current-dir>` is run
- **THEN** the rule SHALL compare the snapshot's graph against the graph of the current directory
- **AND** SHALL NOT require a git worktree

### Requirement: the report is advisory and carries the delta

The rule SHALL NOT make the command exit non-zero, and SHALL NOT alter the structural validation of the graph. The violation report SHALL appear in the human output and, under `--json`, as a field of the diff document.

#### Scenario: violations do not fail the command

- **WHEN** the rule reports one or more in-place edits
- **THEN** the command SHALL exit `0`

#### Scenario: violations are machine-readable

- **WHEN** `--json` is added
- **THEN** the document SHALL include an array of violations, each naming the item id and the changed fields
