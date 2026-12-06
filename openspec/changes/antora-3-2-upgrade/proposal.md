## Why

The project is pinned to Antora 3.1.x and js-yaml 4.x, and the two are coupled:
Antora 3.1's `playbook-builder` calls `CORE_SCHEMA.extend({implicit:[types.merge]})`,
which js-yaml 5 removed; Antora 3.2 calls `CORE_SCHEMA.withTags(mergeTag)`, which
js-yaml 4 lacks. So the workspace `js-yaml: ^4.3.2` override and the Antora 3.1
pins hold each other in place, and Dependabot's grouped Antora bump (which moves
`playbook-builder` to 3.2.3) opens a PR that can never pass.

Moving forward is one migration, not a version bump: all seven Antora core
packages, js-yaml 5, the regenerated assembler patch, and two source behaviours
that assume the current versions. Attempted piecemeal — as Dependabot did — each
half fails: 3.2 on js-yaml 4 throws `withTags is not a function`, and js-yaml 5
under 3.1 breaks `.extend`/`types.merge`.

## What Changes

- Move every `@antora/*` package to the 3.2.x line together:
  `asciidoc-loader`, `cli`, `content-aggregator`, `content-classifier`,
  `navigation-builder`, `playbook-builder`, `site-generator` (all `3.2.3`).
- Move `js-yaml` to 5.x: the direct dependency to `^5.5.1`, and the workspace
  override to the same line. The scoped `@istanbuljs/load-nyc-config>js-yaml:
  ^3.15.1` override stays — that package needs the 3.x API and is disjoint.
- Regenerate `patches/@antora+assembler+…` for the assembler version the
  upgrade lands on. The patch rewrites `getAssemblerProfiles` to use
  `contentCatalog.findBy()` because Antora's `componentVersion` lacks
  `origins`/`descriptor`/`files`; assembler 1.0.1 still ships the unpatched
  `componentsRegistered`/`componentVersion.origins` code, so the patch is not
  obsolete — it must be re-cut against 1.0.1 and its `patchedDependencies` key
  updated.
- Handle js-yaml 5's `load("")` behaviour: it throws `expected a document, but
  the input is empty` where 4.x returned `undefined`. The config loader SHALL
  treat an empty configuration file as it does today (no crash).
- Update the `dependabot.yml` group and ignore once the line moves: the
  `@antora` group's `ignore` for `js-yaml` major comes off with the override.

Non-goals: adopting the PDF/DOCX tooling's own majors beyond what the Antora
line requires; changing the extension's event surface (`contentClassified`,
`sitePublished`) unless Antora 3.2 forces it.

## Capabilities

### New Capabilities

<!-- None. -->

### Modified Capabilities

<!-- None: this change moves dependency versions and restores an existing
     behaviour (an empty config file must not crash, as it does not today).
     No requirement changes, so `.openspec.yaml` sets `skip_specs: true`. -->

## Impact

- `package.json` / `id-server/package.json`: `@antora/*` to `3.2.3`, `js-yaml`
  to `^5.5.1`.
- `pnpm-workspace.yaml`: the `js-yaml` override to `^5.5.1`; the assembler
  patch key to the new version.
- `patches/`: a regenerated assembler patch.
- `src/config/TraceabilityConfig.ts`: tolerate an empty config file under
  js-yaml 5.
- `examples/tracer/antora.yml` and the playbook: verify the extension's
  `contentClassified`/`sitePublished` handlers still fire under 3.2.
- `antora-playbook.yml` / `antora-playbook-ci.yml`: the UI bundle and content
  sources must resolve under 3.2.
- No new dependency; the change is version movement plus two source fixes.
