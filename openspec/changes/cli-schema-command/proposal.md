## Why

An agent or integration that drives the CLI has no way to discover its
capability programmatically. `--help` is Commander's prose rendering, shaped for
a terminal, and the only machine-readable inventory is inside `Completion.ts` —
and that view is completion-shaped: flags flattened to candidate strings, no
descriptions, no required-ness, no argument names, no exit-code class. A consumer
that wants to know "which commands take `--json`, which need an input, what a
command's positional arguments are" must scrape help text or read the TypeScript.

This closes the last gap from the agent-support analysis: #1 (`role-guidance
--json`), #2 (the error contract), and #4 (`--json` on the inspection commands)
shipped; the capability dump is what remains.

## What Changes

- Add a `schema` command that emits the full command tree as one JSON document on
  standard output: every command's name, description, path, subcommands,
  positional arguments (name, required, variadic), options (flags, description,
  whether it takes a value, required, default, fixed choice set), and whether the
  command accepts `--json`.
- Build it from the registered Commander tree — the same source `Completion.ts`
  traverses — so the dump cannot drift from the actual CLI. A second
  hand-maintained command list is explicitly rejected.
- Reflect the error contract: the document carries the exit-code vocabulary
  (`0|1|2` → meaning) once, at the document root, so a consumer reads the dump
  and knows how to interpret a run.
- Support `--json` on the command for symmetry (`schema` and `schema --json` are
  identical) and honor the error contract on its failure path.

Non-goals: a JSON Schema for the CLI's *input* (argument validation), and
generating completion from the dump — `completion` keeps its own traversal.

## Capabilities

### New Capabilities

- `cli-schema`: the CLI exposes its own command tree — commands, arguments,
  options, `--json` availability, and the exit-code vocabulary — as one
  machine-readable JSON document, derived from the registered command tree.

### Modified Capabilities

<!-- None. The dump reads the tree Commander already holds; no existing
     command's behaviour changes. -->

## Impact

- `src/Completion.ts`: extract the tree-walking shape it already has, or add a
  sibling `describeCommandTree` beside `collectContexts` — a decision recorded
  in `design.md` (reuse the traversal vs. a richer projection from the same
  `Command` objects).
- `src/cli.ts`: a `schema` command, registered like any other; the top-level
  failure handler already covers its error path.
- `test/cli-schema.test.ts` (new): the document's shape, and that every
  registered command appears with its options — the anti-drift test asserting
  the dump matches the live tree.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc`: a `schema` section.
- No new dependency; no change to any existing command's output.
