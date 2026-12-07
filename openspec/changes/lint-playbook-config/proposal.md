## Why

Issue [#46](https://github.com/rattermeyer/antora-tracer/issues/46): `npx antora-tracer lint --json antora-dc-only.yml` lints with the default `requirements-engineering` preset even when the playbook's tracer extension sets `configPath: ../Doc/DesignControl/traceability.yml`.

The CLI loads its configuration in `createExtension` (`src/cli.ts`) *before* it reads the playbook, and that loader only consults `--config`, a discovered `traceability.yml`, and `--preset`. The playbook's own `configPath` is never seen, so the CLI and the site build disagree about which roles and relations exist.

The extension itself already resolves `configPath` relative to `playbook.dir` (`src/antora-extension.ts:304`). The CLI must agree. Every command that harvests a playbook — `lint`, `validate`, `matrix`, `stats`, `seed`, `export neo4j`, `site-graph`, `next-id`, and `query --playbook` — loads configuration the same way, so all of them are affected, not only `lint`.

## What Changes

- Resolve the `configPath` a playbook's tracer extension declares and feed it to the CLI's config loader, resolved relative to the playbook's directory exactly as the extension resolves it.
- Precedence: an explicit `--config` wins; then the playbook's `configPath`; then a discovered `traceability.yml`; then `--preset`.
- Apply it uniformly: pass the playbook path to `createExtension` from every playbook-harvesting call site, so `lint`, `validate`, `matrix`, `stats`, `seed`, `export neo4j`, `site-graph`, `next-id`, and `query --playbook` behave identically.
- A playbook with no declared `configPath` keeps the existing discovery and preset fallback unchanged.

## Capabilities

### New Capabilities
- `cli-config-resolution`: the CLI resolves traceability configuration from the playbook's tracer extension `configPath`, under one documented precedence shared by every graph-building command.

## Impact

- `src/SiteGraph.ts` — new `playbookConfigPath(playbookPath)` helper reading the built playbook's tracer-extension entry.
- `src/cli.ts` — `createExtension(options, playbookPath?)` gains the playbook argument; 9 call sites pass it (`next-id` gains its positional in the sibling change `next-id-playbook-input`).
- `src/index.ts` — re-export `playbookConfigPath`.
- `examples/tracer/modules/ROOT/pages/reference/cli.adoc` — global config-resolution order.
- `examples/tracer/modules/ROOT/pages/reference/configuration.adoc` — CLI precedence beside the extension's.
- `examples/tracer/modules/ROOT/pages/how-to/lint-authoring.adoc` — a playbook lint reads the playbook's config.
- `test/playbook-input.test.ts` — playbook `configPath` honored, `--config` precedence, preset fallback.
- No engine or graph change; no new configuration key.
