## ADDED Requirements

### Requirement: An item-defining partial included by several pages is reported

The lint catalogue SHALL report a warning when a partial that declares at least
one item is included for real by two or more pages, naming the partial, the items
it defines, and the including pages. The condition is legal, so it is a warning,
not an error: the item is registered once and links resolve deterministically to
the first including page, but the author has no other signal that a second page
picked up the same items.

#### Scenario: Two pages include an item-defining partial

- **WHEN** partial `shared.adoc` declares `[#ARC-005, item, …]` and pages `a.adoc` and `b.adoc` each `include::partial$shared.adoc[]` for real
- **THEN** a warning SHALL name the partial, `ARC-005`, and both including pages

#### Scenario: One includer is silent

- **WHEN** exactly one page includes an item-defining partial
- **THEN** no finding SHALL be reported

#### Scenario: A partial with no items is not reported

- **WHEN** two pages include the same partial and the partial declares no items
- **THEN** no finding SHALL be reported, because nothing is registered twice

#### Scenario: A fenced include is not an includer

- **WHEN** a page shows `include::partial$shared.adoc[]` inside a source/verbatim fence or an inline code span and no other page includes it for real
- **THEN** no finding SHALL be reported, because the fenced directive is documentation, not an include

### Requirement: Source-level lint rules read the file set, and are skipped without one

A lint rule that needs source text the graph does not carry SHALL read it from the
file set the graph was built from. When no file set is available — a `--snapshot`
run has no filesystem — such a rule SHALL be skipped rather than reporting every
input as absent.

#### Scenario: The file set is present for a directory or playbook run

- **WHEN** `lint -i docs/` or `lint <playbook>` runs
- **THEN** a source-level rule SHALL see every page and partial file of that source

#### Scenario: A snapshot run skips source-level rules

- **WHEN** `lint --snapshot graph.json` runs
- **THEN** the item-defining-partial rule SHALL NOT run
- **AND** the command SHALL NOT report a finding for it
