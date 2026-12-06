## Context

See `proposal.md` — Why, and `specs/cli-error-contract/spec.md` for the required
behaviour.

Current state (`src/cli.ts`, 2276 lines):

- ~50 `process.exit(1)` sites; approximately 20 of them print a
  `console.error(chalk.red(...))` message first. The site itself decides both
  the message and the code; nothing central exists.
- Usage errors (unknown option, missing required, choice violation) are produced
  by Commander 12 inside `program.parse`, which calls `process.exit(1)` through
  its default `exit` hook. Nothing in the file calls `exitOverride` or
  `configureOutput`.
- Success output is already split correctly: primary document on stdout,
  progress lines via the `status()` helper on stderr (`src/cli.ts:126`).
- `--json` exists on `process`, `matrix`, `query`, `lint`, `diff`,
  `diff-graphs`, `supersession`, `site-graph`; it is absent on `validate`,
  `stats`, `seed`, `next-id`, `role-guidance`, `export neo4j`, `preset`,
  `completion`, `skills`.
- Tests spawn the CLI and assert `res.status` (`test/cli.test.ts:1303,1319,1329,1351,1486`).

Constraints:

- Commander 12's parse-failure exit code is `1` by default; producing `2` for
  usage errors requires overriding that path, since the current file never
  intercepts it.
- `cli-json-flag` requires stdout to be "the JSON document alone"; the envelope
  therefore cannot travel on stdout.
- No new dependency.

## Goals / Non-Goals

**Goals:**

- One place that decides the exit code and renders the failure, so command
  actions stop hand-rolling `console.error` + `process.exit`.
- Command actions cannot accidentally pick the wrong code: they raise a typed
  failure carrying the class, not an integer.
- Usage errors and command errors converge on the same envelope.

**Non-Goals:**

- A global `--json` (the flag stays per-command, matching `cli-json-flag`).
- Rendering findings as the envelope: a `validate`/`lint` finding is a *result*,
  printed on stdout; the envelope is for a failure that prevented a result.
- Structured *progress* output; `status()` lines stay human prose on stderr.
- A machine manifest / capability dump (separate change).

## Decisions

### Three classes, raised not passed

Introduce a small `CliError` carrying `{ class, code, message, context }`, where
`class` is one of `usage | expected | internal`, and a single `fail()` that maps
class → exit code (`usage` → 2, `expected` → 1, `internal` → 1) and renders. An
`internal` class (an unexpected exception: `catch (error)`) also exits `1` but
gets its own `code` (`internal-error`) so a caller can tell a bug from a bad ID.

- Rationale: the spec is class-based; encoding the class in one type means a new
  command cannot invent a code by writing `process.exit(3)`.
- Alternative rejected: a numeric map at each call site — it is exactly today's
  situation with better comments.
- Exit code from class, not from `code`: `code` stays a diagnostic string, so
  adding a code never renumbers a process exit. Callers branch on `code`,
  scripts branch on the class.

### One renderer, envelope on stderr

`fail()` writes to stderr. Without `--json` it writes `chalk.red(message)`. With
`--json` it writes `JSON.stringify({ code, message, context })` — one line, one
object. Nothing is written to stdout by `fail()`.

- Rationale: satisfies "stdout unchanged" by construction: the failure path never
  touches stdout.
- Note the deliberate consequence: with `--json`, the human message is *replaced*
  by the envelope, not duplicated (progress lines may still precede it on stderr).
  This is why the change is marked **BREAKING** for stderr-grepping consumers.

### Reach `--json` from Command actions

Today each subcommand reads `cmd.parent.opts().json`, because `--json` is
declared on the parent (`query`, `lint`, `supersession`). `fail()` needs to know
the mode at the point a command throws, including from `program.parse` usage
errors that have no command context.

Decision: keep per-command `--json`, and resolve the mode from the parsed
options in one helper (`wantsJson(cmd)`), falling back to scanning `process.argv`
for the literal `--json` when there is no command (the usage-error path). The
argv fallback is only consulted on the failure path, so a false positive merely
adds the envelope to stderr — it cannot change stdout or a success result.

- Alternative rejected: `configureOutput` alone — it renders Commander's own help
  and error text and cannot emit the envelope or choose `2` vs `1` cleanly.
- Alternative rejected: make `--json` global — changes `cli-json-flag`'s contract
  and the help output of every command; out of scope.

### Usage errors: `exitOverride` + re-throw

Call `program.exitOverride()` so Commander throws `CommanderError` instead of
exiting, wrap `program.parseAsync` in the top-level `try`, and in `catch` map
`CommanderError` codes (`commander.unknownOption`, `commander.missingArgument`,
`commander.missingMandatoryOptionValue`, `commander.invalidArgument`) to
`usage` class and exit `2`. `commander.helpDisplayed` / `commander.version` keep
Commander's normal exit `0`.

- Rationale: `exitOverride` is Commander's supported seam; the alternative is a
  manual pre-parse scanner that duplicates Commander's grammar.
- Risk: Commander's error *messages* become the envelope `message`; keep them as
  produced (they are already good) and classify by `code`, not text.

### `--json` success output for the new commands

Each of `validate`, `stats`, `seed`, `next-id` gains an explicit
`--json` branch that builds a JSON object for stdout and returns; the existing
prose path is untouched when the flag is absent. Reuse the shapes the commands
already print (validation errors list, per-role counts, seed map, `{ id }`)
rather than inventing a second data model.

- Rationale: spec's "unchanged without the flag" is trivially satisfied by an
  early branch; no behaviour is routed through a formatter.
- `role-guidance --json` is deliberately not built here: it ships in
  `role-guidance-json` so the `write-item` skill can adopt a structured result
  without waiting on this change. This change still routes its failures (a role
  with no guidance) through the envelope.

## Risks / Trade-offs

- [Changing Commander's exit path can regress help/version exit codes] → assert
  `--help` and `--version` still exit `0` and print to stdout in a test; keep
  `commander.helpDisplayed` on the pass-through list.
- [`process.argv` fallback for `--json` misreads a `--json` meant for another
  earlier command in a pipeline] → only the failure path consults it; a false
  positive adds an envelope to stderr with no stdout effect, and the exit code is
  unchanged.
- [Existing tests assert `status === 1` for cases that are now `2` (usage
  errors)] → update the usage-error assertions to `2`; a completed-run failure
  stays `1`, so the change is visibly narrower than "all exit codes move".
- [~20 call sites to migrate] → mechanical: each becomes `throw new CliError(...)`
  where the class is already obvious from the message ("Error: Provide -i or a
  playbook" is usage; "Item not found" is expected); the top-level `catch` does
  the rest.
- [Envelope for a findings command could be confused with a findings document on
  stdout] → spec pins it: findings are a result (stdout, no envelope), a failure
  to produce a result is the envelope (stderr, no stdout). Stated as two
  scenarios.

## Migration Plan

1. Add `CliError`, the class→code map, `fail()`, and `wantsJson()`; install the
   top-level `catch` and `program.exitOverride()`. Behaviour at this point is
   unchanged except usage errors exiting `2`.
2. Migrate the ~20 `console.error + process.exit(1)` sites to `throw new
   CliError(...)`.
3. Add `--json` branches to the five commands.
4. Update the exit-code assertions the tests pin, add envelope tests.
5. Document exit codes + envelope in `reference/cli.adoc`.

No rollback beyond reverting the commit; the exit-code vocabulary and envelope
are additive except for usage errors moving `1` → `2` and `--json` stderr
changing shape.

## Open Questions

Whether `export neo4j` and `preset` should also gain `--json` is deferred; they
are not in the spec and their stdout is already a file path or listing.
