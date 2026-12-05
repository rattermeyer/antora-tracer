## Why

`antora-tracer stats` reports the traceability graph for one local path and nothing else. It takes `-i/--input` and requires it; the only other commands that accept an Antora playbook — `seed`, `export neo4j`, and `site-graph` — do so through the shared `harvestIntoGraph`. So the one command whose job is to summarize the graph cannot read the graph the project actually builds: the cross-source one the playbook aggregates.

Pointing `stats -i` at a common parent has the same failure mode as `validate -i`: the walk ingests whatever else is under the path, and every item is scoped by bare ID, so the same ID in two components collides. The playbook scopes each item by component and version, which is the distinction a statistics summary should show.

Measured on this repository (0.19.0 / built CLI):

| | `stats -i examples/tracer/modules` | `stats antora-playbook.yml` |
|---|---|---|
| Items | 456 | 457 |
| Relationships | 537 | 537 |
| Item identity | bare ID | `component + version + id` |

The playbook counts one more item: its `examples/demo` content source is outside `examples/tracer/modules`, so `-i` at that path cannot see it. `-i` pointed at the repository root instead would pick up `evals/fixtures/**` and every other `.adoc` under it. The playbook is the only input that yields exactly the built graph, scoped by component and version.

`stats --help` already works — Commander adds `-h, --help` to every command — so the gap is input only.

## What Changes

- Let `stats` accept a playbook as well as `-i`, the way `seed`, `export neo4j`, and `site-graph` already do.
- Build the summary from every component and repository the playbook aggregates, so counts are per-source-scoped and a same-ID item in two components is counted as two items.
- Keep `-i` behavior unchanged, and make the two inputs mutually exclusive: a run takes `-i` roots or a playbook, not both.
- Document the playbook form on the `stats` reference entry.

## Capabilities

### New Capabilities
- `stats-playbook-input`: The `stats` command reads an Antora playbook and summarizes the complete cross-source graph, as an alternative to `-i/--input`.

### Modified Capabilities
<!-- None. No existing spec covers the stats command's input; the delta spec is the new capability above. -->

## Impact

- `src/cli.ts` — the `stats` command gains a `[playbook]` argument and the `if (options.input) … else if (playbook) …` branch that `seed` and `export neo4j` already use, with the no-input error widened to name either input.
- `src/SiteGraph.ts` — no change; `harvestIntoGraph` is reused as it is.
- `src/index.ts` — no change; `getRoleStatistics` and `getAllRelationships` already exist on the graph.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc` — the `stats` entry gains the playbook form.
- `test/stats-playbook.test.ts` — coverage for playbook statistics, cross-component counting, mutual exclusion, and the `-i` regression.
- No engine change. This is a CLI surface change over `harvestIntoGraph`, which already exists and is used by three commands.
