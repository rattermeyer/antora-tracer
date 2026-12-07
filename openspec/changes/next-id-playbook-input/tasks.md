## 1. Fix the scoped-key scan

- [x] 1.1 Change `getNextId` (`src/TraceabilityGraph.ts`) to iterate `_items.values()` and read `item.id` — verify a component-scoped `REQ-054` yields `REQ-055`
- [x] 1.2 Confirm the unscoped `-i` path is unchanged — existing `getNextId` tests pass

## 2. Add the playbook input

- [x] 2.1 Add an optional `[playbook]` positional to `next-id`, mutually exclusive with `-i/--input`
- [x] 2.2 Pass the playbook to `createExtension(options, playbook)` so it also picks up the playbook's `configPath`
- [x] 2.3 Harvest through `harvestIntoGraph` when a playbook is given; keep the allocator short-circuit first
- [x] 2.4 Require one of `-i`/playbook when no allocator applies — error names both

## 3. Documentation

- [x] 3.1 Add the `[playbook]` row and an example to the `next-id` entry in `examples/tracer/modules/ROOT/pages/reference/cli.adoc`

## 4. Change artifacts

- [x] 4.1 Note the `configPath` pickup in the `lint-playbook-config` change's scope (next-id joins the commands it covers)

## 5. Verification

- [x] 5.1 Add `next-id` playbook tests to `test/playbook-input.test.ts`: help, mutual exclusion, source required, cross-component allocation, local unchanged
- [x] 5.2 Add a component-scoped `getNextId` case to `test/cli.test.ts`
- [x] 5.3 Run `pnpm test` and confirm the suite passes
- [x] 5.4 Run `pnpm run lint` and confirm no new findings
