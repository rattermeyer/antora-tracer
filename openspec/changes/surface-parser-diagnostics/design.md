## Context

See `proposal.md` — Why.

Current wiring, all three consumers:

```
DocumentParser.parse() -> ParserResult { items, relationships, warnings, errors }
        |
        +-> requirements.processFiles() -> { result, graph, fileResults }   (all files, CLI -i)
        +-> requirements.process()      -> ParserResult & { graph }          (one file, harvest + build)
```

- `validate -i` reads `result.errors` only (`cli.ts`, `processFiles` branch).
- `validate <playbook>` calls `harvestIntoGraph`, which returns nothing and drops each `process()` result, then hardcodes `parserErrors = []`.
- The Antora build's `processAsciiDocFile` reads `parsed.errors`, filters for `duplicate_id`, and ignores `parsed.warnings`.

`ParserWarning` already carries `{ type, message, file, line, position }`; `ParserError` carries the same shape. Nothing new needs to be produced — only carried and printed.

## Goals / Non-Goals

**Goals**
- One diagnostics shape printed by both `validate` input modes.
- Parser warnings visible in the Antora build log with `file:line`.
- Playbook mode and `-i` mode agree on validity for the same file set.

**Non-Goals**
- New parser checks, new severities, or a policy file (that is the follow-up lint change).
- Making parser warnings fatal. Exit codes and build success are unchanged except where playbook mode previously *wrongly* passed a duplicate ID.
- Changing the graph's own warnings (`dangling_link`, `stale_link`, `ambiguous_target`) — already surfaced by `validate`, out of scope for the build.

## Decisions

**`harvestIntoGraph` returns `{ warnings, errors }` rather than growing a callback.**
The harvest already returns `Promise<void>` and has one caller shape (7 CLI call sites ignore the result, `validate` consumes it). A returned aggregate is the smallest change that gives the playbook path the same information as `processFiles`, and it keeps the harvest free of output policy: the CLI decides how to print. Alternative — a `HarvestTarget` accumulator the extension maintains — leaks CLI presentation into the harvest contract and would need clearing per call.

**Parser warnings are printed by `validate`, not merged into `ValidationResult`.**
`ValidationResult` is the graph's contract (`errors: string[]`, `warnings: GraphWarning[]`) and is consumed by the build and by tests. Merging parser warnings into it would make the graph report defects it never saw, and would change `graph.validate()` for every caller. `validate` prints the two streams separately: parser warnings (already `file:line`-shaped) and graph warnings (formatted with a location suffix). Errors concatenate only for the exit decision because the printed error text is identical in shape.

**The build logs warnings but keeps the existing fatal set.**
`duplicate_id` remains the only parser error the build fails on, preserving `allowDuplicateIds` and the message it already produces. Warnings go through `this.logger.warn` with `file:line`, matching the extension's existing warning convention. Collecting them and failing at the end would change build behavior beyond the bug, which the change does not ask for.

**Playbook-mode duplicate IDs become fatal via the same concatenation as `-i`.**
`validate` already builds `[...parserErrors, ...validation.errors]`. Feeding the harvest's errors into `parserErrors` makes the modes agree with one line. Because the harvest's `duplicate_id` per file is per-file (the graph reports cross-file), a duplicate split across two components is still not an error — matching the existing `cli-playbook-input` requirement.

**No dedupe of warnings across modes.**
The parser reports warnings once per file per pass; a warning class that the graph also reports (`unknown_role`) will appear twice — once from the parser naming the authored line, once from the graph naming the item. They carry different text and different provenance, so both are kept rather than reconciled here.

## Risks / Trade-offs

[Noisy output on the example site] → the example site currently parses cleanly; the first build after this change is the check. If a real project shows a flood, that is a lint-policy problem (severity, suppression) for the follow-up change, not a reason to hide the stream again.

[Duplicated `duplicate_id` reporting in the build] → the build already collects parser duplicates into `duplicateIdMessages` and reads graph duplicates; adding warning logging only for `warnings` keeps duplicates exactly once.

[Playbook-mode failure is a behavior change for existing users] → called out as **BREAKING**-adjacent in the proposal; a project that already had a same-file duplicate was getting a green `validate <playbook>` while `validate -i` failed. Correctness wins.

## Migration Plan

None required: additive output, no API removal, no config or schema change. `harvestIntoGraph`'s return type widens from `void` to a value, which is source-compatible for callers that ignore it.