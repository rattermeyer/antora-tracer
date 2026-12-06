## Context

See `proposal.md` — Why. The failure is version coupling, verified by reading
both sides of it:

- `@antora/playbook-builder@3.1.15/lib/solitary-convict.js:10` uses
  `yaml.CORE_SCHEMA.extend({ implicit: [yaml.types.merge] })` — the js-yaml
  **4.x** API.
- `@antora/playbook-builder@3.2.3/lib/solitary-convict.js:10` uses
  `yaml.CORE_SCHEMA.withTags(yaml.mergeTag)` — the js-yaml **5.x** API
  (`Schema.withTags` was renamed from `extend` in js-yaml 5.0.0, per its
  changelog).
- js-yaml 5.0.0 is a TypeScript rewrite with a wide breaking surface; the
  renamed schema method is the one Antora depends on.

So neither "just bump Antora" nor "just bump js-yaml" works. The minimal proof:
building the site with the four grouped packages at 3.2.3 but js-yaml still
pinned to 4.3.2 fails with `TypeError: yaml.CORE_SCHEMA.withTags is not a
function`.

Our own code is nearly clean on 5.x — tested directly against 5.5.1:

- `load(yamlString)` and `dump(object)` behave as before;
- `dump({prefixes:{…}})` output is **byte-identical** between 4.3.2 and 5.5.1;
- `load("")` **throws** (`expected a document, but the input is empty`) where
  4.x returned `undefined`. This is the one behaviour change, and it touches
  `TraceabilityConfig.ts:284` (`yamlLoad(fileContent)` on the config file).

Constraints:

- The `@istanbuljs/load-nyc-config>js-yaml: ^3.15.1` override is outside this
  change: that package needs the 3.x API and resolves its own copy.
- The assembler patch is version-keyed and must move with the assembler version.

## Goals / Non-Goals

**Goals:**

- One coherent move: all Antora core packages to 3.2.3 **and** js-yaml to 5.5.1
  in the same commit, so the tree is never in a mixed state.
- The example site builds and every matrix generates under Antora 3.2.
- The config loader keeps its current tolerance for an empty config file.

**Non-Goals:**

- Chasing further Antora majors beyond 3.2.
- Rewriting the extension's event handling unless 3.2 requires it.

## Decisions

### Move the whole line in one commit, not incrementally

Bump `asciidoc-loader`, `cli`, `content-aggregator`, `content-classifier`,
`navigation-builder`, `playbook-builder`, `site-generator` to `3.2.3` and the
`js-yaml` direct dep and override to `^5.5.1` together.

- Rationale: every intermediate state is broken (3.2 on js-yaml 4 throws;
  js-yaml 5 on 3.1 throws). The line and the parser are one unit.
- Alternative rejected: keep js-yaml 4 and stay on 3.1 — that is the status quo
  the `ignore` preserves until this change lands.

### Regenerate the assembler patch rather than dropping it

Check whether the patch is still needed against the assembler version the
upgrade lands on, then re-cut it if so.

- Evidence: `@antora/assembler@1.0.1` still ships
  `this.once('componentsRegistered', …)` and
  `[...(componentVersion.origins ?? [])]` — the pre-patch code our patch
  replaces with a `contentCatalog.findBy()` lookup. So the patch is **not**
  obsolete merely by version movement.
- If 1.0.1 changes the upstream code enough that the patch no longer applies
  cleanly, re-cut it against the new source; do not drop it without proving the
  upstream fix landed.
- The `patchedDependencies` key must name the new version exactly, or pnpm
  silently stops applying it.

### Treat an empty config file explicitly

In `TraceabilityConfig.ts`, guard the `yamlLoad(fileContent)` call so an empty
(or whitespace-only) file is handled as it is today — no exception.

- Rationale: js-yaml 5 changed `load("")` from returning `undefined` to
  throwing. The loader's contract (a missing/empty config is tolerated in the
  existing paths) must not regress.
- Alternative rejected: catch-all try/catch around the whole load — it would
  swallow genuine YAML syntax errors the current code reports precisely.

## Risks / Trade-offs

- [Antora 3.2 changes the extension's event payloads (`contentClassified`,
  `sitePublished`)] → the example-site build in CI exercises both handlers;
  a payload change fails the build, not silently. Fix in the same change.
- [The regenerated patch diverges from upstream meaningfully] → note it in the
  patch header, as the current patch does ("Patched for Antora 3.1: …").
- [js-yaml 5's dump formatting drifts somewhere we do not test] → the seed
  YAML and config dumps are asserted byte-for-byte where they matter; expand
  only if a test breaks.
- [The UI bundle or content sources fail under 3.2] → covered by the CI
  integration build; it is the acceptance test.

## Migration Plan

1. Bump the seven `@antora/*` packages and `js-yaml` (direct + override) in one
   commit; regenerate the lockfile.
2. Regenerate the assembler patch; update its `patchedDependencies` key.
3. Guard the empty-config load.
4. Fix any extension/event breakage the CI site build surfaces.
5. Remove the `js-yaml` major `ignore` (and any `@antora` ignore added as a
   stopgap) from `dependabot.yml`.

Rollback: revert the commit; the lockfile override and pins return the tree to
3.1/4.x as one unit.

## Open Questions

Whether the PDF/DOCX profiles need their own version movement beyond the Antora
line is deferred to the build: if `antora-playbook-pdf.yml` still resolves under
3.2, no separate work is needed.
