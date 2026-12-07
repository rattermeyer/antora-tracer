## Context

`next-id` (`src/cli.ts`) resolves the extension through `createExtension`, reads `idAllocation` from the config, and otherwise scans a local path with `collectAdocFiles` + `extension.getNextId(prefix)`. Its sibling `seed` — the same "max over the graph" computation, minus the allocator — takes a `[playbook]` positional and harvests through `harvestIntoGraph`. `matrix`, `validate`, `stats`, and `export neo4j` do the same.

`getNextId` (`src/TraceabilityGraph.ts:1369`) iterates `this._items.keys()`. The graph keys items by `itemIdentity` (`src/types.ts:50`): the id alone when the item has no component, and `component\0version\0id` when it does. A harvested item always has a component, so its key never matches `^<prefix>-(\d+)$` and contributes nothing. `getPrefixMaxima` reads `this._items.values()` and `.id`, so it is correct — which is why `seed` reports the right maxima on the same graph that makes `next-id` return `-001`.

## Goals / Non-Goals

**Goals:**
- `next-id` takes a playbook or a local path, mutually exclusive, matching `seed`.
- Scoped items count toward the next ID, so the playbook form is correct.
- `-i` and the remote-allocator path are unchanged.

**Non-Goals:**
- `role-guidance` — it reads configuration only, no graph; `--config` already serves it. See Decisions.
- Relocating the harvest or the allocator call.

## Decisions

### `next-id` gets a positional playbook; `role-guidance` does not

`next-id` computes over the graph, like `seed`, so a playbook is a real second input and the command should match its siblings. `role-guidance` reads only `roleGuidance` from the configuration and never touches the graph; its input is a **config pointer**, not a graph source. Its true peer is `config validate`, which is also config-only and takes no playbook. Adding `[playbook]` there would overload the positional to mean "config pointer" in one command and "graph source" in eight others — the exact asymmetry worth avoiding. A project whose config is reached by a playbook `configPath` resolves it with `--config`, or by running from the config's directory where discovery finds it.

### The allocator short-circuit stays first

When `idAllocation.endpoint` is configured and `--local` is absent, the command contacts the allocator and does not touch the graph — a playbook is not needed and must not be harvested. The mutual-exclusion guard runs before `createExtension` (so it fires even when an allocator is configured): passing both a playbook and `-i` is a usage error regardless of whether either would be read. The harvest branch runs only when no allocator applies.

### Fix `getNextId` at its source, not in `next-id`

The scoped-key bug is in the graph method every caller shares; patching the command would leave other callers wrong. `getNextId` now mirrors `getPrefixMaxima`: iterate `_items.values()`, read `item.id`. The existing `-i` tests pass unchanged because their items are unscoped.

## Risks / Trade-offs

- **[`getNextId` now counts an item whose stored id differs from its key]** → Intended; the id is the authorable identifier the allocator must not collide with.
- **[A playbook path needs a git worktree and the Antora modules]** → Same requirement as `seed`, `matrix`, `validate`; documented.
