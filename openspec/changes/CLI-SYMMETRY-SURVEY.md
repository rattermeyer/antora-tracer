# CLI command symmetry — survey

A read-only survey of the surface asymmetries in the `antora-tracer` CLI, gathered from `src/cli.ts` and each command's `--help`.
It is not itself a change; it is the shared context for the five proposals that address its findings.
Each finding points at the proposal that resolves it, or records that it is left as-is on purpose.

## The graph-source axis

Three ways to obtain a graph exist — local `-i <path>`, an Antora playbook, a `site-graph` snapshot — but no command accepts all three, and the playbook is spelled two ways.

| Command | local `-i` | playbook | snapshot |
|---|---|---|---|
| `process` | ✅ required | ❌ | ❌ |
| `matrix` | ✅ | ✅ positional `[playbook]` | ❌ |
| `validate` | ✅ | ✅ positional | ❌ |
| `export neo4j` | ✅ | ✅ positional | ❌ |
| `stats` | ✅ | ✅ positional | ❌ |
| `seed` | ✅ | ✅ positional | ❌ |
| `next-id` | ✅ required | ❌ | ❌ |
| `query` (9 subcommands) | ✅ (default `.`) | ✅ **`--playbook` option** | ✅ **only 3 of 9** |
| `supersession check` | ✅ (default `.`) | ❌ | ❌ |
| `diff` | `--from`/`--to` dirs | ❌ | ❌ |
| `site-graph` | ❌ | ✅ positional (required) | — |
| `diff-graphs` | ❌ | ❌ | ✅ `--from`/`--to` |
| `archive` / `remove` | ✅ (default `.`) | ❌ | ❌ |

## Findings

### 1. Snapshot input is partial → `query-snapshot-all-subcommands`

`--snapshot` is declared on `siblings`, `by-role`, and `linked` only (`src/cli.ts:1269,1329,1394`).
`reverse`, `outgoing`, `impact`, `isolated`, `orphaned`, and `path` are the same graph queries over the same graph, but reject the flag with `unknown option`.
A cross-source snapshot can answer "what are the siblings" but not "what references this" — the more basic question.

### 2. `validate` fails open on missing input → `validate-requires-input`

`stats` and `seed` exit non-zero when given neither `-i` nor a playbook.
`validate` prints `No input specified, validating current graph...` and **exits 0** (`src/cli.ts:544`), so a CI step that forgets its `-i` reports success.

### 3. Two ways to ask for JSON → `cli-json-flag-alias`

`matrix` and `process` emit JSON only via `-f json`; `query`, `supersession`, `diff`, and `diff-graphs` emit it via `--json`.
A user who learned one spelling is surprised by the other.

### 4. `diff` with no arguments reports a vacuous pass → `diff-requires-paths`

`--from` and `--to` both default to `.` (`src/cli.ts:1634`), so bare `antora-tracer diff` diffs `.` against `.`, prints `No changes.`, and exits **0** — indistinguishable from a real clean diff.

### 5. Output flag spelling drifts → `site-graph-output-flag`

`site-graph` uses `-o, --out` (`src/cli.ts:1676`); `matrix`, `seed`, and `export neo4j` use `-o, --output`.
Same short flag, different long name.

## Deliberately left as-is

These are real asymmetries that are **not** defects, and no proposal changes them. Recorded so they are not re-discovered and re-litigated.

- **Playbook as a positional vs an option.** Six commands take `[playbook]`; `query` takes `--playbook <path>` (`src/cli.ts:1121`). Commander cannot bind a positional on a command that owns subcommands (`query <playbook> reverse REQ-1` fails with `unknown command`), so `query`'s form is forced. Rejected: a positional on each subcommand — eight declarations and a second input convention in one command.
- **Snapshot stays out of the build/mutate commands.** `matrix`, `validate`, `stats`, `seed`, `export neo4j`, `next-id`, `archive`, `remove` build or mutate sources; a snapshot is a query-time graph with no use to them.
- **Playbook stays out of `process`, `next-id`, `diff`, `archive`, `remove`.** Out of scope for this set; the commands that need the cross-source graph already accept it.
- **`diff` / `diff-graphs` keep `--from`/`--to` rather than `-i`.** They compare two inputs; `-i` names one.

## Cross-cutting implementation note

`query` already has one helper that resolves the graph: `resolveQueryGraph(cmd, snapshot?)` (`src/cli.ts:1131`).
It takes a `snapshot` argument and already implements the three-way mutual exclusion (`--input` / `--playbook` / `--snapshot`).
Only `siblings`, `by-role`, and `linked` pass it (`:1233,1293,1358`); the other six call `resolveQueryGraph(cmd)` with no snapshot.
Each of the three declares its own `.option("--snapshot <path>", …)`, so the declaration can be shared.
This means finding 1 is a wiring change over existing code, not a new graph path — see `query-snapshot-all-subcommands/design.md`.
