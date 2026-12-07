## Context

`createExtension` (`src/cli.ts:112`) resolves the CLI's configuration and returns the extension the command then harvests into. It reads, in order, an explicit `--config`, a `traceability.yml` discovered from the working directory, and `--preset`. It runs before the playbook is read, so the playbook's own tracer-extension `configPath` never reaches it.

The Antora extension resolves the same key itself (`src/antora-extension.ts:304`): `configPath`, absolute or joined to `playbook.dir`. `findTraceabilityExtensionEntry` (`src/SiteGraph.ts`) already locates that extension entry for `harvestIntoGraph`. So the value is one call away, and the CLI only needs to agree with the extension on how to resolve it.

## Goals / Non-Goals

**Goals:**
- One config-resolution order, applied by `createExtension` for every command: `--config` → playbook `configPath` → discovery → preset.
- The playbook `configPath` resolved the way the extension resolves it — relative to `playbook.dir`, not cwd.
- `lint`, `validate`, `matrix`, `stats`, `seed`, `export neo4j`, `site-graph`, `next-id`, and `query --playbook` all pass the playbook through the same path.

**Non-Goals:**
- Changing the extension's own resolution; the CLI conforms to it.
- A new CLI flag or configuration key.
- Relocating the harvest; it still runs through `harvestIntoGraph`.

## Decisions

### A `playbookConfigPath` helper in `SiteGraph.ts`

The playbook must be built to read its extension entry, which is what `harvestSiteFiles` already does through `@antora/playbook-builder`. A small helper reuses `loadAntoraModule` and `findTraceabilityExtensionEntry`, builds the playbook once, and returns the resolved path or `undefined`:

```
playbookConfigPath(playbookPath) -> string | undefined   (absolute, dir-resolved)
```

**Alternative considered:** build the playbook inside `createExtension`. Rejected — the Antora module loading and entry-matching already live in `SiteGraph.ts`; duplicating them in `cli.ts` would put the `require`-match list in two places.

**Trade-off:** the playbook is built twice per command — once here for its config, once in `harvestSiteFiles`. Measured at ~1 ms per build for the example playbook; not worth threading a cached playbook through the harvest API.

### `createExtension` gains an optional playbook argument

`createExtension(options, playbookPath?)` — the playbook is only known from the command's positional or option, so it is passed in, not read from `options`. When present and no `--config` is given, the helper's path is loaded; a build failure (Antora modules absent) is caught and falls through to discovery, so the harvest reports its own load error rather than a misleading config error.

### All harvest call sites pass the playbook, including `next-id`

The bug is that config is loaded independently of the harvest. Every command that harvests the playbook must pass it, or the inconsistency just moves to whichever command was missed. `query --playbook` passes it inside `resolveQueryGraph`; `site-graph` passes its positional.

## Risks / Trade-offs

- **[A playbook with a broken `configPath` now fails where it before silently used the preset]** → Intended: the same file fails the site build. The error names the resolved path.
- **[The playbook is built twice]** → ~1 ms; no cached-playbook API is worth the complexity.
- **[`-i` commands are untouched]** → `createExtension(options)` with no playbook keeps the exact prior order.
