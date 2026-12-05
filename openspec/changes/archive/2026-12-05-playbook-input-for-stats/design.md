## Context

See `proposal.md` — Why. `stats` (`src/cli.ts:904`) takes one option, `-i/--input <path>`, and requires it; it calls `collectAdocFiles` then `extension.processFiles`, then prints `graph.getRoleStatistics()` and relationship counts.

Three commands already take a playbook and build the cross-source graph: `seed` (`src/cli.ts:1008`), `export neo4j` (`src/cli.ts:839`), and `site-graph` (`src/cli.ts:1617`). All three branch on `options.input` first and `playbook` second, calling `harvestIntoGraph(extension, playbook)` (`src/SiteGraph.ts:65`), which loads the playbook, aggregates and classifies content, and processes each file with `component`, `module`, `version`, and `sourceRoot`.

Measured on this repository: `stats -i examples/tracer/modules` reports 456 items and 537 relationships; `stats antora-playbook.yml` reports 457 items and 537 relationships — the playbook's `examples/demo` source lies outside the local path, and each item is additionally scoped by `component` and `version`.

## Goals / Non-Goals

**Goals:**
- `stats` reads a playbook and summarizes the whole cross-source graph.
- `-i` behavior is unchanged.
- One harvest implementation, already used by three commands.

**Non-Goals:**
- Changing `harvestIntoGraph` or the graph.
- Adding a `--snapshot` input to `stats`. Snapshots are a separate input surface with their own round-trip concerns; this change does not add it.
- Any new statistic. The same `getRoleStatistics` and relationship summary are printed for both inputs; only the graph they read changes.

## Decisions

### Reuse `harvestIntoGraph`; add no second harvest path

`stats` gains a `[playbook]` argument and the same `if (options.input) … else if (playbook) …` branch `seed`, `export neo4j`, and `site-graph` use. `harvestIntoGraph` is the one implementation of "build the graph from a playbook"; a second one would drift.

**Alternative considered:** have `stats` shell out to `site-graph` and read the snapshot. Rejected — it adds a process, a temp file, and a second failure mode for no gain.

### A playbook and `-i` are mutually exclusive

Passing both exits non-zero naming the conflict, matching `validate` (`openspec/changes/playbook-input-for-validate/`) and how `query` rejects `--snapshot` combined with `--input` (`openspec/specs/cli-query/spec.md`). Silently preferring one would make the reported graph depend on argument order.

### No empty-harvest guard

Unlike `validate`, whose contract is "a pass means the graph is sound", `stats` only reports what the graph contains. A playbook that harvests no items yields a zero summary, which is a visible, accurate answer — not a false pass. Adding a guard here would be a special case with no contract behind it.

## Risks / Trade-offs

- **[The Antora modules are optional dependencies]** → `harvestSiteFiles` already fails with a load error; the change adds no new dependency.
- **[A playbook path requires a git worktree with at least one commit]** → Documented on the `stats` reference entry, as on `validate`.
- **[Playbook harvest is slower than `-i`]** → Harvesting loads Antora and reads the content catalog. `-i` remains the fast path and is unchanged; the playbook is for the multi-source case.
- **[Same ID in two components no longer collides]** → Intended: the playbook scopes identity, so two components may each define `REQ-001` and both are counted.
