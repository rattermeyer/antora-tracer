## 1. Bound the traversal

- [x] 1.1 Add an optional `maxDepth` to `TraceabilityGraph.getImpactAnalysis`, carrying depth on each queue entry
- [x] 1.2 Thread `maxDepth` through the extension wrapper in `src/index.ts`
- [x] 1.3 Add `--distance <n>` to `query impact` in `src/cli.ts`, validating a positive integer

## 2. Regression coverage

- [x] 2.1 Add `test/query-command.test.ts` cases: `--distance 1` direct neighbors, `--distance 2` second hop, invalid distance rejected
- [x] 2.2 Add `test/graph-and-api.test.ts` case: `maxDepth` bounds the walk; undefined keeps the whole component

## 3. Docs and traceability

- [x] 3.1 Document `--distance` in `reference/cli.adoc`, `how-to/query-graph.adoc`, and the `getImpactAnalysis` signature in `reference/api.adoc`
- [x] 3.2 Update the REQ-138 body in the requirements index
- [x] 3.3 Sync the delta spec into `openspec/specs/cli-query/spec.md`

## 4. Verify

- [x] 4.1 Run the query-command and graph-and-api tests; run `pnpm run lint`
- [x] 4.2 Rebuild the example site and confirm no xref warnings
