## 1. Add the subcommand

- [x] 1.1 Add `query outgoing <id>` to `src/cli.ts`, mirroring `query reverse` with `graph.getRelationships(id)` and the target endpoint
- [x] 1.2 Support the shared `--json` flag with the `{ item, relationship }` shape
- [x] 1.3 Exit 1 with `Item not found` for an unknown ID; exit 0 with an empty result otherwise

## 2. Regression coverage

- [x] 2.1 Add `test/query-command.test.ts` cases: outbound relationships as a table, empty result, unknown ID, JSON shape
- [x] 2.2 Confirm the table lists every outbound target and the JSON carries the target item plus relationship

## 3. Docs and traceability

- [x] 3.1 Document `outgoing` in `reference/cli.adoc` (subcommand table) and `how-to/query-graph.adoc`
- [x] 3.2 Add the REQ item to the requirements index and a `verifies:REQ-401[]` link on TST-009
- [x] 3.3 Sync the delta spec into `openspec/specs/cli-query/spec.md`

## 4. Verify

- [x] 4.1 Run the query-command tests and the full suite; run `pnpm run lint`
- [x] 4.2 Rebuild the example site and confirm no xref warnings
