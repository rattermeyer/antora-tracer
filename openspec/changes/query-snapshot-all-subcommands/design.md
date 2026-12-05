## Context

See `../CLI-SYMMETRY-SURVEY.md` — finding 1, and its cross-cutting note.

`query` is a command group. The parent declares `-i/--input` (default `.`), `--playbook`, and `--json` (`src/cli.ts:1117`). One helper builds the graph: `resolveQueryGraph(cmd, snapshot?)` (`src/cli.ts:1131`), which already takes a `snapshot` argument and already implements the three-way mutual exclusion (`--input` / `--playbook` / `--snapshot`).

Only `siblings`, `by-role`, and `linked` pass it (`:1233,1293,1358`). Each declares its own `.option("--snapshot <path>", "Read a canonical site-graph snapshot")` (`:1269,1329,1394`) — three identical declarations. The other six (`reverse`, `outgoing`, `impact`, `isolated`, `orphaned`, `path`) call `resolveQueryGraph(cmd)` with no snapshot and declare no option, so commander rejects `--snapshot` before the action runs.

## Goals / Non-Goals

**Goals:**
- `--snapshot` works on all nine subcommands.
- One declaration of the option, not nine.
- Local default and the mutual-exclusion errors unchanged.

**Non-Goals:**
- Snapshot on any other command (see the survey's "Deliberately left as-is").
- Moving the option to the parent command — the per-subcommand pattern is what the three working subcommands already use; changing it would touch working code for no gain.
- Any change to `resolveQueryGraph`; it already supports this.

## Decisions

### Declare the option once, apply it nine times

The three existing declarations are byte-identical. Extract them to one string constant (`SNAPSHOT_OPTION` or similar) and apply `.option(SNAPSHOT_OPTION, …)` to all nine subcommands. The action body for the six additions is the existing three-line pattern: read `cmd.opts().snapshot` and pass it to `resolveQueryGraph`.

**Alternative considered:** declare `--snapshot` on the parent `query` command so it applies to every subcommand at once. Rejected — the parent already carries `-i` and `--playbook`, and a parent option would require every subcommand to read `cmd.parent.opts().snapshot`, a different pattern from the sibling options and a rewrite of the three working subcommands.

### No new graph path

`resolveQueryGraph` already branches: snapshot → deserialize; playbook → harvest; else → local scan. The six additions reuse it verbatim. The change is wiring, not logic, which is why it is the cheapest of the five findings.

## Risks / Trade-offs

- **[Six more places to keep in step]** → One shared constant removes the drift; the option declaration has a single home.
- **[A snapshot's IDs must be globally unique across sources]** → Pre-existing and already documented for the three supported subcommands (see `cli-query` "Multi-source linked queries require globally unique IDs"); the six additions surface the same prerequisite, not a new one.
- **[Wider surface to test]** → The three existing subcommands already test the helper; the additions test that each passes the snapshot through.
