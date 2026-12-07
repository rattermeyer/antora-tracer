## Why

When a partial that defines items is included by more than one page, the item is
registered once but rendered on every including page, and links to it resolve to
the first including page in content-catalog order — deterministic, but invisible
to the author. There is no signal that a second page picked up the same items nor
that a link will land somewhere unexpected. The intended pattern is to include the
partial from exactly one page and *embed* the item on the others, so the anchor has
one home; nothing today says when a project violates that.

## What Changes

- Add a lint rule, `multiple-partial-includers`: when a partial that declares at
  least one item is included for real by two or more pages, report a warning
  naming the partial, the items it defines, and the including pages.
- A fenced or inline-code `include::partial$…[]` is a documentation example, not
  an includer, and SHALL NOT count (the same rule the including-page scan now uses).
- Give the lint context the file set the graph was built from, so a rule can read
  source that is not in the graph. A snapshot has no files, so the rule is skipped
  there rather than reporting every partial.
- Extract the partial-includer scan into one shared helper, used by both the Antora
  extension (link resolution) and the lint rule, so "which pages include this
  partial" has one implementation.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `authoring-lint`: the check catalogue gains a rule that reports an item-defining
  partial included by more than one page, and the lint context gains the file set a
  source-level rule needs.

## Impact

- `src/LintRules.ts` — new rule; `LintContext` gains an optional file set.
- `src/cli.ts` — populate the file set for the `lint` command (from `-i` files or a
  playbook harvest; absent for `--snapshot`).
- `src/antora-extension.ts` — includer scan moves to a shared helper and is reused.
- `test/` — rule tests: two real includers warn, one includer is silent, a
  fenced-only include is silent, `--snapshot` runs without the rule.
- Docs: `reference/cli.adoc` (lint catalogue) and `how-to/partials.adoc` (the
  include-once convention and how the rule reports a breach).

## Non-Goals

- The `tracer:include[ID]` embed macro. The rule makes the ambiguity visible now;
  the embed is the remedy and is a separate change.
- A partial that defines items but is included by *no* page (its items render
  nowhere). Related, but a different condition; out of scope here.
- Failing the Antora build on a breach. The rule is a developer-time warning, not a
  build gate.
