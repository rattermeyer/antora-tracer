## Why

`next-id` computes the next ID from the graph, exactly as its sibling `seed` does, but unlike `seed` it accepts only `-i <path>` — there is no way to point it at an Antora playbook. A multi-repository project that wants its next `REQ` number has to fall back to scanning one local directory, which misses every other component.

Wiring `next-id` to the playbook surfaced a second defect: `getNextId` scanned `_items.keys()` — the graph's **scoped identity** strings (`component\0version\0id`) — not the item's `id`. Any harvested item is therefore invisible to the scan, and `next-id <playbook>` returned `REQ-001` no matter what the playbook contained. The bug is invisible under `-i`, where items have no component and the key equals the id, which is why it survived. `getPrefixMaxima` already reads `.values().id` correctly, so `seed` was never affected.

## What Changes

- `next-id` accepts an optional `[playbook]` positional, mutually exclusive with `-i/--input`, harvesting the full cross-source graph when given — matching `seed`, `matrix`, `validate`, `stats`, and `export neo4j`.
- Fix `getNextId` to scan item ids, not map keys, so a harvested (component-scoped) item counts toward the next ID.
- Keep `-i <path>` and the allocator behavior unchanged.

## Capabilities

### New Capabilities
- `next-id-playbook-input`: `next-id` accepts either a local path or an Antora playbook, and counts component-scoped items correctly.

## Impact

- `src/cli.ts` — `next-id` gains the `[playbook]` positional, the mutual-exclusion guard, and the harvest branch.
- `src/TraceabilityGraph.ts` — `getNextId` iterates `_items.values()` and reads `item.id`.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc` — the `next-id` entry lists the playbook form.
- `test/playbook-input.test.ts` — help, mutual exclusion, cross-component allocation, local unchanged.
- `test/cli.test.ts` — a component-scoped `getNextId` case.
- No new configuration key.
