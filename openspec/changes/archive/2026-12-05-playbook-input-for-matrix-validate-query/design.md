## Context

See proposal.md — Why. Four commands already harvest a playbook through one function, `harvestIntoGraph` (`src/SiteGraph.ts:65`): `site-graph` (`src/cli.ts:1627`), `seed` (`src/cli.ts:1017`), `export neo4j` (`src/cli.ts:841`), and `stats` (`src/cli.ts:904`). `harvestIntoGraph` loads the playbook, aggregates and classifies content, and calls `target.process` per file with `component`, `module`, `version`, and `sourceRoot`; `harvestSiteFiles` resolves Antora's `@antora/playbook-builder`, `@antora/content-aggregator`, and `@antora/content-classifier` through `loadAntoraModule`, so a consumer without them installed gets a load error, not a silent fallback.

The three commands in scope read local input differently:

- `validate` (`src/cli.ts:465`) — one option `-i/--input <path>`; `collectAdocFiles` then `extension.processFiles`.
- `matrix` (`src/cli.ts:392`) — `-i/--input <path>` **optional**; processes only when given, then errors "No data in graph" if the graph is empty.
- `query` (`src/cli.ts:1084`) — a command group. The parent holds `-i/--input <path>` (default `.`) and `--json`; `buildQueryGraph` (`src/cli.ts:1101`) reads `cmd.parent.opts().input` and scans it. Three subcommands (`siblings`, `by-role`, `linked`) additionally accept `--snapshot <path>` and each carries its own inline copy of the snapshot-load-plus-deserialize block, guarded by `getOptionValueSource("input") === "cli"`.

Commander is 12.1.0. A positional argument on a command that owns subcommands is not bindable: with `query [playbook]` declared, `query pb.yml reverse REQ-1` fails as `unknown command 'pb.yml'`, and commander parses subcommand args without consuming the parent positional (measured with a local repro). A parent **option** binds cleanly, before or after the subcommand name.

## Goals / Non-Goals

**Goals:**
- One graph-resolution path: a playbook harvests through `harvestIntoGraph`; the command surface only chooses the source.
- `-i` stays the fast local path and its behavior does not change.
- The three commands reject a second graph source instead of silently preferring one.

**Non-Goals:**
- Changing `harvestIntoGraph`, `harvestSiteFiles`, or the graph — the engine already handles multi-source.
- Repeated `-i` for `matrix`/`validate`. Several roots is what the playbook is for; local input stays single-path.
- Adding a playbook to `process`, `next-id`, `diff`, `archive`, or `remove`. Out of scope for this change.
- A playbook-vs-snapshot precedence rule for `query`. They conflict and the command says so.

## Decisions

### `validate` and `matrix` take a positional; `query` takes `--playbook`

`stats`, `seed`, `export neo4j`, and `site-graph` all take a `[playbook]` positional. `validate` and `matrix` match them: `.argument("[playbook]", "Antora playbook to harvest (all components/repos)")` and the `if (options.input) … else if (playbook) …` branch.

`query` cannot. Commander 12 does not bind a parent positional when the command has subcommands — `query <playbook> reverse REQ-1` errors — so the playbook would have to be a positional on each of the eight subcommands (`query reverse <id> [playbook]`), which is worse: it moves the source flag to the end of every call and diverges from `site-graph`/`seed`. The group takes `--playbook <path>` instead, consistent with its existing parent-level `-i` and `--json`.

**Alternative considered:** declare `query reverse <id> [playbook]` on the subcommands. Rejected — eight declarations, an awkward trailing positional, and a second input convention in the same command.

**Alternative considered:** shell out to `site-graph` and read a snapshot. Rejected — a process, a temp file, and a stale-snapshot failure mode for no gain.

### One `resolveQueryGraph` helper replaces the three inline snapshot blocks

`siblings`, `by-role`, and `linked` each inline the same block: read the snapshot, `deserializeSnapshot`, build an extension, replay items and relationships. Adding the playbook source would make that three branches times three copies. Instead one helper resolves the graph from whichever source the options name:

```
input | playbook | snapshot -> graph  (mutually exclusive; error names the conflict)
```

The three actions call it and drop their copies. This is a refactor the change pays for by not tripling the branch, not a new abstraction.

### The empty-harvest guard lives in `validate`

`harvestIntoGraph` is shared with `site-graph`, where an empty snapshot is a legitimate output. The guard belongs to the command whose contract is "a pass means the graph is sound": after harvesting, check the item count and exit non-zero with a message naming the playbook. `matrix` needs no equivalent guard — it already errors when the graph is empty (`matrix` prints "No data in graph" and exits 1).

### Local `-i` keeps its zero-item pass

A playbook that resolves no reference fails silently — INFO log, empty graph, exit 0 — which is the trap. Pointing `-i` at an item-less directory is an explicit choice with a visible summary, and the scaffolded-project check validates an empty scaffold and expects exit 0. The guard is playbook-only; `-i` behavior is unchanged.

## Risks / Trade-offs

- **[The Antora modules are optional dependencies]** → `harvestSiteFiles` already fails with a load error; no new dependency. The message should name the missing module so the fix is obvious.
- **[A playbook path needs a git worktree with at least one commit]** → Documented on the `validate` and `matrix` reference entries. The zero-commit case is exactly what the empty-harvest guard turns from a silent pass into a failure.
- **[`matrix` with neither input currently reads an empty graph]** → Today `matrix` with no `-i` only errors if the graph is empty; it never required an input. After the change, neither input is still allowed (the "No data in graph" error covers it), so no new required argument is introduced.
- **[Refactoring the three snapshot blocks is churn]** → Contained to `src/cli.ts`; the snapshot tests in `test/query-command.test.ts` exercise the behavior the helper preserves. Net line reduction.
- **[Same ID in two components no longer errors under `validate <playbook>`]** → Intended: the playbook scopes identity, so two components may each define `REQ-001`. This is the behavior local input cannot express.
