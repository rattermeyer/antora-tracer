## MODIFIED Requirements

### Requirement: a baselined item's in-place edit is reported

The CLI SHALL report an item as an in-place edit when it was in a `baselined` state in the baseline graph, its `content`, its `title`, or a relationship it held differs in the current graph, and it is not superseded in the current graph.
A relationship differs when the baseline graph holds a relationship of a type the current graph no longer holds toward that same endpoint, or holds one of that type toward a different endpoint.
A relationship the item gained in the current graph SHALL NOT be reported.
The report SHALL name the item, the changed fields, and for a relationship the relation type and the endpoint the item no longer holds.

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

- **WHEN** a baselined item's `attributes` or `tags` change but its `content`, its `title`, and its relationships do not
- **THEN** the report SHALL NOT list it

#### Scenario: a retargeted relationship on a baselined item is reported

- **WHEN** `ARC-004` is `accepted` in the baseline and `updates` `CHG-032`
- **AND** the current graph holds `ARC-004 updates CHG-050`
- **AND** no item supersedes `ARC-004`
- **THEN** the report SHALL list `ARC-004`
- **AND** SHALL name the relation type `updates` and `CHG-032` as the endpoint it no longer holds

#### Scenario: a dropped relationship on a baselined item is reported

- **WHEN** `ARC-004` is `accepted` in the baseline and holds a `decides` link to `DEC-026`
- **AND** the current graph holds no relationship between them
- **AND** no item supersedes `ARC-004`
- **THEN** the report SHALL list `ARC-004`
- **AND** SHALL name the relation type and `DEC-026`

#### Scenario: a gained relationship on a baselined item is not reported

- **WHEN** `ARC-004` is `accepted` in the baseline
- **AND** the current graph holds an added `updates` relationship from `ARC-004` to `CHG-079`
- **AND** no relationship it held is retargeted or dropped
- **THEN** the report SHALL NOT list `ARC-004`
