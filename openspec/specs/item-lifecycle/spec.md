# item-lifecycle

## Purpose

Provide source-mutating CLI commands for the supersession lifecycle: `archive` moves a superseded item's block to a parallel `superseded.adoc` page, and `remove` deletes an orphaned or isolated item's block after confirmation.

## Requirements

### Requirement: archive moves a superseded item to the module's superseded page
The CLI SHALL provide `archive <ID>` that moves a superseded item's full block to a `superseded.adoc` page in the same module as the source file. When the archived block was the source file's only content, the CLI SHALL remove the now-empty source file, so the block is moved rather than copied.
Under `--dry-run` the command SHALL report the planned move and make no file change.

#### Scenario: Superseded item is archived
- **WHEN** REQ-129 is superseded
- **AND** its block lives in `requirements/pages/index.adoc`
- **THEN** `antora-tracer archive REQ-129` SHALL remove the block from `index.adoc`
- **AND** SHALL append it to `requirements/pages/superseded.adoc` (created if missing)
- **AND** the item's ID and content SHALL be preserved

#### Scenario: Source file holding only the archived item is removed
- **WHEN** the item's block is the only content of its source file
- **AND** `archive <ID>` moves the block to `superseded.adoc`
- **THEN** the source file SHALL be removed
- **AND** no zero-byte `.adoc` SHALL remain at its path

#### Scenario: Source file holding other content is kept
- **WHEN** the item's source file also holds other items or prose
- **AND** `archive <ID>` removes the item's block
- **THEN** the source file SHALL remain, with the block removed and its other content intact

#### Scenario: Non-superseded item is rejected
- **WHEN** REQ-100 is not superseded
- **THEN** `archive REQ-100` SHALL report an error and make no file change

#### Scenario: Unknown item is rejected
- **WHEN** the given ID does not exist in the graph
- **THEN** `archive` SHALL report an error and make no file change

#### Scenario: Dry run reports the move without changing files
- **WHEN** `archive REQ-129 --dry-run` runs on a superseded item
- **THEN** it SHALL report the source file and the `superseded.adoc` destination it would use
- **AND** no file SHALL be created, modified, or removed
- **AND** it SHALL exit `0`

### Requirement: remove deletes an orphaned item
The CLI SHALL provide `remove <ID>` that deletes an orphaned item's block after a normal confirmation prompt. An item is orphaned when it is superseded and no functional (non-history) relationship involves it at either endpoint.
Under `--dry-run` the command SHALL report the planned removal and make no file change, and SHALL NOT prompt.

#### Scenario: Orphaned item is removed after confirmation
- **WHEN** REQ-042 is orphaned (superseded, no functional links at either endpoint)
- **AND** the user confirms at the prompt
- **THEN** the block SHALL be removed from its source file

#### Scenario: Orphaned item declined leaves source unchanged
- **WHEN** the user declines at the prompt
- **THEN** no file SHALL change

#### Scenario: Non-orphaned item is rejected
- **WHEN** REQ-042 is superseded but still referenced by a functional link
- **THEN** `remove REQ-042` SHALL report an error and make no file change

#### Scenario: Dry run reports the removal without prompting or changing files
- **WHEN** `remove <ID> --dry-run` runs on an orphaned or isolated item
- **THEN** it SHALL report the source file and the block it would remove
- **AND** it SHALL NOT prompt for confirmation
- **AND** no file SHALL change
- **AND** it SHALL exit `0`

### Requirement: remove deletes an isolated item with a stronger confirmation
The CLI SHALL provide a path to delete an isolated item's block only after the user types the item ID verbatim.

#### Scenario: Isolated item requires typed ID
- **WHEN** REQ-100 is isolated (zero relationships)
- **AND** the user confirms by typing the ID
- **THEN** the block SHALL be removed from its source file

#### Scenario: Typed ID mismatch leaves source unchanged
- **WHEN** the typed confirmation does not match the item ID
- **THEN** no file SHALL change

#### Scenario: Non-isolated item is rejected
- **WHEN** the item has at least one relationship
- **THEN** isolated removal SHALL report an error and make no file change

### Requirement: Block extent is detected before mutation
Before mutating a file, the CLI SHALL locate the item's full block from its `[#ID, item, …]` header to the matching closing `--` delimiter, and SHALL refuse to mutate when the extent is ambiguous.
A dry run SHALL perform the same extent detection, so a rehearsal fails on a malformed block exactly as a real run would.

#### Scenario: Malformed block is refused
- **WHEN** the closing delimiter cannot be found
- **THEN** the command SHALL report an error and make no file change

#### Scenario: Malformed block is refused under dry run too
- **WHEN** `archive <ID> --dry-run` or `remove <ID> --dry-run` cannot locate the block extent
- **THEN** the command SHALL report the same error as a real run and make no file change
