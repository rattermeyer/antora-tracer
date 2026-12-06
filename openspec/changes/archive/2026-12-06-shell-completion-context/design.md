## Context

See `proposal.md` for motivation and `specs/cli-shell-completion/spec.md` for the
required behavior.

Current state: `src/cli.ts` builds a single flat `Set<string>` of every command
and option via `completionCandidates(program, set)` and renders it three times
(`generateCompletionScript`). Each rendered script is a static list with no
position logic, no path handling, and Fish flags emitted as bare arguments
(`-f -a '--config'`).

Constraints:

- Commander 12.1.0 is installed and exposes no completion API
  (`Command.prototype.complete` is `undefined`), so scripts stay hand-generated.
- The completion command must keep tracking the registered command tree without a
  second, hand-maintained command list.
- Generated scripts must stay dependency-free: no runtime helper, no `__complete`
  subprocess protocol.

## Goals / Non-Goals

**Goals:**

- One generation pass over the Commander tree that yields, per command context, the
  candidates valid there, so all three shells render from the same structure.
- Path completion for path-valued options and as a fallback, in all three shells.
- Enumerated values sourced from the CLI itself, not duplicated in the generator.

**Non-Goals:**

- Dynamic completion of live data (item IDs from a graph, roles present in a
  project, preset files on disk). The existing spec excludes this; the design
  keeps the door open via the `__complete` alternative noted below.
- Changing installation destinations, activation text, or supported shells.
- Adding a dependency.

## Decisions

### Static per-context scripts, not a `__complete` protocol

Keep generating self-contained scripts; do not add a hidden
`antora-tracer __complete <words...>` command that the shell calls per keystroke
(the kubectl/gh model).

- Rationale: everything needed is known at generation time; no dynamic values are
  in scope. A protocol adds a subprocess per tab press and a versioning surface.
- Alternative rejected: `__complete` protocol — revisit only when completion must
  reflect data that exists solely at runtime (graph IDs, discovered roles).

### One traversal producing command contexts

Replace the flat `Set` with a traversal that emits a list of contexts, each with:
the non-option path that selects it (for example `[]`, `["query"]`,
`["query","reverse"]`), the option flags registered on that command, the child
command names, and the option/argument value candidates. Bash, Zsh, and Fish
render from this list, so the three shells cannot drift.

### Dispatch on the first non-option words, not on `$1`

Generated scripts locate the active context by scanning the words before the
cursor for the first and second non-option tokens, skipping global flags such as
`--config` and `-i`. Dispatching on `$1` alone would mis-handle
`antora-tracer -i docs process <TAB>`.

### Fixed choices declared on Commander, configurable values as generator hints

Commander's `.choices([...])` both supplies completion candidates **and** installs
a parser that rejects any other value. That fits options whose value set is
intrinsic to the CLI and projects cannot change, but it would reject
currently-valid project input for options whose values come from configuration.

- **Fixed sets → `.choices([...])`**: `--format` (process, matrix, export) and the
  `completion <shell>` argument. The CLI is the single source of truth, a typo is
  caught, and no project can redefine these values.
- **Configurable sets → generator-side hint list**: `--preset` (built-ins),
  `--relation` (`getSiblings(id, relationType)` accepts any relation defined in the
  project), and `--type` (matrix name from config). Offer the known values as
  completion candidates without restricting input, so a custom relation, matrix,
  or project preset stays accepted.
- Traversal reads `option.argChoices` / `argument.argChoices` for the fixed sets
  and merges the generator-side hint list for the configurable sets. Commander
  holds no completion-only API, so the hint list is the only way to complete a
  value whose set is not CLI-owned.

Note: the current generator already reads `argChoices`, but no option declares
choices, so that branch is dead today.

### Path-valued options identified by a generator-side name set

Commander has no "file" argument type, so the generator keeps a set of
path-valued option names (`--input`/`-i`, `--output`/`-o`, `--config`,
`--templates`, `--document`, and the `[playbook]` positional) and marks them as
path-completing.

- Alternative rejected: a custom Commander argument type — more machinery than a
  name set, and the set is small and stable.
- Risk: a new path-valued option not added to the set silently loses path
  completion. Mitigated by the test asserting path completion for each member.

### Per-shell rendering

- **Bash**: one function; `case` on the first non-option word (nested for
  two-level commands), a `case "$prev"` for option values, `compgen -W` for
  candidates, and `compgen -f` when no candidate matches; registered with
  `complete -o default -F _antora_tracer antora-tracer`.
- **Zsh**: one `#compdef` function; the same `case` structure with `compadd --`
  and `_files` as the fallback.
- **Fish**: per-context `complete` lines guarded by
  `-n '__fish_seen_subcommand_from <cmd>'` (root uses `__fish_use_subcommand`),
  options emitted with `-l/--long` and `-s/--short`, enumerated values via
  `-a '<values>'`, path-valued options with `-r -F`, and no `-f` on path options
  so files complete.

## Risks / Trade-offs

- Generated scripts get longer (per-context cases instead of one word list) →
  keep each shell's rendering a small template loop, and keep the existing test
  asserting the script parses/loads per shell.
- Two-level commands need nested dispatch; a missed level falls back to path
  completion rather than wrong suggestions → the fallback is safe by design.
- The path-valued name set can rot as options are added → asserted per member in
  the test; the set lives next to the traversal it feeds.
- Fish's `__fish_seen_subcommand_from` does not model nested subcommands
  precisely; two-level Fish contexts may over-offer within their subtree →
  acceptable for the current tree depth, noted here as the known ceiling.

## Migration Plan

Not applicable: the `completion` command keeps its interface, destinations, and
activation text. Regenerating (or reinstalling) the script is the only step; no
rollback beyond reinstalling the previous script.

## Open Questions

None blocking. Whether to move to a `__complete` protocol for dynamic values is
deferred until a requirement needs it.
