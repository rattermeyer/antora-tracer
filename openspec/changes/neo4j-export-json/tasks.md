## 1. JSON output

- [x] 1.1 Add a `--json` option to `export neo4j` and a branch that emits one object (`format`, `outputDir`, `nodeCount`, `relationshipCount`, and the written file path(s)) to stdout, keeping the receipt as the default; verify `export neo4j -i <dir> --json` prints one parseable object and stdout carries nothing else.
- [x] 1.2 Make `--json --dry-run` emit a plan object (format, output directory; no paths, no counts) and write no file; verify it does so and exits 0.

## 2. Tests

- [x] 2.1 Extend `test/cli.test.ts`: a `--json` export asserts the object's format, counts, and node/relationship file paths; verify the suite passes.
- [x] 2.2 Assert the human receipt is unchanged without `--json`, and that a missing input under `--json` exits 2 with the error envelope on stderr and no document on stdout.

## 3. Documentation

- [x] 3.1 Add the `--json` row to the `export neo4j` option table in `reference/cli.adoc` with an example; verify the example site still builds (`pnpm exec antora antora-playbook.yml`).
