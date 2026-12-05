# identifier-shape Specification

## Purpose
An item ID is the one name a reader, the allocator, an inline relation, and a matrix share. These requirements define the shape that keeps all four in agreement, and the diagnostics for an ID that breaks one of them.

## Requirements

### Requirement: IDs the allocator can manage are recognized

An item ID that follows `<PREFIX>-<digits>` SHALL be recognized by `next-id` and the allocator seed, so numbering continues from it.

#### Scenario: Conforming ID advances the sequence

- **WHEN** `REQ-004` exists and `next-id -p REQ` is run
- **THEN** the result SHALL be `REQ-005`

#### Scenario: A non-conforming ID is reported

- **WHEN** an item ID does not match `<PREFIX>-<digits>` — for example `REQ007` or `req-7`
- **THEN** lint SHALL report a warning naming the ID and stating that numbering cannot advance from it

#### Scenario: A non-conforming ID does not block allocation

- **WHEN** only non-conforming IDs exist for a prefix
- **THEN** `next-id` SHALL still return the first number in that prefix, not fail

### Requirement: Inline relationship targets accept any authored ID

An inline relationship macro SHALL register a target for an ID containing lowercase letters, not only uppercase ones.

#### Scenario: Lowercase target registers

- **WHEN** an item body declares `addresses:req-7[]`
- **THEN** a relationship to `req-7` SHALL be registered
- **AND** a missing `req-7` SHALL be reported as a dangling reference

#### Scenario: Uppercase target is unchanged

- **WHEN** an item body declares `addresses:REQ-7[]`
- **THEN** the relationship SHALL register as before

### Requirement: The static ID token distinguishes reading from filtering

The graph's UI and change-detection code SHALL treat lowercase IDs as IDs wherever the parser can produce them, so an existing lowercase item is never reported as missing.

#### Scenario: Existing lowercase target is not reported missing

- **WHEN** an item `abc-1` exists and a relationship targets it
- **THEN** no "target not found" warning SHALL be reported for it
