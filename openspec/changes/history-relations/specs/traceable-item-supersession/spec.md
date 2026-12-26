## ADDED Requirements

### Requirement: History relations are configurable

The configuration SHALL accept a top-level `historyRelations` list of relation types that record what a past change did rather than what is true now.
A name SHALL match a declared relation type in either spelling, a reverse name resolving to its primary, and the type SHALL join the history class that the supersession review worklist and the stale-link diagnostic read.
A name that is not a declared relation type SHALL fail configuration loading, naming the key and the name.
An absent or empty list SHALL leave the history class as the implicit supersession pair alone.

#### Scenario: an undeclared name fails configuration loading

- **WHEN** the configuration declares `historyRelations: [updates, nope]`
- **AND** no declared relation type is named `nope`
- **THEN** configuration loading SHALL fail
- **AND** the error SHALL name `historyRelations` and `nope`

#### Scenario: a reverse spelling classifies its primary

- **WHEN** the configuration declares `historyRelations: [updated_by]`
- **AND** `updates` is the primary of `updated_by`
- **THEN** a `updates` link SHALL be classified as history

#### Scenario: an empty list leaves the implicit pair alone

- **WHEN** `historyRelations` is absent
- **THEN** a `supersedes` or `superseded_by` link SHALL be classified as history
- **AND** a link of any other type SHALL be classified as functional

#### Scenario: a configured type is history for every role

- **WHEN** the configuration declares `historyRelations: [affects]`
- **AND** a design declares `affects:ARC-001[]`
- **THEN** that link SHALL be classified as history

### Requirement: The history classification does not weaken referential validation

A type named in `historyRelations` SHALL keep the referential severity of a declared relation: a dangling link of that type SHALL remain a validation error.
Only the implicit `supersedes`/`superseded_by` pair SHALL keep the advisory dangling worklist.

#### Scenario: a dangling configured type is an error

- **WHEN** the configuration declares `historyRelations: [affects]`
- **AND** DES-007 declares `affects:ARC-999[]`
- **AND** ARC-999 does not exist in the graph
- **THEN** validation SHALL report an error

#### Scenario: a dangling implicit history link stays advisory

- **WHEN** REQ-219 declares `supersedes:REQ-129[]`
- **AND** REQ-129 does not exist in the graph
- **THEN** validation SHALL NOT fail
- **AND** the link SHALL be reported in the dangling-reference worklist

## MODIFIED Requirements

### Requirement: History links are excluded from review worklists

Supersession history relationships SHALL NOT be classified as stale functional links.
A relation type named in `historyRelations` SHALL be treated as history for this rule, whatever role declares the link.

#### Scenario: Valid supersedes link is not reported as suspect

- **WHEN** REQ-043 supersedes REQ-042
- **THEN** `REQ-043 supersedes REQ-042` SHALL NOT be included in the stale-link worklist

#### Scenario: A configured history relation is not reported as suspect

- **WHEN** the configuration declares `historyRelations: [affects]`
- **AND** REQ-043 supersedes REQ-042
- **AND** DES-007 declares `affects:REQ-042[]`
- **THEN** validation SHALL NOT warn about `DES-007`'s `affects` link

#### Scenario: A functional relation to a superseded item is still reported

- **WHEN** the configuration declares `historyRelations: [affects]`
- **AND** REQ-043 supersedes REQ-042
- **AND** DES-007 declares `addresses:REQ-042[]`
- **THEN** validation SHALL warn that `DES-007`'s `addresses` relation requires review

### Requirement: Orphaned state is derived from supersession and functional links

An effectively superseded item SHALL be considered orphaned when no functional (non-history) relationship involves it at either endpoint.
A functional link counts whether the superseded item is the relationship's stored source or its stored target.
A relation type named in `historyRelations` SHALL NOT count as a functional link.

#### Scenario: Superseded with no functional links is orphaned

- **WHEN** REQ-043 supersedes REQ-042
- **AND** no functional relationship involves REQ-042
- **THEN** REQ-042 SHALL be orphaned

#### Scenario: Superseded but still referenced is not orphaned

- **WHEN** REQ-043 supersedes REQ-042
- **AND** ARC-001 declares `addresses:REQ-042[]`
- **THEN** REQ-042 SHALL NOT be orphaned

#### Scenario: Superseded item as the stored source of a functional link is not orphaned

- **WHEN** REQ-043 supersedes REQ-042
- **AND** a test authors `verifies:REQ-042[]`, storing a relationship whose source is REQ-042
- **THEN** REQ-042 SHALL NOT be orphaned

#### Scenario: History links alone leave an item orphaned

- **WHEN** REQ-043 supersedes REQ-042
- **AND** the only relationship involving REQ-042 is `REQ-043 supersedes REQ-042`
- **THEN** REQ-042 SHALL be orphaned

#### Scenario: A configured history link alone leaves an item orphaned

- **WHEN** the configuration declares `historyRelations: [affects]`
- **AND** REQ-043 supersedes REQ-042
- **AND** the only other relationship involving REQ-042 is `DES-007 affects REQ-042`
- **THEN** REQ-042 SHALL be orphaned

#### Scenario: Non-superseded items are never orphaned

- **WHEN** an item is not superseded
- **THEN** the item SHALL NOT be orphaned, regardless of incoming links

### Requirement: The supersession check classifies each link by its carrier

When a supersession check is requested with `--inherited`, the CLI SHALL classify each functional link of the superseded item by its relation type and its other endpoint, and SHALL NOT depend on which endpoint the relationship stores as its source.
A link SHALL count as inherited, naming the successors that carry it, when at least one successor holds a relationship of the same type to that same other endpoint; otherwise it SHALL be classified as requiring a decision.
A relation type named in `historyRelations` SHALL NOT be classified at all.

#### Scenario: A successor carrying the link marks it inherited

- **WHEN** REQ-042 is superseded by REQ-043
- **AND** DES-007 `addresses` REQ-042
- **AND** REQ-043 also `addresses` DES-007
- **THEN** `supersession check REQ-042 --inherited` SHALL classify that link as inherited
- **AND** SHALL name REQ-043 among its carriers

#### Scenario: A link no successor carries requires a decision

- **WHEN** DES-007 `addresses` REQ-042
- **AND** REQ-043 supersedes REQ-042 without carrying a link to DES-007
- **THEN** the classification SHALL mark the link as requiring a decision

#### Scenario: A live item pointing at the superseded one requires a decision

- **WHEN** a test still authors `verifies:REQ-042[]` and no successor verifies that test
- **THEN** the classification SHALL mark that link as requiring a decision

#### Scenario: A configured history link is not classified

- **WHEN** the configuration declares `historyRelations: [affects]`
- **AND** REQ-043 supersedes REQ-042
- **AND** DES-007 declares `affects:REQ-042[]`
- **THEN** the classification SHALL NOT include `DES-007`'s link
- **AND** the report SHALL NOT count it among the links requiring a decision
