## 1. Shared includer scan

- [x] 1.1 Move the page→partials scan (line-anchored `include::partial$…[]` + verbatim/inline-code skip) out of `antora-extension.ts` into one exported helper returning the includers of each partial, keyed with `partialTargetKey`/`normalizePartialPath`; verify `antora-extension.ts`'s `partialPageMap` is unchanged by running the existing partial-link tests green
- [x] 1.2 Add a helper that reports which partial paths declare at least one `[#ID, item, …]` block, reusing `ItemBlockBounds`; verify by test that an item-defining partial is detected and a plain-text partial is not

## 2. Lint context and scope

- [x] 2.1 Add `files?: Array<{ path: string; content: string }>` to `LintContext` and a `"source"` member to `LintScope`; verify a stub `source`-scoped rule runs when `files` is present and is skipped when it is absent
- [x] 2.2 Extend `lintGraph`'s scope gate so a `source` rule runs iff `context.files` is set; verify no other rule's run set changes (existing lint tests stay green)

## 3. The rule

- [x] 3.1 Add the `multiple-partial-includers` rule (severity `warning`, scope `source`): one finding per item-defining partial with ≥2 real includers, naming the partial, its item IDs, and the including pages; verify with a fixture where one partial is included by two pages → one warning naming both pages
- [x] 3.2 Verify the negative cases: one includer → silent; a partial with no items → silent; an include shown only inside a `----` fence or inline code span → silent
- [x] 3.3 Verify the same partial in two pages of different components does not double-report (path-keyed baseline)

## 4. CLI wiring

- [x] 4.1 Populate `LintContext.files` in `lintCommand` for `-i` (the `collectAdocFiles` result) and for a playbook (the `harvestSiteFiles` result); verify a two-includer fixture reports the warning via `lint -i`
- [x] 4.2 Verify `lint --snapshot` runs without the rule and reports no finding for it

## 5. Documentation

- [x] 5.1 Add the rule to the lint catalogue in `reference/cli.adoc`
- [x] 5.2 State the include-once convention and how the rule reports a breach in `how-to/partials.adoc`, cross-linking the fence-vs-real include rule already documented there
