# authoring-lint Specification

## Purpose
Give an author a sweep of everything that is wrong but legal — ambiguous identifiers, typo-shaped relations, statuses and supersession that disagree, configuration that names things the project never uses — separate from `validate`, which stays the hard structural gate.

## Requirements

### Requirement: The CLI exposes a lint command

The CLI SHALL provide a `lint` command that reads a graph from exactly one source — `-i/--input`, a playbook, or a snapshot — and reports findings with a severity of error, warning, or info.

#### Scenario: Lint a local directory

- **WHEN** `antora-tracer lint -i docs/ --config traceability.yml` is run
- **THEN** the command SHALL report findings from the parsed graph and the configuration
- **AND** SHALL NOT require an Antora build

#### Scenario: Lint a playbook

- **WHEN** `antora-tracer lint antora-playbook.yml` is run
- **THEN** the findings SHALL cover every component and repository the playbook aggregates

#### Scenario: Lint a snapshot

- **WHEN** `antora-tracer lint --snapshot graph.json` is run
- **THEN** graph-level findings SHALL be reported for the snapshot's items and relationships

#### Scenario: Sources are mutually exclusive

- **WHEN** more than one of `-i`, a playbook, and `--snapshot` is supplied
- **THEN** the command SHALL exit non-zero naming the conflict

#### Scenario: Machine-readable output

- **WHEN** `--json` is supplied
- **THEN** every finding SHALL be emitted as JSON with its rule name, severity, message, file, and line

### Requirement: Findings use three severities and a configurable threshold

Every finding SHALL carry a severity of `error`, `warning`, or `info`.
The command SHALL exit non-zero only when an error is reported, or when warnings exceed `--max-warnings`.

#### Scenario: Warnings do not fail by default

- **WHEN** the source produces warnings and no errors
- **THEN** the command SHALL exit 0

#### Scenario: The threshold fails the run

- **WHEN** `--max-warnings 3` is given and four warnings are reported
- **THEN** the command SHALL exit non-zero

#### Scenario: Lint does not duplicate validate

- **WHEN** the graph has a dangling reference, invalid relation, duplicate ID, or cycle
- **THEN** `lint` SHALL NOT report it as an error
- **AND** `validate` SHALL remain the command that fails on it

### Requirement: Graph-level checks

The lint catalogue SHALL include checks that read the graph alone.
A check whose result the graph or an existing query already renders SHALL NOT be a lint rule: `lint` reports conditions that have no other surface.

#### Scenario: Identifier padding drift is reported

- **WHEN** items `REQ-7` and `REQ-007` exist in one scope
- **THEN** a warning SHALL name both and state the padding inconsistency

#### Scenario: Relation type casing split is reported

- **WHEN** the same relation is authored as `addresses` and `Addresses`
- **THEN** a warning SHALL name the two spellings and the items involved

#### Scenario: Status outside the declared workflow is reported

- **WHEN** an item's `status` is not among `workflow.<role>.states` for its role
- **THEN** a warning SHALL name the item, its role, and the status

#### Scenario: A state the workflow never declares is not reported

- **WHEN** an item's role declares no `workflow` entry
- **THEN** no status finding SHALL be reported for that item, because there is nothing to contradict

#### Scenario: Supersession status is not linted

- **WHEN** a predecessor is superseded by an incoming `supersedes` link and carries no `status` attribute
- **THEN** no finding SHALL be reported, because the superseded state is derived by design (ADR-0009) and an authored status would be a second source of truth

### Requirement: Configuration-level checks

The lint catalogue SHALL include checks that read the configuration alone.

#### Scenario: coverageRelations names an undeclared relation

- **WHEN** a matrix's `coverageRelations` names a relation type the `relations` block never declares
- **THEN** an error SHALL name the matrix, the column role, and the unknown relation

#### Scenario: A label names an undeclared relation

- **WHEN** `labels` keys an entry by a relation type the `relations` block never declares
- **THEN** a warning SHALL name the label key

#### Scenario: Guidance page is missing

- **WHEN** a `roleGuidance.<role>.page` resolves to a path that does not exist
- **THEN** an error SHALL name the role and the path

#### Scenario: A validation rule names an unreachable status

- **WHEN** a `validation.<role>.<status>` rule names a status absent from `workflow.<role>.states`
- **THEN** a warning SHALL name the rule

#### Scenario: A matrix row role has no items

- **WHEN** a configured matrix's row role has no items in the graph
- **THEN** a warning SHALL name the matrix and the role

### Requirement: Checks that read both the graph and the configuration

The lint catalogue SHALL include checks that compare authored item data against the configuration, so a disagreement between what the project declares and what its items do is reported.

#### Scenario: Authored prefix contradicts the configured prefix

- **WHEN** `roleGuidance.<role>.idPrefix` declares `TST` and an item of that role carries an ID prefixed `REQ`
- **THEN** a warning SHALL name the item, its role, and both prefixes

### Requirement: Mechanical findings can be fixed

When `--fix` is supplied, the command SHALL rewrite the two mechanical classes — ID padding and relation-type casing — and SHALL report every other finding unchanged.

Reverse-authored relations SHALL NOT be a fixable class. Both a primary type and its declared `reverse` are authorable by design, and either stores the same canonical edge, so rewriting one to the other would overrule a legal authoring choice.

#### Scenario: Padding is normalized

- **WHEN** `--fix` is run and `REQ-7` coexists with `REQ-007` in one scope
- **THEN** the ID SHALL be rewritten to the established padding
- **AND** every reference to it SHALL be rewritten in the same pass

#### Scenario: Reverse-authored relation is left as written

- **WHEN** an item authors a relation using its declared `reverse` name
- **THEN** `--fix` SHALL NOT rewrite it to the primary direction

#### Scenario: Non-mechanical findings are untouched

- **WHEN** `--fix` is run and the only findings are a missing guidance page and a status outside the workflow
- **THEN** no file SHALL be modified

#### Scenario: Fixing requires local files

- **WHEN** `--fix` is supplied with a playbook or `--snapshot`
- **THEN** the command SHALL exit non-zero, because there is no local source file to rewrite

#### Scenario: A dry run writes nothing

- **WHEN** `--fix --dry-run` is supplied
- **THEN** the files that would be rewritten SHALL be named
- **AND** no file SHALL be modified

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
