/**
 * Site-graph harvest — build the complete cross-source traceability graph for
 * an Antora playbook without generating any site output.
 *
 * Reuses Antora's `playbook-builder`, `content-aggregator`, and
 * `content-classifier` (loaded lazily so the CLI works without them) to
 * resolve the content catalog, then returns each AsciiDoc page/partial with
 * its `component`, `module`, and version scope for the caller to feed into the
 * core parser. No `convertDocuments`/`composePage`/`publishFiles` runs.
 */

import { isAbsolute, join } from "node:path";
import type { ParserError, ParserWarning } from "./DocumentParser.js";

/** A harvested AsciiDoc file with its Antora scope metadata. */
export interface HarvestedFile {
  path: string;
  content: string;
  component?: string;
  module?: string;
  version?: string;
  pubUrl?: string;
  /**
   * Absolute directory of the content source this file came from — the
   * repository worktree joined with the source's start path. Joining `path`
   * to it yields exactly one file on disk, even when two sources declare the
   * same relative path. Unset when the source provides no worktree (e.g. a
   * bare repository read from the git tree).
   */
  sourceRoot?: string;
}

type PlaybookBuilder = (args: string[]) => Record<string, any>;
type AggregateContent = (playbook: any) => Promise<any[]>;
type ClassifyContent = (playbook: any, aggregate: any[], config: any) => any;

/**
 * The slice of the extension the harvest drives: per-file ingestion plus the
 * collection-boundary canonicalization. Structural so this module does not
 * depend on the extension class.
 */
export interface HarvestTarget {
  process(
    content: string,
    options: {
      sourceFile?: string;
      component?: string;
      module?: string;
      version?: string;
      pubUrl?: string;
      sourceRoot?: string;
    },
  ): HarvestDiagnostics | undefined;
  graph: { canonicalizeRelationships(): void };
}

/** Parser diagnostics accumulated across a harvest. */
export interface HarvestDiagnostics {
  warnings: ParserWarning[];
  errors: ParserError[];
}

/**
 * Harvest a playbook and feed every file into the target's graph.
 *
 * Canonicalization runs once after the last file. A reverse-authored relation
 * (`verified_by:` for a `verifies:` primary) is only flipped to its primary
 * direction when both endpoints already exist in the graph, so without this
 * pass the stored direction depends on which endpoint's file was ingested
 * first — and harvest order is not guaranteed (ADR-015).
 */
export async function harvestIntoGraph(
  target: HarvestTarget,
  playbookPath: string,
): Promise<HarvestDiagnostics> {
  return harvestFilesIntoGraph(target, await harvestSiteFiles(playbookPath));
}

/**
 * Feed an already-harvested file set into the target's graph — the split from
 * {@link harvestIntoGraph} so a caller that also needs the files (lint, for its
 * source-scoped rules) harvests once and passes them here.
 */
export function harvestFilesIntoGraph(
  target: HarvestTarget,
  files: readonly HarvestedFile[],
): HarvestDiagnostics {
  const diagnostics: HarvestDiagnostics = { warnings: [], errors: [] };
  for (const file of files) {
    const parsed = target.process(file.content, {
      sourceFile: file.path,
      component: file.component,
      module: file.module,
      version: file.version,
      pubUrl: file.pubUrl,
      sourceRoot: file.sourceRoot,
    });
    if (!parsed) continue;
    diagnostics.warnings.push(...parsed.warnings);
    diagnostics.errors.push(...parsed.errors);
  }
  target.graph.canonicalizeRelationships();
  return diagnostics;
}

/**
 * Locate the antora-tracer extension entry in a playbook. Shared by the
 * extension's `loadConfig` and the CLI harvest path so the `require`-match
 * list has a single home.
 */
export function findTraceabilityExtensionEntry(
  playbook: unknown,
): Record<string, unknown> | undefined {
  if (typeof playbook !== "object" || playbook === null) return undefined;
  const root = playbook as Record<string, unknown>;
  const antora = root.antora;
  const antoraRoot =
    typeof antora === "object" && antora !== null
      ? (antora as Record<string, unknown>)
      : undefined;
  const extensions = antoraRoot?.extensions ?? root.extensions;
  if (!Array.isArray(extensions)) return undefined;
  for (const entry of extensions) {
    if (typeof entry !== "object" || entry === null) continue;
    const candidate = entry as Record<string, unknown>;
    const requireValue =
      typeof candidate.require === "string" ? candidate.require : undefined;
    const name =
      typeof candidate.name === "string" ? candidate.name : undefined;
    if (
      requireValue === "@antora-tracer/core/antora-extension" ||
      requireValue === "./lib/src/antora-extension.js" ||
      (requireValue?.includes("antora-tracer") ?? false) ||
      name === "antora-requirements-traceability"
    ) {
      return candidate;
    }
  }
  return undefined;
}

/**
 * The `configPath` a playbook's tracer extension declares, resolved against the
 * playbook's own directory. Undefined when the playbook declares no tracer
 * extension or no path, so the caller keeps its own discovery order.
 *
 * The extension resolves its `configPath` relative to `playbook.dir`; the CLI
 * must agree, or a playbook that names `../Doc/…` loads from the wrong root.
 */
export async function playbookConfigPath(
  playbookPath: string,
): Promise<string | undefined> {
  const buildPlaybook = await loadAntoraModule<PlaybookBuilder>(
    "@antora/playbook-builder",
  );
  const playbook = buildPlaybook(["--playbook", playbookPath]);
  const entry = findTraceabilityExtensionEntry(playbook);
  if (!entry) return undefined;
  const config =
    typeof entry.config === "object" && entry.config !== null
      ? (entry.config as Record<string, unknown>)
      : entry;
  const declared = config.configPath ?? config.configpath;
  if (typeof declared !== "string" || declared.length === 0) return undefined;
  return isAbsolute(declared)
    ? declared
    : join(
        typeof playbook.dir === "string" ? playbook.dir : process.cwd(),
        declared,
      );
}

async function loadAntoraModule<T>(name: string): Promise<T> {
  try {
    const mod = (await import(name)) as { default?: T };
    return (mod.default ?? mod) as T;
  } catch {
    throw new Error(
      `'site-graph' requires '${name}', which is not installed. ` +
        `Install it (npm install ${name}) to harvest site graphs.`,
    );
  }
}

/**
 * Resolve a playbook to its content catalog and return every `.adoc` page and
 * partial with its component, module, and version scope.
 */
export async function harvestSiteFiles(
  playbookPath: string,
): Promise<HarvestedFile[]> {
  const buildPlaybook = await loadAntoraModule<PlaybookBuilder>(
    "@antora/playbook-builder",
  );
  const aggregateContent = await loadAntoraModule<AggregateContent>(
    "@antora/content-aggregator",
  );
  const classifyContent = await loadAntoraModule<ClassifyContent>(
    "@antora/content-classifier",
  );

  const playbook = buildPlaybook(["--playbook", playbookPath]);
  const extEntry = findTraceabilityExtensionEntry(playbook);
  const rawConfig =
    extEntry && typeof extEntry.config === "object" && extEntry.config !== null
      ? (extEntry.config as Record<string, unknown>)
      : extEntry;
  const excludeList =
    rawConfig?.excludeComponents ?? rawConfig?.excludecomponents;
  const excludeComponents = Array.isArray(excludeList)
    ? excludeList.filter((c): c is string => typeof c === "string")
    : [];
  const aggregate = await aggregateContent(playbook);
  const contentCatalog = classifyContent(playbook, aggregate, {});

  const files: HarvestedFile[] = [];
  for (const family of ["page", "partial"] as const) {
    for (const file of contentCatalog.findBy({ family }) ?? []) {
      if (!file.src?.path?.endsWith(".adoc")) continue;
      if (excludeComponents.includes(file.src.component)) continue;
      const content = file.contents?.toString?.("utf8");
      if (content == null) continue;
      const origin = file.src.origin;
      // The content source's root is the repository worktree joined with the
      // source's start path. A source read from the git tree (bare repo) has
      // `worktree` false and provides no root; leave it unset rather than
      // inventing one.
      const worktree = origin?.worktree;
      const startPath = origin?.startPath;
      const sourceRoot =
        typeof worktree === "string" && worktree.length > 0
          ? join(worktree, typeof startPath === "string" ? startPath : "")
          : undefined;
      files.push({
        path: file.src.path,
        content,
        component: file.src.component,
        module: file.src.module,
        version: file.src.version,
        pubUrl: file.pub?.url,
        sourceRoot,
      });
    }
  }
  // Antora's `findBy` order is not guaranteed stable across runs, and the
  // caller's graph records edges in ingestion order. Sort by the fields that
  // scope a file so two harvests of the same tree ingest identically.
  files.sort(
    (a, b) =>
      (a.component ?? "").localeCompare(b.component ?? "") ||
      (a.version ?? "").localeCompare(b.version ?? "") ||
      (a.module ?? "").localeCompare(b.module ?? "") ||
      a.path.localeCompare(b.path),
  );
  return files;
}
