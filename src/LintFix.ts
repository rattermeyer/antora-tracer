/**
 * Mechanical fixes for lint findings.
 *
 * Only rewrites whose answer is unambiguous qualify: an ID written with the
 * wrong zero-padding, and a relation type written in a casing the configuration
 * does not declare. Everything else in the catalogue needs a human decision and
 * is never touched.
 *
 * Rewrites are computed per authored file and applied only inside an item
 * block, skipping verbatim fences and backtick spans, so an example in a
 * listing block stays as written. A snapshot or playbook lint reads a graph
 * with no local files to rewrite, so `--fix` is limited to `-i`.
 *
 * Deliberately not fixed: a reverse-authored relation. Flipping it means moving
 * the edge to the *other* item's body, which is not a text substitution of the
 * file holding the finding — a human should decide where the link belongs.
 */

import type { ConfigLoader } from "./config/TraceabilityConfig.js";
import { findVerbatimRanges } from "./ItemBlockBounds.js";
import type { Finding } from "./LintRules.js";

/** `<PREFIX>-<digits>` — the shape the allocator reads. */
const ALLOCATABLE_ID = /^(.*)-(\d+)$/;

/** An authored file, as the CLI collected it. */
export interface FixableFile {
  path: string;
  content: string;
}

export interface FixResult {
  files: FixableFile[];
  /** How many distinct textual rewrites were applied. */
  edits: number;
  /** Findings the fixer cannot act on, so the caller can say so. */
  unapplied: Finding[];
}

/**
 * Pick the padding width for a prefix: the most common existing width, and the
 * widest among ties. Deterministic, and biased to the form already in use.
 */
function targetWidth(widths: Map<number, string[]>): number {
  let best = -1;
  let bestCount = -1;
  for (const [width, ids] of widths) {
    const count = ids.length;
    if (count > bestCount || (count === bestCount && width > best)) {
      best = width;
      bestCount = count;
    }
  }
  return best;
}

/** Replace `from` with `to` only where `from` is a whole ID token. */
function replaceIdToken(text: string, from: string, to: string): string {
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(
    new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`, "g"),
    to,
  );
}

/** Text ranges that hold examples rather than authored data. */
function protectedRanges(
  content: string,
): Array<{ start: number; end: number }> {
  const ranges = [...findVerbatimRanges(content)];
  const backtick = /`[^`\n]*`/g;
  let match: RegExpExecArray | null;
  while ((match = backtick.exec(content)) !== null) {
    ranges.push({ start: match.index, end: match.index + match[0].length });
  }
  return ranges.sort((a, b) => a.start - b.start);
}

/** Apply a text transform to the parts of `content` outside protected ranges. */
function transformUnprotected(
  content: string,
  ranges: Array<{ start: number; end: number }>,
  transform: (text: string) => string,
): string {
  let out = "";
  let pos = 0;
  for (const range of ranges) {
    if (range.start < pos) continue;
    out += transform(content.slice(pos, range.start));
    out += content.slice(range.start, range.end);
    pos = range.end;
  }
  return out + transform(content.slice(pos));
}

/**
 * Rewrite the fixable findings across `files`, returning the new file contents.
 * Files with no applied rewrite keep their original object, so a caller can
 * write only what changed.
 */
export function applyLintFixes(
  files: FixableFile[],
  findings: Finding[],
  configLoader?: ConfigLoader,
): FixResult {
  const paddingMappings: Array<{ from: string; to: string }> = [];
  const casingMappings: Array<{ from: string; to: string }> = [];
  const unapplied: Finding[] = [];

  // Padding: one target width per prefix, then a mapping per off-width ID.
  const widthsByPrefix = new Map<string, Map<number, string[]>>();
  for (const finding of findings) {
    if (finding.rule !== "id-padding-drift") continue;
    const prefix = /ID prefix '([^']+)'/.exec(finding.message)?.[1];
    if (!prefix) continue;
    const widths = widthsByPrefix.get(prefix) ?? new Map<number, string[]>();
    widthsByPrefix.set(prefix, widths);
    for (const [, widthText, ids] of finding.message.matchAll(
      /(\d+)-digit \(([^)]*)\)/g,
    )) {
      widths.set(
        Number(widthText),
        ids.split(",").map((s) => s.trim()),
      );
    }
  }
  for (const [prefix, widths] of widthsByPrefix) {
    const width = targetWidth(widths);
    for (const [existingWidth, ids] of widths) {
      if (existingWidth === width) continue;
      for (const id of ids) {
        const numeric = ALLOCATABLE_ID.exec(id)?.[2];
        if (numeric === undefined) continue;
        paddingMappings.push({
          from: id,
          to: `${prefix}-${numeric.padStart(width, "0")}`,
        });
      }
    }
  }

  // Casing: normalize each variant to the spelling the configuration declares,
  // preferring an exact-case match so the fix lands on the authored form, then
  // the declared lowercase form, then plain lowercase.
  const declared = configLoader?.getDeclaredRelationTypes();
  for (const finding of findings) {
    if (finding.rule !== "relation-type-casing") continue;
    const variants = [...finding.message.matchAll(/'([^']+)'/g)].map(
      (m) => m[1],
    );
    const canonical =
      variants.find((v) => declared?.has(v)) ??
      variants.find((v) => declared?.has(v.toLowerCase()))?.toLowerCase() ??
      variants.map((v) => v.toLowerCase()).sort()[0];
    if (!canonical) {
      unapplied.push(finding);
      continue;
    }
    for (const variant of variants) {
      if (variant !== canonical) {
        casingMappings.push({ from: variant, to: canonical });
      }
    }
  }

  if (paddingMappings.length === 0 && casingMappings.length === 0) {
    return { files, edits: 0, unapplied: [...unapplied, ...findings] };
  }

  let edits = 0;
  const rewritten = files.map((file) => {
    const ranges = protectedRanges(file.content);
    const before = file.content;
    let content = before;

    for (const { from, to } of paddingMappings) {
      content = transformUnprotected(content, ranges, (text) =>
        replaceIdToken(text, from, to),
      );
    }
    for (const { from, to } of casingMappings) {
      content = transformUnprotected(content, ranges, (text) =>
        text.replace(new RegExp(`(?<![A-Za-z0-9_-])${from}:`, "g"), `${to}:`),
      );
    }

    if (content === before) return file;
    edits += 1;
    return { path: file.path, content };
  });

  // A finding whose target text never appeared is reported as unapplied rather
  // than silently claimed as fixed.
  if (edits === 0) unapplied.push(...findings);
  return { files: rewritten, edits, unapplied };
}
