## 1. Resolve the playbook's configPath

- [x] 1.1 Add `playbookConfigPath(playbookPath)` to `src/SiteGraph.ts`: build the playbook, read the tracer-extension entry, resolve `configPath`/`configpath` against `playbook.dir` when relative — verify it resolves `../Doc/…` against the playbook's directory, not cwd
- [x] 1.2 Return `undefined` when the entry or the key is absent or empty, so the caller keeps its own discovery order — verify a playbook with no `configPath` yields `undefined`
- [x] 1.3 Re-export `playbookConfigPath` from `src/index.ts`

## 2. Thread it through createExtension

- [x] 2.1 Add an optional `playbookPath` parameter to `createExtension`; when set and no `--config`, load the resolved path — verify `lint <playbook>` loads the playbook's config
- [x] 2.2 Keep the order `--config` → playbook `configPath` → discovery → preset — verify `--config` ignores the playbook's path
- [x] 2.3 Swallow a playbook-build failure in the helper call so the harvest reports its own load error — verify a playbook whose Antora modules are absent still reaches the harvest error

## 3. Every harvest call site passes the playbook

- [x] 3.1 `lint` (and its `--fix` rerun), `validate`, `matrix`, `stats`, `seed`, `export neo4j`, `next-id` (positional added by `next-id-playbook-input`)
- [x] 3.2 `query --playbook` inside `resolveQueryGraph`
- [x] 3.3 `site-graph`
- [x] 3.4 Verify each command loads the playbook's config — a matrix name and a custom role come only from it

## 4. Documentation

- [x] 4.1 State the global config-resolution order in `examples/tracer/modules/ROOT/pages/reference/cli.adoc`
- [x] 4.2 Add the CLI precedence beside the extension's in `examples/tracer/modules/ROOT/pages/reference/configuration.adoc`
- [x] 4.3 Note in `examples/tracer/modules/ROOT/pages/how-to/lint-authoring.adoc` that a playbook lint reads the playbook's config

## 5. Verification

- [x] 5.1 Add tests to `test/playbook-input.test.ts`: playbook `configPath` honored, `--config` precedence, preset fallback
- [x] 5.2 Verify the fixture still reports the custom role when the config path is relative to the playbook
- [x] 5.3 Run `pnpm test` and confirm the suite passes
- [x] 5.4 Run `pnpm run lint` and confirm no new findings
