# Changelog

All notable changes to the Antora Requirements Traceability Extension.

## [Unreleased]

### Changed
- The example site renders with the `antora-tracer-ui` theme — the fork of `antora-ui-conemso` that carries the status-glyph rules — instead of the upstream `antora-ui-conemso` v1.2.4 bundle. Both example playbooks pin its v1.4.0 release; the site gains a Comment Overview page (a site-wide comment list with JSON export/import); and the reference pages, ADR-017, and the landing-page spec now name `antora-tracer-ui` rather than conemso.

## [0.44.0] — 2026-12-21

### Added
- `antora-tracer role-metadata <role> [--json]` reports the vocabulary a role declares under `roleMetadata` for any declared role, whether or not it has a guidance page. The prose form prints one `key: value` line per declared key, a list joined by `, `; `--json` writes `{ role, metadata }` and omits `metadata` for a role that declares none. A role the configuration does not declare fails, naming the roles it does declare.

### Fixed
- `roleGuidance` merged through `extends` per role, so a project that declared only a role's `page` lost the preset's `idPrefix`: `role-guidance requirement --json` reported no `idPrefix` against `requirements-engineering`. The section now merges per role and per key, as the capability states and as `roleMetadata` and `relations` already did, so an entry overrides only the keys it declares. Declaring `idPrefix` as an empty string clears an inherited prefix — the only clear a `roleGuidance` entry has — and an entry that declares no `page` keeps the base's.
- Link groups and the published `graph.json` no longer depend on the order content files happened to be processed. Registration order followed that order, so two builds of one tree rendered the same items in different orders (59 of 72 changes items in tracer-spec) and published different `graph.json` bytes. `snapshotPayload` sorts items by stable identity and relationships by their endpoint/type key, and the extension's `graph.json` writer emits that payload, dropping the duplicated unsorted copy; `buildRelationGroups` orders groups by `getDeclaredRelationOrder`, which ranks each declared pair once and shares the position with its `reverse`, so an outgoing group and its incoming counterpart rank alike, while undeclared types sort last alphabetically and `traceability-order: relation-type` still means alphabetical with `target-title` ties broken on id.

## [0.43.0] — 2026-12-20

### Added
- `roleMetadata` declares a role's vocabulary — `roleMetadata.requirement.levels: [platform, component]` — merged through `extends` per role and per key, validated when the configuration loads, and reported by `antora-tracer role-guidance <role> --json` as `metadata`. Core stores and reports the values and never interprets them.
- The matrix `rowFilter` grammar gains attribute predicates, `key == 'value'` and `key != 'value'`, for any attribute an item declares, beside `status` equality and tag membership. An item that declares no such attribute fails `==` and passes `!=`.
- `validation.<role>.<status>.requiresRelations` states a gate precisely: `{ relation, role, attributes? }` requires a relationship of that name, authored from either side, to an item of that role whose attributes hold every listed value. `requiresRoles` keeps its meaning, and a rule may declare both.

## [0.42.4] — 2026-12-14

### Fixed
- `tracer:graph[]` and `tracer:graph-coverage[]` ignored the playbook's Kroki configuration. They built their image URLs from the extension's own `krokiServerUrl`/`krokiImageFormat` only, while `asciidoctor-kroki` — used for `[plantuml]` and `[mermaid]` blocks — reads the playbook's `kroki-server-url`/`kroki-default-format` AsciiDoc attributes. A site pointing Kroki at a local server therefore split its diagram rendering: PlantUML/Mermaid blocks went local while the traceability diagrams still called `kroki.io`. `krokiUrl` now falls back to those playbook attributes, so one declaration drives both. An explicit `krokiServerUrl`/`krokiImageFormat` still wins over the playbook attribute, and the environment variables still win over both; the `krokiImageFormat` default (`svg`) no longer shadows the playbook's `kroki-default-format`.

## [0.42.3] — 2026-12-13

### Fixed
- The `tracer:graph[]` diagram labelled every edge with its primary relation name and drew a doubly-authored edge with `dir=both`, so the relation looked bidirectional and its name did not match the item it was drawn around: a `leads_to` edge (use case → requirement) read `leads_to` on the requirement's diagram. Each edge now points away from the node it is reached through and is labelled from that node's side — the primary name from the source, the reverse name from the target (`leads_to` on the use case, `is_derived_from` on the requirement) — matching the relationship lists. A symmetric relation (`conflicts_with`) resolves to itself and is unchanged. A relationship authored from both endpoints is now single-headed and drawn dashed, keeping the provenance without implying the relation has no direction.

## [0.42.2] — 2026-12-13

### Fixed
- The `tracer:graph[]` diagram rendered nothing on a multi-component site. A component-scoped item's graph identity is `component\0version\0id`, and `toDot` used that string verbatim as the GraphViz DOT node name; a raw NUL is not a valid DOT string character, so Graphviz's lexer stopped at it and reported `syntax error … scanning a quoted string`, and Kroki rejected the diagram. The build emitted the Kroki image URL without rendering it, so the failure appeared only in the browser. The node name now maps the NUL separator to `:` (`tracer:main:ARC-001`); unscoped identities are unchanged. The `tracer:graph-coverage[]` (Vega-Lite) and `tracer:config-graph[]` macros are unaffected.

## [0.42.1] — 2026-12-13

### Fixed
- An incoming supersession link rendered the label **"Supersedes"** on the superseded item instead of **"Superseded by"**. The implicit same-role supersession pair (`supersedes` / `superseded_by`) lives in code, not in `relations`, but the display path resolves an incoming edge's reverse type through `getInverseType`, which walked only `relations`; it returned nothing, so the renderer fell back to the edge's own type. `getInverseType` now resolves the pair whenever a role may supersede.
- `isRelationType("supersedes")` and `isRelationType("superseded_by")` returned `false` for the implicit pair, and `getDeclaredRelationTypes()` omitted it, so a `labels` entry keyed by either name raised a false `label-undeclared-relation` warning. All three now account for the implicit pair, matching `isRelationAllowed`.

## [0.42.0] — 2026-12-10

### Added
- Supersession is implicit for every role. A role may author `supersedes` / `superseded_by` to itself without a `relations` entry, because replacing an item is a structural operation of the tool rather than a modelling choice; a role opts out by declaring a `workflow` whose states exclude `superseded`. Previously a role that declared `superseded` as a state but no `supersedes` relation — the example site's `architecture` role — could not supersede at all, and a hand-set `status=superseded` was invisible to the graph.
- `workflow.<role>.baselined` declares the states whose items are frozen: a change to such an item's body requires a new item that supersedes it, never an in-place edit. A state named in `baselined` that the role's `states` does not declare fails configuration loading.
- `diff` reports a baselined item whose `content` or `title` changed without a superseding successor, under a `Baselined items edited in place` heading and in the `--json` `violations` array. The report is advisory: the command still exits `0`, and `validate` is unchanged — a structurally valid in-place edit is a semantic finding, not a graph error. A change confined to `attributes` or `tags` is not reported.
- `diff --baseline <snapshot.json>` accepts a JSON graph snapshot — a `site-graph` output — as the baseline instead of `--from <dir>`, so a run without a git worktree can compare against a published snapshot. The two are mutually exclusive; one of them is now required rather than `--from` alone.
- `supersession check --inherited` classifies each functional link touching a superseded item as `inherited` (a successor already carries the same edge) or `action` (no successor carries it, so the link is the only record of the relationship and needs a decision). An edge is identified by its relation type and its other endpoint, since storage direction is normalized per configuration.

### Changed
- `validate` no longer warns about a functional link to a superseded item when a successor already carries the same link. The successor owns the edge, so warning on the superseded item's redundant copy buried the links that need a decision. On the example site this reduced the stale-link warnings from 19 to the 4 that genuinely require review.

## [0.41.0] — 2026-12-07

### Added
- `tracer:embed[ID]` (and the `traceability:` alias) renders an item defined elsewhere as a read-only block on another page. The copy carries no `id` — the definition keeps the anchor — so a page never renders the same ID twice and every link resolves to the definition. An unknown ID stays literal and warns; the scan skips fences and inline code; nested embeds are depth-bounded and resolution is scoped to the enclosing component version. Pairs with including an item-defining partial from a single page.
- The `multiple-partial-includers` lint rule warns when a partial that declares items is included for real by two or more pages, naming the partial, its items, and the including pages. The lint context gained a `source` scope with the file set, so a rule can read source text the graph does not carry; the rule is skipped for `--snapshot`, which has no files.

### Fixed
- A page that merely *documents* `include::partial$…[]` — the directive inside a source/verbatim fence or an inline code span — was treated as the partial's including page, so matrix and relationship links pointed at the documentation page instead of the page that really includes the partial (or the item's own anchor when none does). The including-page scan now skips fenced and inline-code ranges, matching how the parser already skips them.

## [0.40.0] — 2026-12-07

### Added
- `next-id` accepts an optional `<playbook>` positional, computing the next ID from every component and repository the playbook aggregates — matching `seed`, `matrix`, `validate`, `stats`, and `export neo4j`. `-i <path>` and the remote-allocator path are unchanged; the two sources are mutually exclusive.

### Fixed
- `next-id` counted only unscoped items: `getNextId` scanned the graph's map keys, which are component-scoped identities (`component\0version\0id`) for any harvested item, so `next-id <playbook>` always answered `-001`. It now reads each item's identifier, matching `seed`'s `getPrefixMaxima`.
- `lint`, `validate`, `matrix`, `stats`, `seed`, `export neo4j`, `site-graph`, `next-id`, and `query --playbook` now resolve traceability configuration from the `configPath` a playbook's tracer extension declares, resolved relative to the playbook's directory, before falling back to discovery and the preset. Previously the CLI loaded its configuration before reading the playbook, so a playbook whose extension set `configPath` — for example `../Doc/DesignControl/traceability.yml` — was linted and harvested with the default preset's roles and relations. An explicit `--config` still takes precedence; a playbook with no `configPath` keeps the existing discovery and preset fallback.

## [0.39.0] — 2026-12-06

### Added
- `export neo4j` accepts `--json`, emitting the export result — format, output directory, node and relationship counts, and the file paths written — as one object on standard output, so a Neo4j ingest pipeline reads the result instead of scraping the human receipt. With `--dry-run` it reports the planned export and writes nothing.

### Changed
- **Breaking:** the project now builds on **Antora 3.2** and **js-yaml 5**, moving all seven `@antora/*` core packages to 3.2.3, `@antora/assembler` and `@antora/pdf-extension` to 1.0.1, and `js-yaml` to 5.x. Antora 3.1 and js-yaml 5 are mutually exclusive, as are Antora 3.2 and js-yaml 4, so the line and the parser moved together. The `@antora/assembler` patch is removed: Antora 3.2 stops nulling `componentVersion.files`, which is what the patch worked around (ADR-013 is superseded). The extension's build output is unchanged.
- **Breaking:** the package declares `"engines": { "node": ">=22.12.0" }`. It previously declared no engine floor, so a consumer on an older Node could install it and fail at load; the floor is set by the current dependency requirements (commander 15 needs 22.12).
- **Breaking:** `commander` moves from 12 to 15, `chalk` from 5 to 6, and `dotenv` from 17 to 18. The CLI's error contract — exit codes and the `--json` envelope — is unaffected; it was verified against commander 15.

### Fixed
- An empty or comment-only `traceability.yml` is treated as an empty configuration rather than throwing, since js-yaml 5 raises on empty input where 4.x returned `undefined`.

## [0.38.0] — 2026-12-06

### Added
- The CLI has a machine-observable failure contract. Every command now exits `0` on success, `1` when it ran and found a problem (an unknown item ID, failing validation, a lint error), or `2` when the invocation itself was rejected (an unknown option, a missing required option, two mutually exclusive graph sources). The code is chosen by the failure class, not by the individual command.
- With `--json`, a failed command writes one JSON object to standard error — `{code, message, context}` — where `code` is a stable identifier a caller can branch on without matching message text. `validate`, `stats`, `seed`, and `next-id` now accept `--json` too.
- `role-guidance` accepts `--json`, emitting the resolved guidance as an object (`role`, `page`, `idPrefix`, and `content` with `--content`) instead of the prose `page:` / `idPrefix:` lines. The bundled `write-item` agent skill parses that object.
- A `schema` command dumps the full command tree as JSON — every command's arguments, options, fixed choices, and whether it accepts `--json`, plus the exit-code vocabulary. Built from the registered commander tree, so it cannot drift from the commands that exist.
- `archive` and `remove` honor the global `--dry-run`: they report the planned move or removal, change no file, and skip the confirmation prompt, so a lifecycle change can be rehearsed before it is committed to.

### Changed
- **Breaking:** a rejected invocation now exits `2`, not `1`. `1` is reserved for a completed run that reported a problem. A script that checked `exit != 0` is unaffected; one that assumed every failure is `1` must adopt the class-based codes.
- **Breaking:** on failure under `--json`, the human-readable message on standard error is replaced by the JSON error envelope. A consumer that grepped the colored stderr text sees the envelope instead. Standard output is unchanged — it still carries only a command's success document, or nothing.

### Fixed
- The `cross-spawn` command-injection advisories (critical and high) and a lower `minimatch` advisory are resolved by pinning patched transitive versions in the workspace overrides. Both were dev-only paths with no runtime reach.

## [0.37.0] — 2026-12-06

### Added
- `lint` reports two conditions that were legal but had no reader: `role-no-relations` (warning) for a role named by neither a `relations` source nor a target, and `relation-type-unused` (info) for a declared primary that no stored edge carries — a declared reverse counts as use. Both are `both`-scope and non-blocking, so neither changes the exit code unless `--max-warnings` is raised.
- Shell completion is generated from the registered Commander tree per position, so Bash, Zsh, and Fish offer only the subcommands and options valid after the command already entered. Path options complete filesystem paths; `--format` and the completion argument validate their fixed choices; `--preset`, `--relation`, and `--type` are offered as hints without restricting project-defined input.

## [0.36.2] — 2026-12-06

### Changed
- **Breaking:** `site-graph`'s long output option is `--output`, renamed from `--out` to match `matrix`, `seed`, and `export neo4j`. The short `-o` is unchanged, so only a caller that typed `--out` in full is affected.

### Added
- `matrix` and `process` accept `--json` as an alias for `-f json`, so `--json` requests machine-readable output on every command that supports it. `--json` wins when combined with `-f`.
- Every `query` subcommand accepts `--snapshot <path>`. Previously only `siblings`, `by-role`, and `linked` did, so `reverse`, `outgoing`, `impact`, `isolated`, `orphaned`, and `path` rejected the flag — a snapshot could answer "what are the siblings" but not "what references this".

### Fixed
- `validate` requires an input and fails closed: with neither `-i <dir>` nor a playbook it exits non-zero, matching `stats` and `seed`. It previously printed a note and exited `0`, so a CI step that lost its input path reported a pass over an empty graph.
- `diff` requires both `--from` and `--to`. It previously defaulted both to `.`, so a bare `antora-tracer diff` reported `No changes.` and exited `0`, indistinguishable from a real clean diff.
- The shipped Vale configuration exempts `just as` ("exactly as", not filler) via `TokenIgnores`. Vale's `tokens` are RE2 and cannot express a negative lookahead, so a phrase a rule would wrongly flag can only be exempted this way, and the option is syntax-specific — it belongs on a `[*.adoc]` section, where placing it at the file root aborts Vale with `E100`. A project that shares the shipped styles but keeps its own `.vale.ini` must repeat the exemption: Vale reads one config file and does not inherit one from another.

## [0.36.1] — 2026-11-30

### Fixed
- Traceability links to items defined in a partial resolve to the including page again on a multi-version site. The partial-to-page map deduplicated targets by source file alone, and the page path is identical across component versions, so every version after the first was dropped: `buildXref` then found no target for the later version's item and fell back to a same-page fragment (`#DC-0001`) on a page that does not define it, producing a `possible invalid reference` message and a broken link. Targets are now keyed by source file and version, so each version's links resolve within their own version. Generated matrices read the same map and are fixed by the same change.

## [0.36.0] — 2026-11-25

### Added
- `TraceabilityGraph.getWorkflowValidationErrors()` enforces the configuration's `validation.<role>.<status>.requiresRoles` rules. The key was declared in the config type, populated by the `spec-driven-development` preset, and parsed — but no consumer read it, so a project that configured a gate got none and `validate` reported success for exactly the state the config forbids. An item whose `status` matches a rule must now have a relationship, in either direction, to an item of each required role; the check reads the graph alone, so the CLI and the Antora build share one enforcement point. Configuration loading also rejects a rule that names an undeclared role, a `requiresRoles` value that is not a list, and a rule for an undeclared role — unsatisfiable config now fails at startup instead of silently doing nothing.

### Changed
- Every CLI command keeps stdout machine-readable: only a command's primary output goes to stdout, and progress, status, and confirmation lines go to stderr. `matrix -f json` and `matrix -f csv` previously wrote their progress banner to stdout, so the output could not be piped into a parser without knowing to skip the first line; `seed`, `site-graph`, and `diff-graphs` carried the same hazard for their structured output. Writing to a file with `-o` now leaves stdout empty. No exit code, option, or output content changed. Progress is not suppressed — an interactive user still sees it, and `2>/dev/null` silences it.

### Fixed
- `antora-tracer validate` and the Antora build now fail when an item reaches a status whose configured `requiresRoles` are unmet, instead of reporting success. Previously a configured workflow gate had no effect anywhere.

## [0.35.0] — 2026-11-25

### Added
- `harvestIntoGraph(target, playbook)` builds a playbook's cross-source graph through one code path: it feeds every harvested file into the target and runs the collection-boundary relationship canonicalization. `site-graph`, `seed`, and `neo4j` all use it instead of duplicating the loop, so a command that harvests a playbook can no longer forget the canonicalization pass. Exported alongside `harvestSiteFiles` and the new `HarvestTarget` interface.

### Fixed
- `site-graph` and `seed` produced a different snapshot for an unchanged tree on every run, so `diff-graphs` reported phantom deltas and could not back a change-approval step. Two causes: the harvest returned files in Antora's `findBy` order, which is not stable across runs, and those two commands never ran the collection-boundary canonicalization that `neo4j` and the Antora build path already ran — so a reverse-authored relation (`verified_by:` for the `verifies:` primary) was stored in its authored direction whenever the authoring file was read before the file defining the other endpoint. The harvest now sorts by component, version, module, and path, and every harvesting command canonicalizes once after the last file, so two harvests of an unchanged tree produce identical snapshots and `diff-graphs` reports no changes.

## [0.34.0] — 2026-11-24

### Added
- One exported accessor locates an item block's bounds — `itemBlockBoundsAtOffset`, `itemBlockBoundsAtLine`, and `findItemBlocks` in `src/ItemBlockBounds.ts` — returning header, body, and closing-delimiter offsets, the delimiter form, the item ID, and derived 1-based lines. The parser, the CLI's `archive`/`remove`, and the extension's macro expansion all locate blocks through it, replacing three independent scans with one grammar, so bounds cannot diverge between consumers. Folding the extension's scan in also removes false blocks from headers quoted inside prose; measured on the example site, the shared scan loses no real block and drops 8 false ones, none of which carried a macro. The parser's `extractBlock`/`extractBody` are gone, and `Item.content` and relationship line numbers are unchanged.
- Harvested items record their content-source root, so a relative `sourceFile` resolves to exactly one file when a playbook declares several sources — the self-traceability playbook's three sources each define `modules/ROOT/pages/index.adoc`, and the earlier single-string source path could not tell them apart. `HarvestedFile` and `Item` gain an optional `sourceRoot`, derived from Antora's origin metadata (repository worktree joined with the source's start path) and left unset for a source read from the git tree or for local CLI parsing. `resolveSourceFilePath` prefers the recorded root and falls back to the command's input directory. The root is excluded from the canonical snapshot and the published `graph.json`, alongside `pubUrl`, so no build-machine path reaches a published artifact.

### Changed
- The requirement guidance's Atomicity section now states one obligation per item rather than one SHALL per block, and directs same-level obligations to split into separate items and different-level obligations to become a parent and a refining child. The `requirements-writing` skill's atomicity rules match, and its eval cases gain a paired positive-and-prohibition case.

### Fixed
- Supersession checks see a functional link to a superseded item regardless of which endpoint the configured relation stores as its source. A relation declared with the superseded item as source — `requirement.test.verified_by`, authorable as `verifies:REQ-NNN[]` on a test — was invisible to `validate`'s `stale_link` warning, `supersession check`'s review worklist, and `isOrphaned` (which could wrongly report the item as orphaned). All three now consider both endpoints, so a superseded requirement that still has a live verifier is reported and is not treated as orphaned. `addresses`, `depends_on`, `covers`, and other relations are unchanged.
- Configuration validation rejects a relation set where two relations declare the same `reverse` name for different primaries. Such a configuration made `getInverseType` resolve the reverse name order-dependently — the shadowed relation's reverse could never be resolved — and mis-labelled reverse-direction matrix cells and rendered link labels with no error or warning. The error names the reverse name and both `sourceRole -> targetRole` pairs. Verbatim reuse of one `(primary, reverse)` pair across role pairs stays valid.
- Duplicate item IDs in one file are no longer discarded silently. The parser kept the first block and dropped the rest without surfacing it, so `validate` reported "No validation errors found" and exited `0` while the graph held fewer items than the source. `validate` now reports the duplicate with both file locations and exits non-zero, matching the cross-file case, and the Antora extension fails the build on a same-file duplicate as it already did for cross-file ones. Cross-file detection (the graph) is unchanged.
- `antora-tracer archive <id>` removes the source file when the archived block was its only content, instead of leaving a zero-byte `.adoc` behind. The emptied file was still classified by Antora and showed up in greps and listings as an item that no longer existed, so the documented *move* needed a manual `rm` each time. A file that still holds other items or prose is kept, with the block removed. (`remove` is unchanged.)
- The Agile and IEC 62304 presets' authoring guidance pages now ship in `src/presets/guidance/`, the tree the build copies from. Twenty-three pages (`agile_*.adoc`, `iec_*.adoc`) had been written only into the built `lib/` output, so a clean checkout referenced guidance files that did not exist in source. A guard test now asserts every preset's referenced pages exist under `src/presets`, not just at their runtime-resolved path. The `requirements-engineering-max` preset is now a loadable built-in (it was absent from `BUILT_IN_PRESETS` and failed validation on stale role and relation names); its `quality_attribute`/`quality_scenario` roles and matrices are wired to declared names, and its two orphan guidance pages (`quality.adoc`, `quality_requirement.adoc`) are folded into the pages their roles actually use. The `preset` reference docs list all six built-in presets.
- Inline relationship macros report the line they are authored on. The line was derived from the item's trimmed body with the header line added, so every body-authored relationship was reported one or more lines early — one line per leading blank line at the top of the body. Relationship line numbers now come from the macro's absolute offset in the source file, so `validate` warnings (`dangling_link`, `invalid_relation`) and the `query reverse` and `query siblings` tables name the real macro line. Header-attribute relationships are unchanged and still report the header line.

## [0.33.0] — 2026-11-11

### Added
- Item blocks carry a `tracer-status-<value>` CSS class derived from the item's `status`, so a site stylesheet can attach badges or state icons without the extension emitting presentational markup. The class is emitted unconditionally and carries no decoration by itself; the value is lowercased with non-alphanumeric runs collapsed to `-`, and no class is emitted for an absent or empty status. The `antora-ui-conemso` theme appends a glyph to the title for `draft`, `review`, `approved`, `deprecated`, and `superseded`, and the example site's playbook pins that theme release.
- Item headers accept any role class, not only `.tracer`: `[.tracer.status-draft#REQ-001, item, ...]` is recognized as an item declaration in the parser, macro expansion, superseded-block stripping, and CLI item location.

### Fixed
- Superseded items whose header carries an additional role class, such as `[.tracer.status-draft#REQ-001, item, ...]`, are now hidden when superseded rendering is disabled. Previously only the `.tracer`-only header form was matched, so those blocks stayed visible in the build.

## [0.32.1] — 2026-11-08

### Fixed
- Items defined in partials under a local content source no longer carry an absolute `file://` path as their source file: a `file://` view URL is treated as a filesystem location and the repository-relative source path is used instead, while hosted `http(s)` view URLs stay as authored. Build-machine directories no longer leak into the published `graph.json` snapshot, the Neo4j export, or `query --snapshot` output.

## [0.32.0] — 2026-11-08

### Fixed
- Item blocks closed at end of file are scanned again: a block whose closing `--` delimiter ends the file (an Asciidoctor-valid form) previously went undetected, so its `tracer:links[]` macro and the auto-injected links block rendered as literal prose instead of a relationship list.

### Changed
- Workspace tooling upgraded to pnpm 12, with build permissions declared in `pnpm-workspace.yaml` and generated skill links excluded from agent directories and the Docker build context.

## [0.31.0] — 2026-10-21

### Added
- Named relationship display policies filter outgoing, incoming, and combined links by normalized relation type and endpoint roles or attributes; page-level policies override site/component defaults, including for partial items.
- Matrices can opt into a named policy to omit matching row-to-cell relationships from cells and coverage.

## [0.30.0] — 2026-10-06

### Added
- Playbook graphs and Neo4j exports preserve component- and version-scoped item identity and relationship endpoints, while unscoped local exports retain bare-ID identity.
- Graph queries resolve scoped relationships across components and versions, retaining same-scope duplicate detection and warning on ambiguous out-of-scope targets.

### Fixed
- Preserve authored item IDs when deriving per-prefix seed maxima from scoped graph storage.

## [0.29.0] — 2026-10-05

### Added
- Item headers support comma-separated `tags`, and matrix definitions can filter rows by status and tag using a constrained `rowFilter` expression.

## [0.28.0] — 2026-10-04

### Added
- The CLI installs bundled agent skills for Pi, Claude Code, and OpenAI Codex, with dry-run and explicit overwrite support.
- The `semantic-relation-review` and `abstraction-level-review` skills review traceability links and same-role abstraction drift.
- The `query by-role` CLI subcommand extracts document-ordered role slices, with optional document filtering, context skeletons, and snapshot input.

### Improved
- CLI file scans prune generated directories during traversal, avoiding unnecessary enumeration of dependency and build trees.

## [0.27.1] — 2026-10-03

### Fixed
- Auto-injected collapsible relationship lists render after items whose body ends in a bullet list; without a blank-line separator the collapsible attribute merged into the last list item and the links rendered inside a stray example block.

## [0.27.0] — 2026-10-03

### Added
- The `query siblings` CLI command finds items sharing typed neighbors with a given ID, undirected over declared relations, with shared-neighbor context and supersession status; it supports `--relation` filtering and cross-source `site-graph` snapshots.
- The traceability graph exposes `getSiblings(itemId, relationType?)` as a query API.
- All built-in presets ship role guidance for every role, so projects extending a preset inherit authoring guidance without declaring `roleGuidance`.
- Collapsible relationship lists render inside `====` example-block items by deriving a longer fence from the item delimiter.

### Fixed
- Auto-injected plain link lists no longer merge into the last body paragraph of an item.
- Graph and coverage macro passes locate `====` item bodies correctly instead of scanning past them for `--` delimiters.
- The self-traceability example no longer emits duplicate REQ IDs, and the landing page links the live matrices at their stable path.
- Vale prose linting excludes the spec-derived requirements pages.

## [0.26.1] — 2026-09-30

### Fixed
- Normalize partial include targets so relationships and links resolve consistently.
- Preserve content processing error handling while resolving partial relationships.

## [0.26.0] — 2026-09-29

### Added
- Relationship links can be declared in item headers with configured relation-type attributes and comma- or whitespace-separated targets.
- Enabled items render outgoing and incoming relationship lists automatically, while explicit macros retain directional and placement control.
- Collapsible relationship lists group relation types inside one `Links` disclosure.
- The `query linked` command finds items reachable by role, and shell completion is available for Bash, Zsh, and Fish.

### Fixed
- Inline relationship macros are stripped when documentation contains an empty backtick span.
- Remote `next-id` defers allocator token resolution until it needs the token, allowing unrelated operations to load the config without it.

## [0.25.0] — 2026-09-22

### Added
- The ID allocation server resolves per-prefix `start` and `width` per tenant through an opt-in `tenantPrefixes` override, falling back to the global `prefixes` block, so two tenants can share a prefix without emitting duplicate IDs.

### Changed
- `SqliteStore` now takes a `(tenant, prefix) => number` start resolver instead of a per-prefix map.

## [0.24.4] — 2026-09-21

### Added
- The ID allocation server manages projects at runtime through a token-gated admin API and an `antora-id-server projects` CLI (`list`, `add`, `update`, `remove`); project tokens are stored hashed.
- Docker images and Compose files for serving the generated site (Caddy, with OIDC and Authelia examples) and for running the ID allocation server.

### Changed
- Packages are staged from CI with SLSA provenance and a cosign-signed SBOM, then approved by a maintainer with 2FA.

## [0.24.3] — 2026-09-17

### Added
- `next-id` allocates IDs from a remote allocator via a configured `idAllocation` endpoint; pass `--local` to force a local scan.
- `seed` command exports per-prefix seed values for the ID allocation server.
- `export neo4j` accepts an Antora playbook to harvest all components and repos.
- The CLI loads a `.env` file from the working directory so `${VAR}` interpolation in configuration resolves.

### Fixed
- CLI commands now auto-discover `traceability.yml`/`traceability.yaml` in the working directory (and parent directories) before falling back to the default preset, so a configured `idAllocation` endpoint is honored by `next-id` without an explicit `--config` flag.
- Resolved `js-yaml` dependency advisories via version bump and overrides.

## [0.24.2] — 2026-09-12

### Fixed
- Parse item blocks whose closing `--`/`====` delimiter is the last line of the file (no trailing newline).
- Honor `traceability-links` (and related link-rendering attributes) set globally via the component `antora.yml` or the playbook `asciidoc.attributes`, not just per-page headers.

### Changed
- Derive the Antora component version from the git refname via a projection, removing the hand-maintained version.

## [0.24.1] — 2026-09-04

### Fixed
- Preserve macro text in source blocks and inline code.

## [0.24.0] — 2026-09-03

### Changed
- Renamed the package from `antora-tracer` to `@antora-tracer/core`; the CLI binary name remains `antora-tracer`.

### Added
- Added a `spec-driven-development` preset with the workflow roles (`change`, `use_case`, `adr`, `design_concept`), declarative states, transitions, and validation rules.
- CLI `site-graph` harvest and `diff-graphs` snapshot diffing.
- Per-version `graph.json` snapshot registered in the generated site.
- Expose the `git describe` string as a site key and AsciiDoc attribute.
- Support the `tracer:` alias for rendering macros.

### Fixed
- The Antora extension now reads the playbook configuration from the playbook object, so `configPath` is honored and configured matrices are generated instead of silently falling back to the `requirements-engineering` preset.

## [0.23.0] — 2026-08-27

### Added
- Resolve cross-component relationship xrefs — items in sibling components at the same version now render `component:module:` xrefs in relationship lists

### Fixed
- Matrix links to items in other components now resolve from the site root instead of pointing at the matrix's own component
- Comma-separated inline macro targets (`addresses:REQ-001,REQ-002[]`) now parse as multiple relationships, matching the documented syntax

## [0.22.2] — 2026-08-27

### Fixed
- Reverse relationships (such as `is_derived_from`) are canonicalized after all items are collected, so a reverse edge authored before its target is defined no longer leaves a second edge alongside the primary relation

## [0.22.1] — 2026-08-25

### Fixed
- Correct matrix and overview link prefixes for non-ROOT modules, which produced doubled module names in traceability matrix URLs

## [0.22.0] — 2026-08-25

### Added
- Ship the `@antora/lunr-extension` item-anchor patch in the npm package, with a how-to guide for applying it so traceability items appear as individual search results

## [0.21.1] — 2026-08-25

### Fixed
- Release-consistency check now reads remote refs, so it passes in shallow CI checkouts that lack the maintenance branch and tag locally

### Changed
- `write-item` skill now names the guidance page it followed when presenting a draft

## [0.21.0] — 2026-08-25

### Added
- `role-guidance` CLI command and per-role authoring guidance pages (`requirement`, `design`, `test`, `use_case`) with EARS and Karl Wiegers templates and review checklists
- Agent skills (`write-item`, `use-case-engineering`, `requirements-writing`) that enforce a draft → review → explicit-confirmation flow before writing traceable items
- Release-consistency check script validating version, tag, maintenance branch, playbook refs, and changelog agreement, wired into CI
- Vale prose linting extended with Google, Readability, and neighbor styles, plus an AsciiDoc syntax lint style

### Changed
- The Antora component version is now derived from the git refname via a projection; `main` is an unversioned named prerelease served at `/main/`, with the newest maintenance branch serving `/stable/`

### Fixed
- Preserve empty-string versions for unversioned components
- Build stable docs from the maintenance branch rather than the immutable release tag
- Close unterminated item blocks in example documentation

## [0.20.0] — 2026-08-23

### Added
- Requirement supersession: items can declare `supersedes` links to mark a predecessor as replaced, with derived superseded/orphaned state, validation for self-supersession and cycles, and advisory warnings for stale links targeting superseded items
- CLI `diff` command to derive a traceability delta between two sets of AsciiDoc sources
- CLI `archive` and `remove` commands to move superseded item blocks to `superseded.adoc` and remove orphaned or isolated items
- CLI `query orphaned` command; `query isolated` now lists items with no relationships
- Supersession overview page (totals, per-role stats, superseded items, dangling references) with `renderSuperseded` and `generateOverview` config options
- `traceability:config-graph[]` macro to render the configuration graph
- Preset-to-preset inheritance for configuration presets
- Two-layer skill evaluation harness (`npm run eval:requirements`)

### Changed
- Matrix generation and the overview now use a full graph accumulated across Antora components
- Matrices collapse coverage and status into a single status column
- Relations can declare reverse and display-only labels
- `requirements-engineering` preset slimmed to requirement/design/test roles
- Matrices are generated by the extension at build time; CLI matrix generation retired

### Fixed
- Guard source file resolution against path traversal in the `archive`/`remove` CLI commands
- Vale extension: pin the download to a versioned release and install asciidoctor in CI

## [0.19.0] — 2026-08-19

### Added
- `antora-vale` bundled extension that runs the Vale prose linter against source AsciiDoc from the complete content catalog during `contentClassified`, failing the build at a configurable `minLevel` severity
- Starter Vale style (`lib/src/vale/`) with filler-word, inclusive-language, and non-militaristic-language rules from the documentation style guide

## [0.18.0] — 2026-08-18

### Added
- `allowDuplicateIds` extension config option to opt out of the duplicate-ID build failure (default: fail)

### Changed
- The Antora build now fails when two items define the same ID, instead of silently keeping the first definition and dropping the second
- `validate()` and the `validate` CLI command report duplicate item IDs as errors rather than warnings, so `validate` exits non-zero when duplicates exist

## [0.17.1] — 2026-08-16

### Fixed
- `--config` was silently ignored because the `--preset` option's default value (`requirements-engineering`) took precedence in `createExtension`. Config-defined `inverseLabels` and custom roles never loaded, so complementary relationship pairs were not merged into bidirectional edges and cycle detection reported false circular references (e.g. `REQ-109 -> UC-007 -> REQ-109`). An explicit `--config` now takes precedence over the default `--preset`.

## [0.17.0] — 2026-08-16

### Added
- `query` CLI subcommand for graph traversal: `reverse`, `impact`, `orphaned`, and `path`, each accepting `--json` for machine-readable output
- Agent skills shipped in the npm package for cross-harness installation

### Changed
- Parser: removed legacy macro detection and backward-compat types

### Fixed
- Mark compiled `cli.js` executable so the CLI runs after install

## [0.16.1] — 2026-08-13

### Fixed
- Generated matrices are now registered in the Antora content catalog during
  `contentClassified`, so `xref:attachment$traceability/matrix-*.html[]`
  resolves instead of failing with "target of xref not found" (#6)
- Removed the `postinstall` script — it shipped `patch-package` (a dev
  dependency), so `npm install antora-tracer` failed for consumers with
  "patch-package: not found". Patches are applied in CI via an explicit
  `npx patch-package` step.
- Added `js-yaml` to runtime `dependencies` — it is imported by the config
  loader but was only present transitively, so the CLI failed on a fresh
  install with "Cannot find package 'js-yaml'".

## [0.16.0] — 2026-08-12

### Added
- `krokiServerUrl` extension config option to override the Kroki server base URL (default: `https://kroki.io`)
- `KROKI_SERVER_URL` environment variable support (takes precedence over config)
- Trailing slash is automatically stripped from configured server URLs

## [0.15.1] — 2026-08-12

### Fixed
- Pin `@antora/assembler` and `@antora/pdf-extension` peer dependencies to exact `1.0.0-beta.20` — the `rc.8` release requires `contentCatalog.publishableFamilies` (Antora 3.2+ only)

## [0.15.0] — 2026-08-12

### Added
- Published PDF/DOCX Antora extensions as package subpath exports (`antora-tracer/antora-pdf`, `antora-tracer/antora-docx`)
- DOCX output support via asciidoctor docbook → pandoc pipeline
- `@antora/assembler` and `@antora/pdf-extension` as optional peer dependencies

### Changed
- Extension source files moved to `src/` (built to `lib/src/`)
- Assembler config examples moved to `examples/`

## [0.14.1] — 2026-08-08

### Fixed
- Matrix links use trailing slash (`requirements/`) instead of `/index.html` to avoid server redirects dropping URL fragments
- Matrix links now respect Antora's default `indexify` URL style — pages at the component root produce `pagename/index.html` instead of incorrect `pagename.html` links

## [0.14.0] — 2026-08-08

### Added
- `TraceabilityGraph.merge()` with primary-type-wins semantics for bidirectional relationship merging

## [0.13.0] — 2026-08-07

### Added
- `process_requirement` role and process traceability matrices in `requirements-engineering` preset
- Configurable `traceability-empty` attribute for empty link message style (`none`, `italic`, `admonition`)
- `review-architecture-diagrams` skill for diagram quality reviews

### Fixed
- Architecture, use-cases, requirements, and test-plan now generate as separate PDFs instead of a single combined PDF

### Changed
- Example site restructured following Diátaxis documentation framework
- UI theme version bumped

## [0.12.1] — 2026-08-06

### Fixed
- Partial file macros now expand correctly — `traceability:links[]`, `traceability:outgoing[]`, `traceability:graph[]`, and inline macros in partials are no longer left as raw text in rendered HTML
- Partial items in traceability matrices now link to the including page (`architecture.html#ARC-009`) instead of broken GitHub URLs
- ROOT module prefix no longer appears in same-module xref paths

### Changed
- Macro expansion consolidated — three near-identical methods (`expandOutgoingMacros`, `expandIncomingMacros`, `expandLinksMacros`) replaced by one `expandRelationMacros(file, macroName)`. Net reduction of ~500 lines
- Matrix HTML template split into Mustache partials (`styles`, `header`, `matrix-row`, `footer`). Dead `design-matrix` template and unused `MatrixGenerator` methods removed
- Extension initialization made synchronous, eliminating a race condition on early `contentClassified` events
- Per-item/per-file `console.log` noise replaced with injectable `TracerLogger` (defaults to no-op)

### Docs
- Four new PlantUML architecture diagrams: API overview (class), parser flow (activity), graph lifecycle (state), PreparedFile caching (activity)
- Two new quality attributes: QA-061 (Platform stability), QA-062 (Query performance)
- `update-example-site` skill expanded with diagram checklist and type decision guide

## [0.12.0] — 2026-08-06

### Added
- Kroki image format defaults to `svg` for HTML; `KROKI_IMAGE_FORMAT=png` env var for PDF builds

### Fixed
- Graph isolation per component version — items from one version no longer leak into another version's xref generation, preventing "target of xref not found" errors in multi-version builds
- Partial item xrefs use anchor-only references when source file is a partial path
- PDF build copies use dynamic component version from `examples/antora.yml` instead of hardcoded version

## [0.11.0] — 2026-08-06

### Added
- `toDot` traverses relationships bidirectionally — `traceability:graph[]` now shows items connected via both outgoing and incoming edges
- Lunr indexes item anchors — searching `REQ-002` in the docs links directly to `#REQ-002`
- Landing page uses conemso teal color palette and Roboto font, matching the documentation UI theme
- `use-case-engineering` skill for writing Wiegers-format use cases in AsciiDoc
- Config-driven inverse relationship labels (`inverseLabels` in traceability.yml)
- Relation type labels display underscores as dashes (e.g., `leads_to` → `leads-to`)
- AGENTS.md Consistency section documents cross-layer verification expectations
- Use case role (`use_case`) with `leads_to` relation in example site

### Fixed
- `traceability:graph[]` was missing items connected only via incoming edges
- CI: `patch-package` moved from `postinstall` script to explicit CI step, fixing `npm ci` failures
- Config: `inverseLabels` now correctly merge when extending a preset
- Parser: line-aware delimiter detection in `extractBody`

### Changed
- Use cases UC-001 through UC-005 rewritten in Karl Wiegers tabular format with pre/post conditions
- `traceability:graph[]` and `traceability:graph-coverage[]` documentation updated for clarity

## [0.10.0] — 2026-07-30

### Added
- `traceability:graph[]` macro renders Kroki GraphViz relationship diagrams for items
- `traceability:graph-coverage[]` macro renders Kroki Vega-Lite coverage bar charts
- `toDot(fromId, depth?)` and `toVegaLite(itemId?)` methods on `TraceabilityGraph`
- Circular reference detection in `validate()` — detects cycles in the relationship graph
- `next-id` CLI command returns the next available sequential ID for a given prefix
- `getNextId(prefix)` API method on `TraceabilityGraph`
- Partial file processing: items defined in `partials/` are now included in the graph with links to the source repository
- Automatic matrix sync to component `_attachments/traceability/` during `sitePublished`

### Fixed
- Graph and coverage macros in item titles no longer cause unterminated blocks
- `traceability:outgoing[]` and `traceability:incoming[]` inside backtick code spans are no longer expanded
- `DocumentParser` excludes `traceability:` namespace from inline relationship parsing
- `buildXref` uses `link:` instead of `xref:` for partial items with URL-based source files

### Changed
- Duplicate item ID warning now includes actionable fix suggestions (relationship macro or xref)
- Sphinx comparison page clarifies both tools are language-agnostic, distinguished by markup (reStructuredText/Markdown vs AsciiDoc)
- User guide documents both partial-defines-item and page-defines-item patterns

## [0.7.0] — 2026-07-27

### Added
- Unified `[item, id=X, role=Y]` block macro replaces role-specific macros
- YAML configuration system for roles, relations, and matrices
- Four built-in presets: `requirements-engineering`, `agile`, `medical-iec62304`, `minimal`
- Role-based relation validation at processing time
- Neo4j CSV and Cypher export with `Neo4jExporter`
- Mustache template rendering with `TemplateRenderer`
- Config-driven matrix generation with coverage calculation
- CLI commands: `process`, `matrix`, `validate`, `export neo4j`, `stats`, `preset`
- Graph query methods: `findPath`, `getImpactAnalysis`, `merge`, `getItemsWithRelationTo`
- `processFiles()` API for multi-file processing
- Comprehensive documentation: README, User Guide, Developer Guide
- Self-traceability example site with 36 requirements, arc42 architecture, test plan
- 183 tests covering all components

### Changed
- `RequirementsTraceabilityExtensionV2` renamed to `RequirementsTraceabilityExtension`
- Matrix generation now checks both forward and reverse relationship directions
- HTML matrix cells render multiple related items as a list inside one column cell
- Antora extension uses unified API directly (no v1/v2 split)

### Removed
- `[req]`, `[imp]`, `[test]`, `[doc]` block macros
- Hardcoded relation types (replaced by config-driven relations)
- Hardcoded matrix types (req-impl, req-test, full)
- `AsciidoctorExtension` class (replaced by `DocumentParser`)
- `--v2` CLI flag (unified architecture is default)
- v1 test files and source files

### Fixed
- `isRelationAllowed()` now uses `??` instead of `||` (preserves `false` returns from config loader)
- Matrix coverage calculation for reverse-direction (column→row) relationships
- HTML matrix table structure when multiple items relate to one row
