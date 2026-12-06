## 1. Move the line and the parser together

- [ ] 1.1 Bump the seven `@antora/*` core packages (`asciidoc-loader`, `cli`, `content-aggregator`, `content-classifier`, `navigation-builder`, `playbook-builder`, `site-generator`) to `3.2.3`, and `js-yaml` (direct dependency in both packages and the workspace override) to `^5.5.1`; regenerate the lockfile and verify `pnpm install --frozen-lockfile` passes.
- [ ] 1.2 Verify the scoped `@istanbuljs/load-nyc-config>js-yaml: ^3.15.1` override still resolves 3.15.x and that `pnpm why js-yaml` shows exactly the two expected lines (3.x for load-nyc-config, 5.x elsewhere).

## 2. Assembler patch

- [ ] 2.1 Determine whether `patches/@antora+assembler+…` still applies against the assembler version the upgrade lands on, and whether upstream fixed the `componentVersion.origins` access it replaces; regenerate the patch if needed and update the `patchedDependencies` key to the exact new version.
- [ ] 2.2 Verify the patch is applied in the built tree (`patchedDependencies` entry resolves, and the patched file contains the rewritten `getAssemblerProfiles`), and that the PDF profile assembly works.

## 3. Config loader empty-file tolerance

- [ ] 3.1 Guard the `yamlLoad(fileContent)` call in `src/config/TraceabilityConfig.ts` so an empty or whitespace-only config file does not throw under js-yaml 5; verify a 0-byte `traceability.yml` still loads (or reports as it does today) and a genuine YAML syntax error is still reported.

## 4. Integration

- [ ] 4.1 Build the example site under Antora 3.2 and confirm every matrix regenerates and the extension's `contentClassified`/`sitePublished` handlers fire; fix any event-payload breakage.
- [ ] 4.2 Full suite, lint, typecheck, and `pnpm audit --audit-level high`; verify the CI integration step is green.

## 5. Cleanup

- [ ] 5.1 Remove the `js-yaml` semver-major `ignore` (and any temporary `@antora` ignore) from `.github/dependabot.yml`, since the override and the Antora line now agree on js-yaml 5; verify Dependabot's next run no longer conflicts with an override.
