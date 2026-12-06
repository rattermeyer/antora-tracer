## Context

See `proposal.md` — Why, and `specs/cli-schema/spec.md` for the required behaviour.

Current state:

- `src/Completion.ts` already walks the registered tree: `collectContexts(program)`
  returns one `CompletionContext` per command — `path`, child command names,
  option flags, value candidates by flag, path flags, positional candidates. It is
  the right *walk*, but a lossy projection: flags are flat strings, and
  descriptions, required-ness, argument names, defaults, and `--json` presence are
  all dropped.
- Commander exposes the raw material on each node: `command.name()`,
  `command.description()`, `command.aliases()`, `command.registeredArguments`
  (each with `name()`, `required`, `variadic`), and `command.options` (each
  `Option` with `flags`, `description`, `required`, `optional`, `long`, `short`,
  `defaultValue`, `argChoices`, `hidden`). Verified by inspection.
- The CLI has one failure path (`src/CliError.ts` + the top-level handler) and a
  fixed exit-code vocabulary (`0|1|2`).

Constraints:

- One source of truth for the command tree: the registered `program`. The schema
  cannot be a second list.
- No new dependency.
- Existing commands' output is unchanged; `schema` is additive.

## Goals / Non-Goals

**Goals:**

- One walk of the Commander tree that yields a structured, serializable
  description, so `command list`-style metadata and the JSON-RPC-ish "what can
  this CLI do" answer both come from one place.
- The dump reflects the live tree automatically — adding a command adds it to the
  dump with no schema edit.

**Non-Goals:**

- A JSON Schema for validating *input* arguments. The dump describes the CLI, it
  does not become a validator.
- Replacing `Completion.ts`. Completion needs candidate strings for a shell; the
  schema needs structured fields. They are different projections of the same tree
  and may each keep their own walk.
- A `--help --json` overload of Commander's help.

## Decisions

### The walk lives in its own `CliSchema.ts`, not inside `Completion.ts`

Add `describeCommands(command)` to a new `src/CliSchema.ts`, built directly from
`Command` / `Option` / `Argument` fields. Do not reshape or extend
`CompletionContext`: completion wants flattened `string[]` candidates and a `Map`
keyed by flag; the schema wants nested objects with per-field metadata. Both walk
the same registered tree, so neither can drift from the CLI; the difference is
only the projection.

- Rationale: a file named `Completion.ts` should not grow the CLI's capability
  dump; a reader looking for "where is the schema command built" finds
  `CliSchema.ts`. Both projections are small; two clear ones beat one shape
  serving two consumers.
- Alternative rejected: extend `CompletionContext` with optional structured
  fields — leaves completion carrying dead weight and couples two concerns.
- Alternative rejected: put `describeCommands` inside `Completion.ts` beside
  `collectContexts` — shares the file's name truthfully with nothing, and every
  future schema change edits a completion file.
- The child/`help`-skipping loop is small and duplicated across the two walks;
  the schema test asserts every registered command appears, so the two cannot
  diverge on *which* commands are visited without a failure.

### Shape: nested commands, flat options

```jsonc
{
  "version": "0.37.0",
  "exitCodes": { "0": "success", "1": "expected failure", "2": "usage error" },
  "commands": [
    {
      "name": "role-guidance",
      "path": ["role-guidance"],
      "description": "Resolve and report authoring guidance for a role",
      "arguments": [{ "name": "role", "required": true, "variadic": false }],
      "options": [
        { "flags": "-p, --prefix <prefix>", "long": "--prefix", "short": "-p",
          "description": "ID prefix", "takesValue": true, "required": true,
          "choices": null, "default": null }
      ],
      "acceptsJson": true,
      "commands": []
    }
  ]
}
```

- Nested `commands` (recursive) over a flat `paths` array: a consumer reads one
  node's children directly; a flat list forces it to re-derive the tree. Both
  carry `path`, so a flat lookup is still trivial.
- `acceptsJson` is a boolean derived by scanning the command's own options for a
  long `--json` — not a type field a command must set, so it cannot fall out of
  sync with the option that actually exists.
- `takesValue` from `option.required || option.optional` (Commander's own flags);
  a boolean flag has neither.
- `choices: option.argChoices ?? null`: fixed sets only. Project-defined hints
  (preset, relation, type) are completion hints, not the CLI's contract, and are
  deliberately absent — the schema describes what the CLI enforces, not what a
  shell may offer.

### The exit-code vocabulary is data, read from one place

The root's `exitCodes` maps the code to its meaning. It is derived from the same
class→code table `CliError.ts` owns (`usage → 2`, `expected → 1`, `internal → 1`)
plus the success `0`, so the dump cannot state a vocabulary the runtime does not
honour.

## Risks / Trade-offs

- [`acceptsJson` mis-detects a command that spells the flag differently] → every
  `--json` in the CLI is the long flag `--json`; asserted by the schema test that
  cross-checks `true` entries against `--help` containing `--json`.
- [The dump grows large — ~25 commands, nested] → it is one JSON object on
  stdout, consumed by a parser, not read by a human; size is not the constraint.
- [Duplicating the traversal risks the two walks diverging on which commands are
  visited] → both skip the synthetic `help` command and nothing else; the schema
  test asserts every `program.commands` name (recursed) appears, which fails the
  moment a walk skips one.
- [A consumer depends on a field we later rename] → the shape is committed in the
  spec's scenarios (arguments, options, choices, `acceptsJson`); changing it is a
  spec change, not a free edit.

## Migration Plan

Additive. No existing command changes. `schema` ships in the next version; no
rollback beyond reverting the commit.

## Open Questions

Whether to also emit `Completion.ts`'s `VALUE_HINTS` (the non-enforced completion
hints for `--preset`/`--relation`/`--type`) as a separate `hints` field is
deferred — they describe the shell's suggestions, not the CLI contract, and no
consumer has asked. Add if a harness needs them.
