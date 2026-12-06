## Why

`export neo4j` is the command a Neo4j ingest pipeline calls, and it is the one
command that prints only a human receipt — `Exported to Neo4j csv format`,
`Nodes: 12`, `Nodes file: /…/nodes.csv`, `Relationships file: …`. Every other
command that a script consumes grew a `--json` form; this one cannot be wrapped
by a uniform `cmd --json` loop, so a pipeline that wants the file paths and
counts must scrape the receipt.

`export neo4j` was explicitly deferred twice: once in the error-contract change
(the failure path is covered, the success shape was not) and once in the CLI
capability analysis. Its output is the last agent-support gap.

## What Changes

- `export neo4j` SHALL accept `--json`, emitting the export result as one JSON
  object on standard output: the format, the output directory, the node and
  relationship counts, and the file paths it wrote.
- The human receipt stays the default when the flag is absent — unchanged.
- With `--json` and `--dry-run` together, the JSON object describes the planned
  export (format, directory, no files, no counts) instead of a completed one, so
  a rehearsal is still machine-readable.

Non-goals: changing what `export neo4j` writes, its options, or its CSV/Cypher
content. `preset --json` stays out (no consumer).

## Capabilities

### New Capabilities

<!-- None. -->

### Modified Capabilities

- `neo4j-export`: the command gains a `--json` form whose stdout is one JSON
  object describing the export, while the human receipt stays the default.

## Impact

- `src/cli.ts`: the `export neo4j` action gains a `--json` option and branch; the
  receipt path is unchanged. The `Neo4jExporter.export()` result already carries
  `nodeCount`, `relationshipCount`, and the file paths.
- `test/cli.test.ts`: a `--json` case asserting the object (format, counts,
  paths) and that stdout is the document alone, plus the unchanged receipt.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc`: the `--json` row in
  the `export neo4j` option table with an example.
- No new dependency; no change to the export itself.
