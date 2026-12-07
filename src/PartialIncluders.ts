/**
 * Which pages include which partials — one scan, two consumers.
 *
 * The Antora extension registers a partial's including page so a link to an item
 * defined in a partial points at the rendered page (`matrix-item-linking`,
 * `traceability-links-macro`). The lint rule `multiple-partial-includers` needs
 * the same answer. Both use this module so the two cannot drift — in particular
 * the fence/inline-code exclusion, without which a page that merely *documents*
 * `include::partial$…[]` would register as an includer.
 */

import { findItemBlocks, findVerbatimRanges } from "./ItemBlockBounds.js";
import { partialTargetKey } from "./LinkResolver.js";

/** A file the scan reads: path and text, plus optional Antora scope. */
export interface PartialScanFile {
  path: string;
  content: string;
  component?: string;
  module?: string;
  version?: string;
}

/** A partial that declares items, with the IDs it defines. */
export interface ItemDefiningPartial {
  /** The file's own path, as given. */
  path: string;
  /** Item IDs the partial declares, in file order. */
  ids: string[];
}

/**
 * The `partial$` targets a file really includes, in file order. A directive
 * inside a verbatim fence or an inline code span is documentation, not an
 * include, so its range is excluded first.
 */
export function findPartialIncludes(content: string): string[] {
  const skip = [...findVerbatimRanges(content)];
  const btRe = /`[^`]*`/g;
  for (let m = btRe.exec(content); m; m = btRe.exec(content)) {
    skip.push({ start: m.index, end: m.index + m[0].length });
  }

  const targets: string[] = [];
  for (const match of content.matchAll(
    /^[ \t]*include::partial\$(.+?)\[(.*?)\]/gm,
  )) {
    const at = match.index;
    if (skip.some((r) => at >= r.start && at < r.end)) continue;
    targets.push(match[1]);
  }
  return targets;
}

/** A partial is a file in a `partials/` directory. */
export function isPartialPath(path: string): boolean {
  return path.includes("/partials/") || path.startsWith("partials/");
}

/**
 * A version-aware key for a partial, `component:module:path\0version`. The
 * version is included because the same partial included by pages in two
 * component versions is two includer sets, not one — matching how the extension
 * scopes its own partial→page map.
 */
function partialKey(
  file: Pick<PartialScanFile, "component" | "module" | "version">,
  target: string,
): string {
  return `${partialTargetKey(file.component, file.module, target)}\u0000${file.version ?? ""}`;
}

/**
 * The including files of each partial, keyed as {@link partialKey}. A page is
 * listed once per partial however many times it includes it.
 */
export function findIncluders(
  files: readonly PartialScanFile[],
): Map<string, PartialScanFile[]> {
  const map = new Map<string, PartialScanFile[]>();
  for (const file of files) {
    for (const target of findPartialIncludes(file.content)) {
      const key = partialKey(file, target);
      const list = map.get(key) ?? [];
      if (!list.includes(file)) list.push(file);
      map.set(key, list);
    }
  }
  return map;
}

/**
 * The partials that declare at least one `[#ID, item, …]` block, keyed as
 * {@link partialKey}. Item blocks inside verbatim fences are already skipped by
 * `findItemBlocks`.
 */
export function findItemDefiningPartials(
  files: readonly PartialScanFile[],
): Map<string, ItemDefiningPartial> {
  const map = new Map<string, ItemDefiningPartial>();
  for (const file of files) {
    if (!isPartialPath(file.path)) continue;
    const ids = findItemBlocks(file.content).map((b) => b.itemId);
    if (ids.length === 0) continue;
    map.set(partialKey(file, file.path), { path: file.path, ids });
  }
  return map;
}
