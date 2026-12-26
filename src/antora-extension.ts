/**
 * Antora Extension for Requirements Traceability
 *
 * This module provides the Antora extension that integrates requirements traceability
 * into the Antora documentation pipeline using the unified item architecture.
 *
 * Usage:
 * In your Antora playbook, add this extension to the extensions array:
 * {
 *   extensions: [
 *     require('antora-requirements-traceability/lib/antora-extension')
 *   ]
 * }
 */

import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { deflateSync } from "node:zlib";
import asciidoctor from "@asciidoctor/core";
import {
  ConfigLoader,
  type LinkDisplayPolicy,
  toConfigDot,
} from "./config/TraceabilityConfig.js";
import { SNAPSHOT_FORMAT, snapshotPayload } from "./GraphSnapshot.js";
import { findItemBlocks as sharedFindItemBlocks } from "./ItemBlockBounds.js";
import {
  createIncludeResolver,
  type ResolvableFile,
} from "./ItemBodyIncludes.js";
import { RequirementsTraceabilityExtension } from "./index.js";
import {
  linkDisplayPolicyKey,
  shouldHideRelationship,
} from "./LinkDisplayPolicy.js";
import {
  LinkResolver,
  type PartialPageTarget,
  type PartialPageTargets,
  partialTargetKey,
} from "./LinkResolver.js";
import { MatrixGenerator } from "./MatrixGenerator.js";
import { findPartialIncludes } from "./PartialIncluders.js";
import { findTraceabilityExtensionEntry } from "./SiteGraph.js";
import { TraceabilityGraph } from "./TraceabilityGraph.js";
import {
  type Item,
  RENDERING_MACRO_LOOKAHEAD,
  RENDERING_MACRO_NAMESPACES,
  RENDERING_MACRO_NS,
  statusClass,
} from "./types.js";

/**
 * Resolve the build version string from git. Returns undefined when the
 * directory is not inside a git repository or the git command fails, so
 * the build proceeds without the value.
 */
function gitDescribe(dir: string): string | undefined {
  try {
    return execSync("git describe --tags --always --dirty", {
      cwd: dir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return undefined;
  }
}

/**
 * Antora Extension Configuration
 */
export interface AntoraTraceabilityConfig {
  enabled?: boolean;
  outputDir?: string;
  generateMatrices?: boolean;
  matrixFormats?: ("csv" | "html" | "json")[];
  includeInNavigation?: boolean;
  preset?: string;
  configPath?: string;
  krokiImageFormat?: "svg" | "png";
  krokiServerUrl?: string;
  allowDuplicateIds?: boolean;
  renderSuperseded?: boolean;
  generateOverview?: boolean;
  overviewTarget?: string;
  /** Antora component names to exclude from the traceability graph. */
  excludeComponents?: string[];
}

const DEFAULT_CONFIG: Required<AntoraTraceabilityConfig> = {
  enabled: true,
  outputDir: "traceability",
  generateMatrices: true,
  matrixFormats: ["html", "csv"],
  includeInNavigation: true,
  preset: "requirements-engineering",
  configPath: "",
  krokiImageFormat: "svg",
  krokiServerUrl: "",
  allowDuplicateIds: false,
  renderSuperseded: true,
  generateOverview: true,
  overviewTarget: "traceability/overview.html",
  excludeComponents: [],
};

export interface AntoraExtensionContext {
  getLogger: (name?: string) => {
    info: (message: string) => void;
    warn: (message: string) => void;
    error: (message: string) => void;
    debug: (message: string) => void;
  };
  on: (event: string, handler: (...args: any[]) => void) => void;
  once?: (event: string, handler: (...args: any[]) => void) => void;
  config?: any;
  module?: any;
  playbook?: any;
}

/** A related item as surfaced in outgoing/incoming/links macro output. */
type RelItem = {
  id: string;
  title: string;
  sourceFile?: string;
  component?: string;
  module?: string;
  version?: string;
};
/** Which relationship macros expand a given direction. */
type RelationMacro = "outgoing" | "incoming" | "links";
type RelationDirection = "outgoing" | "incoming";

/** Nesting bound for `tracer:embed[]`, mirroring ItemBodyIncludes' include bound. */
const EMBED_MAX_DEPTH = 8;

/** Quote an AsciiDoc attribute value when it is not a bare word. */
function quoteAttr(value: string): string {
  return /^[A-Za-z0-9_.-]+$/.test(value)
    ? value
    : `"${value.replace(/"/g, '\\"')}"`;
}

type NavigationEntry = {
  content?: string;
  url?: string;
  urlType?: string;
  items?: NavigationEntry[];
  root?: boolean;
  order?: number;
};

type NavigationBuiltEvent = {
  contentCatalog: {
    findBy: (criteria: { family: "attachment" }) => Array<{
      src: {
        component: string;
        version: string;
        relative: string;
        module?: string;
      };
      pub?: { url: string };
    }>;
  };
  navigationCatalog: {
    getNavigation: (
      component: string,
      version: string,
    ) => NavigationEntry[] | undefined;
    addNavigation: (
      component: string,
      version: string,
      entries: NavigationEntry[],
    ) => NavigationEntry[];
  };
};

type ClassifiedFile = {
  __isPartial?: boolean;
  contents?: Buffer;
  path?: string;
  pub?: { url?: string };
  src?: {
    component?: string;
    contents?: Buffer;
    fileUri?: string;
    module?: string;
    path?: string;
    version?: string;
  };
};

export class AntoraTraceabilityExtension {
  private traceability: RequirementsTraceabilityExtension | null = null;
  private fullGraph: TraceabilityGraph | null = null;
  private config: Required<AntoraTraceabilityConfig>;
  private readonly logger: ReturnType<AntoraExtensionContext["getLogger"]>;
  private readonly playbook: any;
  private contentCatalog: any = null;
  private partialPageMap: PartialPageTargets = new Map();
  /** Parser duplicate-ID messages for the version being processed. */
  private duplicateIdMessages: string[] = [];
  /** Whether the author set `krokiServerUrl`/`krokiImageFormat` explicitly. */
  private readonly authoredKroki: { server: boolean; format: boolean };

  constructor(
    private readonly context: AntoraExtensionContext,
    antoraConfig?: {
      config?: Partial<AntoraTraceabilityConfig>;
      playbook?: any;
    },
  ) {
    this.logger = context.getLogger("requirements-traceability");
    this.playbook = antoraConfig?.playbook;
    // Antora normalizes YAML extension config keys to lowercase, so merge
    // all sources first, then re-apply camelCase keys so DEFAULT_CONFIG
    // fields like configPath/outputDir are correctly overridden.
    //
    // Precedence for a field Antora lowercased: the authored lowercase key
    // wins, because that is where the user's value arrives. The camelCase
    // entry at this point is only the spread of DEFAULT_CONFIG, so testing it
    // first would make the default win and silently discard the authored
    // value — which is what happened to `excludeComponents`.
    const rawConfig = {
      ...DEFAULT_CONFIG,
      ...this.loadConfig(),
      ...antoraConfig?.config,
    };
    const rc = rawConfig as Record<string, any>;
    // What the author actually wrote, before DEFAULT_CONFIG is spread in.
    const authored: Record<string, unknown> = {
      ...this.loadConfig(),
      ...antoraConfig?.config,
    };
    const pick = <T>(camel: string, lower: string, fallback: T): T =>
      (authored[lower] ??
        authored[camel] ??
        rc[lower] ??
        rc[camel] ??
        fallback) as T;
    // Whether the author set the field explicitly, as opposed to it falling
    // back to a default. `krokiImageFormat` defaults to `svg`, so without this
    // the default would shadow the playbook's `kroki-default-format` in
    // `krokiUrl`. An authored value always wins over the playbook attribute.
    this.authoredKroki = {
      server:
        authored.krokiServerUrl !== undefined ||
        authored.krokiserverurl !== undefined,
      format:
        authored.krokiImageFormat !== undefined ||
        authored.krokiimageformat !== undefined,
    };
    this.config = {
      ...rawConfig,
      configPath: pick("configPath", "configpath", ""),
      outputDir: pick("outputDir", "outputdir", "traceability"),
      generateMatrices: pick("generateMatrices", "generatematrices", true),
      matrixFormats: pick("matrixFormats", "matrixformats", ["html", "csv"]),
      includeInNavigation: pick(
        "includeInNavigation",
        "includeinnavigation",
        true,
      ),
      preset: pick("preset", "preset", "requirements-engineering"),
      krokiImageFormat: pick("krokiImageFormat", "krokiimageformat", "svg"),
      krokiServerUrl: pick("krokiServerUrl", "krokiserverurl", ""),
      allowDuplicateIds: pick("allowDuplicateIds", "allowduplicateids", false),
      renderSuperseded: pick("renderSuperseded", "rendersuperseded", true),
      generateOverview: pick("generateOverview", "generateoverview", true),
      overviewTarget: pick(
        "overviewTarget",
        "overviewtarget",
        "traceability/overview.html",
      ),
      excludeComponents: pick("excludeComponents", "excludecomponents", []),
    };

    // Fallback: if no configPath is set, try the example site config
    if (!this.config.configPath) {
      const exampleConfig = join(process.cwd(), "examples", "traceability.yml");
      if (existsSync(exampleConfig)) {
        this.config.configPath = exampleConfig;
      }
    }

    if (!this.config.enabled) {
      this.logger.info("Requirements traceability extension is disabled");
      return;
    }

    this.injectGitVersion();

    this.logger.info("Requirements traceability extension initialized");

    // Load the extension synchronously so event handlers can rely on
    // this.traceability being ready before any Antora event fires.
    // Config and preset loading are synchronous file reads — no need for async.
    this.traceability = this.createTraceabilityExtension();
    this.fullGraph = new TraceabilityGraph(this.traceability.configLoader);
    this.logger.debug("Requirements traceability extension fully initialized");

    // Register event handlers after initialization to avoid a race where
    // an early event fires before traceability is ready.
    this.registerContentClassifier();
    this.registerPageProcessor();
    this.registerNavigationEnhancer();
  }

  /**
   * Expose the git version string to both render channels: the HTML
   * Handlebars model (site.keys) and the AsciiDoc/PDF/DOCX backends
   * (asciidoc.attributes). Runs in the constructor — before Antora freezes
   * the playbook — and injects nothing when git is unavailable.
   */
  private injectGitVersion(): void {
    const playbook = this.playbook;
    if (!playbook) return;
    const describe = gitDescribe(playbook.dir ?? process.cwd());
    if (!describe) return;
    (playbook.site ??= {}).keys ??= {};
    playbook.site.keys.git_describe = describe;
    (playbook.asciidoc ??= {}).attributes ??= {};
    playbook.asciidoc.attributes.git_describe = describe;
  }

  private createTraceabilityExtension(): RequirementsTraceabilityExtension {
    if (this.config.configPath) {
      const configLoader = new ConfigLoader();
      try {
        // Resolve config path relative to playbook dir, falling back to CWD
        const playbookDir = this.context.playbook?.dir || process.cwd();
        const resolvedPath = isAbsolute(this.config.configPath)
          ? this.config.configPath
          : join(playbookDir, this.config.configPath);
        configLoader.load(resolvedPath);
        this.logger.info(`Loaded configuration from: ${resolvedPath}`);
        return new RequirementsTraceabilityExtension(configLoader, this.logger);
      } catch (error: any) {
        this.logger.warn(
          `Could not load configuration: ${error.message}. Using default.`,
        );
      }
    }

    if (this.config.preset) {
      try {
        return RequirementsTraceabilityExtension.createWithPreset(
          this.config.preset as any,
        );
      } catch (error: any) {
        this.logger.warn(
          `Could not load preset: ${error.message}. Using default.`,
        );
      }
    }

    return new RequirementsTraceabilityExtension(undefined, this.logger);
  }

  private loadConfig(): Record<string, unknown> {
    try {
      const playbook = this.playbook ?? this.context.playbook;
      const extEntry = findTraceabilityExtensionEntry(playbook);
      if (!extEntry) return {};
      const config = extEntry.config;
      return typeof config === "object" && config !== null
        ? (config as Record<string, unknown>)
        : extEntry;
    } catch {
      return {};
    }
  }

  /**
   * Normalize source file path to be relative to pages/ directory.
   * Strips path prefix up to /pages/ and removes .adoc extension.
   */
  private normalizeSourceFile(sourceFile: string): string {
    // If it's already a URL (e.g., view URL for partials), return unchanged
    if (/^https?:\/\//.test(sourceFile)) {
      return sourceFile;
    }
    let result = sourceFile.replace(/\\/g, "/");
    result = result.replace(/\.adoc$/, "");
    result = result.replace(/^.*[\\/]pages[\\/]/, "");
    return result;
  }

  /**
   * Parse AsciiDoc document attributes from content header.
   */
  private parseDocAttributes(content: string): Record<string, string> {
    const attrs: Record<string, string> = {};
    const lines = content.split("\n");
    for (const line of lines) {
      const m = line.match(/^:(\w[\w-]*):\s*(.*)/);
      if (m) {
        attrs[m[1]] = m[2].trim();
      }
      if (line.trim() === "" && Object.keys(attrs).length > 0) break;
    }
    return attrs;
  }

  /**
   * Resolve the document attributes for a file: the resolved component/playbook
   * AsciiDoc attributes (from the component descriptor's antora.yml and the
   * playbook) as the base, overlaid by per-file header attributes (which win).
   * Base values are stringified since YAML attributes may be booleans/numbers.
   */
  private resolveDocAttributes(
    file: ClassifiedFile,
    content: string,
  ): Record<string, string> {
    const component = file.src?.component;
    const version = file.src?.version;
    const base: Record<string, unknown> = {};
    if (
      component &&
      typeof this.contentCatalog?.getComponentVersion === "function"
    ) {
      const componentVersion = this.contentCatalog.getComponentVersion(
        component,
        version,
      );
      Object.assign(base, componentVersion?.asciidoc?.attributes ?? {});
    }
    const merged: Record<string, string> = {};
    for (const [key, value] of Object.entries(base)) {
      merged[key] = value == null ? "" : String(value);
    }
    return Object.assign(merged, this.parseDocAttributes(content));
  }

  private resolveLinkDisplayPolicy(
    attrs: Record<string, string>,
    sourceFile: string,
  ): LinkDisplayPolicy | undefined {
    const policyName = (attrs["traceability-link-policy"] || "").trim();
    if (!policyName || policyName.toLowerCase() === "none") return undefined;

    const policy =
      this.traceability?.configLoader?.getConfig().linkDisplayPolicies?.[
        policyName
      ];
    if (!policy) {
      throw new Error(
        `Unknown traceability-link-policy '${policyName}' in '${sourceFile}'`,
      );
    }
    return policy;
  }

  private isLinksEnabled(attrs: Record<string, string>): boolean {
    const val = (attrs["traceability-links"] || "").toLowerCase();
    return val === "true" || val === "yes" || val === "1";
  }

  private getLinksStyle(
    attrs: Record<string, string>,
  ): "list" | "table" | "inline" {
    const val = (attrs["traceability-style"] || "").toLowerCase();
    if (val === "table") return "table";
    if (val === "inline") return "inline";
    return "list";
  }

  private getLinksOrder(
    attrs: Record<string, string>,
  ): "target-id" | "target-title" | "relation-type" {
    const val = (attrs["traceability-order"] || "").toLowerCase();
    if (val === "target-title") return "target-title";
    if (val === "relation-type") return "relation-type";
    return "target-id";
  }

  private getCollapsible(attrs: Record<string, string>): boolean {
    const val = (attrs["traceability-collapsible"] || "").toLowerCase();
    return val === "true" || val === "yes" || val === "1";
  }

  private getEmptyStyle(
    attrs: Record<string, string>,
  ): "none" | "italic" | "admonition" {
    const val = (attrs["traceability-empty"] || "").toLowerCase();
    if (val === "italic") return "italic";
    if (val === "admonition") return "admonition";
    return "none";
  }

  /**
   * Find item block boundaries.
   *
   * Delegates to the shared `ItemBlockBounds` scan so the extension, the
   * parser, and the CLI share one grammar and one verbatim check. The previous
   * local scan matched `[#ID, item` anywhere in a line, which produced false
   * blocks for headers quoted inside prose; the parser's line-anchored grammar
   * is the authority, and folding in removes those false matches.
   */
  private findItemBlocks(content: string): Array<{
    itemId: string;
    headerStart: number;
    headerEnd: number;
    bodyStart: number;
    bodyEnd: number;
    delimiter: string;
  }> {
    return sharedFindItemBlocks(content).map((b) => ({
      itemId: b.itemId,
      headerStart: b.headerStart,
      headerEnd: b.headerEnd,
      bodyStart: b.bodyStart,
      bodyEnd: b.bodyEnd,
      delimiter: b.delimiter,
    }));
  }

  /**
   * Expand traceability:outgoing[], traceability:incoming[], or
   * traceability:links[] macros within item block bodies. The three macro
   * kinds share the same scan/expand/replace pipeline and differ only in
   * which relationship directions they render.
   */
  private expandRelationMacros(file: ClassifiedFile, isPartial = false): void {
    if (!this.traceability) return;
    const contentsBuffer = file.contents || file.src?.contents;
    if (!contentsBuffer) return;

    let content: string;
    try {
      content = contentsBuffer.toString("utf8");
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Error expanding relationship links in ${file.src?.path}: ${message}`,
      );
      return;
    }

    const docAttrs = this.resolveDocAttributes(file, content);
    const linkDisplayPolicy = this.resolveLinkDisplayPolicy(
      docAttrs,
      file.src?.path || file.path || "unknown",
    );

    const originalContent = content;
    let policyMarkerAdded = false;
    if (!isPartial && Object.hasOwn(docAttrs, "traceability-link-policy")) {
      const policyName = (docAttrs["traceability-link-policy"] || "").trim();
      const policyKey =
        policyName && policyName.toLowerCase() !== "none"
          ? linkDisplayPolicyKey(policyName)
          : "none";
      content = `:tracer-link-display-policy-key: ${policyKey}\n${content}`;
      policyMarkerAdded = true;
    }

    try {
      const linksEnabled = this.isLinksEnabled(docAttrs);
      const hasMacro = RENDERING_MACRO_NAMESPACES.some((ns) =>
        new RegExp(`${ns}:(?:links|outgoing|incoming)\\[\\]`).test(content),
      );
      if (!hasMacro && !linksEnabled && !policyMarkerAdded) return;

      const style = this.getLinksStyle(docAttrs);
      const order = this.getLinksOrder(docAttrs);
      const collapsible = this.getCollapsible(docAttrs);
      const emptyStyle = this.getEmptyStyle(docAttrs);
      const sourceFile = file.src?.path || file.path || "unknown";
      const currentFile = this.normalizeSourceFile(sourceFile);
      const currentComponent = file.src?.component || undefined;
      const currentModule = file.src?.module || undefined;
      const replacements: Array<{ start: number; end: number; text: string }> =
        [];
      const blocks = this.findItemBlocks(content);
      const explicitMacroRegex = new RegExp(
        `(${RENDERING_MACRO_NS}):(links|outgoing|incoming)\\[\\]`,
        "g",
      );

      for (const { itemId, bodyStart, bodyEnd, delimiter } of blocks) {
        const bodyContent = content.slice(bodyStart, bodyEnd);
        const bodyRanges = this.getInlineCodeRanges(bodyContent);
        // Collapsible fences must be strictly longer than the item
        // delimiter to nest — generateListStyle derives the fence length.
        let hasExplicitMacro = false;
        let macroMatch: RegExpExecArray | null;

        explicitMacroRegex.lastIndex = 0;
        while ((macroMatch = explicitMacroRegex.exec(bodyContent)) !== null) {
          if (this.isInsideRange(macroMatch.index, bodyRanges)) continue;
          hasExplicitMacro = true;
          const macroName = macroMatch[2] as RelationMacro;
          const macroStart = bodyStart + macroMatch.index;
          const macroEnd = macroStart + macroMatch[0].length;
          replacements.push({
            start: macroStart,
            end: macroEnd,
            text: linksEnabled
              ? this.buildRelationMacroOutput(
                  itemId,
                  macroName,
                  style,
                  order,
                  currentFile,
                  collapsible,
                  currentComponent,
                  currentModule,
                  emptyStyle,
                  delimiter,
                  linkDisplayPolicy,
                  isPartial,
                )
              : "",
          });
        }

        if (linksEnabled && !hasExplicitMacro) {
          const autoOutput = this.buildRelationMacroOutput(
            itemId,
            "links",
            style,
            order,
            currentFile,
            collapsible,
            currentComponent,
            currentModule,
            emptyStyle,
            delimiter,
            linkDisplayPolicy,
            isPartial,
          );
          // Injected output must be separated from the last body line by a
          // blank line, whatever the last block is: after a list item, even a
          // block-attribute line ([%collapsible]) merges into the list item
          // text without one.
          replacements.push({
            start: bodyEnd,
            end: bodyEnd,
            text: `\n${autoOutput}`,
          });
        }
      }

      let modifiedContent = content;
      for (let i = replacements.length - 1; i >= 0; i--) {
        const r = replacements[i];
        modifiedContent =
          modifiedContent.slice(0, r.start) +
          r.text +
          modifiedContent.slice(r.end);
      }
      if (modifiedContent !== originalContent) {
        const buf = Buffer.from(modifiedContent, "utf8");
        if (file.contents) file.contents = buf;
        if (file.src?.contents) file.src.contents = buf;
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Error expanding relationship links in ${file.src?.path}: ${message}`,
      );
    }
  }

  /**
   * Build the AsciiDoc output for a single relation macro occurrence.
   *
   * For `outgoing` only outgoing groups render; for `incoming` only incoming
   * groups render; for `links` outgoing groups are followed by incoming groups.
   */
  private buildRelationMacroOutput(
    itemId: string,
    macroName: RelationMacro,
    style: "list" | "table" | "inline",
    order: "target-id" | "target-title" | "relation-type",
    currentFile: string,
    collapsible: boolean,
    currentComponent?: string,
    currentModule?: string,
    emptyStyle: "none" | "italic" | "admonition" = "none",
    itemDelimiter?: string,
    linkDisplayPolicy?: LinkDisplayPolicy,
    isPartial = false,
  ): string {
    if (isPartial) {
      const policies =
        this.traceability?.configLoader?.getConfig().linkDisplayPolicies ?? {};
      let variants = "";
      for (const [name, policy] of Object.entries(policies)) {
        const policyOutput = this.buildRelationMacroOutput(
          itemId,
          macroName,
          style,
          order,
          currentFile,
          collapsible,
          currentComponent,
          currentModule,
          emptyStyle,
          itemDelimiter,
          policy,
        );
        const policyKey = linkDisplayPolicyKey(name);
        variants +=
          `ifdef::tracer-link-display-policy-key[]\n` +
          `ifeval::["{tracer-link-display-policy-key}" == "${policyKey}"]\n` +
          `${policyOutput}\nendif::[]\nendif::[]\n`;
      }

      const unfilteredOutput = this.buildRelationMacroOutput(
        itemId,
        macroName,
        style,
        order,
        currentFile,
        collapsible,
        currentComponent,
        currentModule,
        emptyStyle,
        itemDelimiter,
      );
      const fallbackOutput = linkDisplayPolicy
        ? this.buildRelationMacroOutput(
            itemId,
            macroName,
            style,
            order,
            currentFile,
            collapsible,
            currentComponent,
            currentModule,
            emptyStyle,
            itemDelimiter,
            linkDisplayPolicy,
          )
        : unfilteredOutput;
      variants += `ifndef::tracer-link-display-policy-key[]\n${fallbackOutput}\nendif::[]\n`;
      variants +=
        `ifdef::tracer-link-display-policy-key[]\n` +
        `ifeval::["{tracer-link-display-policy-key}" == "none"]\n` +
        `${unfilteredOutput}\nendif::[]\nendif::[]\n`;
      return variants;
    }
    const directions: RelationDirection[] =
      macroName === "links" ? ["outgoing", "incoming"] : [macroName];
    const combineGroups =
      collapsible && style === "list" && macroName === "links";
    const combinedGroups: Array<[string, RelItem[]]> = [];
    const parts: string[] = [];
    let combinedOutputIndex = -1;

    for (const direction of directions) {
      const groups = this.buildRelationGroups(
        itemId,
        direction,
        order,
        linkDisplayPolicy,
      );
      if (groups.length > 0) {
        if (combineGroups) {
          if (combinedOutputIndex === -1) {
            combinedOutputIndex = parts.length;
            parts.push("");
          }
          combinedGroups.push(...groups);
        } else {
          parts.push(
            this.generateLinksAsciiDoc(
              groups,
              style,
              currentFile,
              collapsible,
              currentComponent,
              currentModule,
              itemDelimiter,
            ),
          );
        }
      } else if (emptyStyle !== "none") {
        const msg = `No ${direction} relationships.`;
        parts.push(
          emptyStyle === "admonition"
            ? `\n[NOTE]\n====\n${msg}\n====\n`
            : `\n_${msg}_\n`,
        );
      }
    }

    if (combinedOutputIndex !== -1) {
      parts[combinedOutputIndex] = this.generateLinksAsciiDoc(
        combinedGroups,
        style,
        currentFile,
        true,
        currentComponent,
        currentModule,
        itemDelimiter,
      );
    }
    return parts.join("");
  }

  /**
   * Collect and sort the relationships for a single direction as
   * (relationType, RelItems) group entries.
   */
  private buildRelationGroups(
    itemId: string,
    direction: RelationDirection,
    order: "target-id" | "target-title" | "relation-type",
    linkDisplayPolicy?: LinkDisplayPolicy,
  ): Array<[string, RelItem[]]> {
    const graph = this.traceability!.graph;
    const currentItem = graph.getItem(itemId);
    const isOutgoing = direction === "outgoing";
    const rels = isOutgoing
      ? graph.getRelationships(itemId)
      : graph.getReverseRelationships(itemId);

    const grouped = new Map<string, RelItem[]>();
    for (const rel of rels) {
      const targetId = isOutgoing ? rel.targetId : rel.fromId;
      const related = graph.getItem(targetId);
      if (!related) continue;

      // Incoming display uses the reverse type of the relation.
      const groupKey = isOutgoing
        ? rel.type
        : (this.traceability!.configLoader?.getInverseType(rel.type) ??
          rel.type);

      if (
        linkDisplayPolicy &&
        currentItem &&
        shouldHideRelationship(
          linkDisplayPolicy,
          groupKey,
          currentItem,
          related,
        )
      ) {
        continue;
      }
      if (!grouped.has(groupKey)) grouped.set(groupKey, []);
      const successors = graph.isSuperseded(related.id)
        ? graph
            .getSuccessors(related.id)
            .map((s) => s.id)
            .join(", ")
        : "";
      const title =
        (related.title || related.id) +
        (successors ? ` (superseded by ${successors})` : "");
      grouped.get(groupKey)?.push({
        id: related.id,
        title,
        sourceFile: related.sourceFile,
        component: related.component,
        module: related.module,
        version: related.version,
      });
    }

    if (grouped.size === 0) return [];

    const groupEntries = Array.from(grouped.entries());
    if (order === "relation-type") {
      groupEntries.sort((a, b) => a[0].localeCompare(b[0]));
    } else {
      // Group order must not be registration order: that follows the order
      // content files were processed, so two builds of one tree differ. Sort
      // by the configuration's declared relation order, undeclared types last.
      const declared =
        this.traceability!.configLoader?.getDeclaredRelationOrder();
      const undeclared = Number.MAX_SAFE_INTEGER;
      groupEntries.sort(
        (a, b) =>
          (declared?.get(a[0].toLowerCase()) ?? undeclared) -
            (declared?.get(b[0].toLowerCase()) ?? undeclared) ||
          a[0].localeCompare(b[0]),
      );
    }
    for (const [, items] of groupEntries) {
      if (order === "target-id") items.sort((a, b) => a.id.localeCompare(b.id));
      else if (order === "target-title")
        items.sort(
          (a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
        );
    }
    return groupEntries;
  }

  private generateLinksAsciiDoc(
    grouped: Array<
      [
        string,
        Array<{
          id: string;
          title: string;
          sourceFile?: string;
          component?: string;
          module?: string;
        }>,
      ]
    >,
    style: "list" | "table" | "inline",
    currentFile: string,
    collapsible: boolean,
    currentComponent?: string,
    currentModule?: string,
    itemDelimiter?: string,
  ): string {
    if (grouped.length === 0) return "";
    if (style === "table")
      return this.generateTableStyle(
        grouped,
        currentFile,
        currentComponent,
        currentModule,
      );
    if (style === "inline")
      return this.generateInlineStyle(
        grouped,
        currentFile,
        currentComponent,
        currentModule,
      );
    return this.generateListStyle(
      grouped,
      currentFile,
      collapsible,
      currentComponent,
      currentModule,
      itemDelimiter,
    );
  }

  private buildXref(
    item: {
      id: string;
      title: string;
      sourceFile?: string;
      component?: string;
      module?: string;
      version?: string;
    },
    currentFile: string,
    displayText: string,
    currentComponent?: string,
    currentModule?: string,
  ): string {
    if (item.sourceFile && item.sourceFile !== currentFile) {
      // Partials are rendered into their including page; link to that page
      // instead of the source file, which is not published by Antora.
      if (
        item.sourceFile.includes("/partials/") ||
        item.sourceFile.startsWith("partials/")
      ) {
        const partialPath = item.sourceFile
          .replace(/^(?:.*\/)?modules\/[^/]+\//, "")
          .replace(/\.adoc$/, "");
        const partialTarget = this.partialPageMap
          .get(partialTargetKey(item.component, item.module, partialPath))
          ?.find(
            (target) =>
              !item.version ||
              !target.version ||
              target.version === item.version,
          );
        if (partialTarget) {
          let path = partialTarget.sourceFile;
          if (
            item.component &&
            currentComponent &&
            item.component !== currentComponent
          ) {
            path = `${item.component}:${item.module || ""}:${path}`;
          } else if (
            item.module &&
            currentModule &&
            item.module !== currentModule
          ) {
            path = `${item.module}:${path}`;
          }
          return `xref:${path}#${item.id}[${displayText}]`;
        }
        return `xref:#${item.id}[${displayText}]`;
      }
      // Partial items with view URLs are handled by the source-path lookup
      // above; retain external links when no page include was discovered.
      if (item.sourceFile.includes("://")) {
        return `link:${item.sourceFile}#${item.id}[${displayText}]`;
      }
      // Build the xref path with appropriate Antora prefix:
      // cross-component → component:module:page, cross-module → module:page, same → page
      let path = item.sourceFile;
      if (
        item.component &&
        currentComponent &&
        item.component !== currentComponent
      ) {
        path = `${item.component}:${item.module || ""}:${item.sourceFile}`;
      } else if (
        item.module &&
        currentModule &&
        item.module !== currentModule
      ) {
        path = `${item.module}:${item.sourceFile}`;
      }
      return `xref:${path}#${item.id}[${displayText}]`;
    }
    return `xref:#${item.id}[${displayText}]`;
  }

  private generateListStyle(
    grouped: Array<
      [
        string,
        Array<{
          id: string;
          title: string;
          sourceFile?: string;
          component?: string;
          module?: string;
        }>,
      ]
    >,
    currentFile: string,
    collapsible: boolean,
    currentComponent?: string,
    currentModule?: string,
    itemDelimiter?: string,
  ): string {
    // Example-block fences nest by length: the collapsible fence must be
    // strictly longer than the enclosing item delimiter, or the inner fence
    // closes the item block (==== items therefore need ======).
    const fenceLen = Math.max(itemDelimiter?.length ?? 2, 2) + 2;
    const fence = "=".repeat(fenceLen);
    const lines: string[] = collapsible
      ? ["\n[%collapsible]", ".Links", fence]
      : [];
    for (const [relType, items] of grouped) {
      lines.push("", `.${this.displayLabel(relType)}`);
      for (const item of items) {
        const safeTitle = item.title
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");
        lines.push(
          `* ${this.buildXref(item, currentFile, safeTitle, currentComponent, currentModule)}`,
        );
      }
    }
    if (collapsible) lines.push(fence);
    return `${lines.join("\n")}\n`;
  }

  private generateTableStyle(
    grouped: Array<
      [
        string,
        Array<{
          id: string;
          title: string;
          sourceFile?: string;
          component?: string;
          module?: string;
        }>,
      ]
    >,
    currentFile: string,
    currentComponent?: string,
    currentModule?: string,
  ): string {
    const lines: string[] = ['\n[cols="15,15,70"]', "|==="];
    lines.push("| Relation | ID | Title");
    for (const [relType, items] of grouped) {
      for (const item of items) {
        const xref = this.buildXref(
          item,
          currentFile,
          item.id,
          currentComponent,
          currentModule,
        );
        lines.push(
          "| " +
            relType +
            "| " +
            xref +
            " | " +
            item.title.replace(/\|/g, "\\\\|").replace(/&/g, "&amp;"),
        );
      }
    }
    lines.push("|===");
    return `${lines.join("\n")}\n`;
  }

  private generateInlineStyle(
    grouped: Array<
      [
        string,
        Array<{
          id: string;
          title: string;
          sourceFile?: string;
          component?: string;
          module?: string;
        }>,
      ]
    >,
    currentFile: string,
    currentComponent?: string,
    currentModule?: string,
  ): string {
    const lines: string[] = [];
    for (const [relType, items] of grouped) {
      lines.push(
        "\n" +
          this.displayLabel(relType) +
          ": " +
          items
            .map((i) =>
              this.buildXref(
                i,
                currentFile,
                i.id,
                currentComponent,
                currentModule,
              ),
            )
            .join(", "),
      );
    }
    return `${lines.join("\n")}\n`;
  }

  /**
   * Humanize a relation type: underscores to spaces, sentence case.
   */
  private humanize(type: string): string {
    const s = type.replace(/_/g, " ");
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /**
   * Display name for a relation type: `labels` override, else humanized type.
   */
  private displayLabel(type: string): string {
    const labels = this.traceability?.configLoader?.getConfig()?.labels;
    return labels?.[type] ?? this.humanize(type);
  }

  private isGraphEnabled(attrs: Record<string, string>): boolean {
    const val = (attrs["traceability-graph"] || "").toLowerCase();
    return val === "true" || val === "yes" || val === "1";
  }

  /**
   * Encode source text as a Kroki URL for the given diagram type.
   * Uses deflate + base64url encoding.
   *
   * The server and format resolve from, in order: the environment
   * (`KROKI_SERVER_URL` / `KROKI_IMAGE_FORMAT`), this extension's own
   * `krokiServerUrl` / `krokiImageFormat` config, the playbook's AsciiDoc
   * attributes (`kroki-server-url` / `kroki-default-format`, the same values
   * `asciidoctor-kroki` reads), then `https://kroki.io` and `svg`. Sharing the
   * playbook attribute means one declaration drives both the extension's
   * diagrams and any `[plantuml]`/`[mermaid]` block on the same site, instead
   * of the two silently pointing at different servers.
   */
  private krokiUrl(type: string, source: string): string {
    const playbookAttrs: Record<string, unknown> =
      (this.playbook ?? this.context?.playbook)?.asciidoc?.attributes ?? {};
    const authoredServer =
      typeof playbookAttrs["kroki-server-url"] === "string"
        ? (playbookAttrs["kroki-server-url"] as string)
        : undefined;
    const authoredFormat =
      typeof playbookAttrs["kroki-default-format"] === "string"
        ? (playbookAttrs["kroki-default-format"] as string)
        : undefined;
    const serverUrl = (
      process.env.KROKI_SERVER_URL ||
      (this.authoredKroki.server ? this.config.krokiServerUrl : "") ||
      authoredServer ||
      "https://kroki.io"
    ).replace(/\/$/, "");
    const format =
      process.env.KROKI_IMAGE_FORMAT ||
      (this.authoredKroki.format ? this.config.krokiImageFormat : "") ||
      authoredFormat ||
      "svg";
    const compressed = deflateSync(Buffer.from(source, "utf-8"));
    const encoded = Buffer.from(compressed).toString("base64url");
    return `${serverUrl}/${type}/${format}/${encoded}`;
  }

  /**
   * Expand traceability:graph[] macros into Kroki GraphViz images.
   */
  private expandGraphMacros(file: ClassifiedFile): void {
    if (!this.traceability) return;
    try {
      const contentsBuffer = file.contents || file.src?.contents;
      if (!contentsBuffer) return;
      const content = contentsBuffer.toString("utf8");
      const docAttrs = this.resolveDocAttributes(file, content);
      if (
        !RENDERING_MACRO_NAMESPACES.some((ns) =>
          content.includes(`${ns}:graph[`),
        )
      )
        return;

      const graphEnabled = file.__isPartial || this.isGraphEnabled(docAttrs);
      const blocks = this.findItemBlocks(content);
      const replacements: Array<{ start: number; end: number; text: string }> =
        [];

      for (const { itemId, bodyStart, bodyEnd } of blocks) {
        const bodyContent = content.slice(bodyStart, bodyEnd);

        const macroRegex = new RegExp(
          `${RENDERING_MACRO_NS}:graph\\[([A-Z][A-Z0-9-]*)?(?:,\\s*(\\d+))?\\]`,
          "g",
        );
        let macroMatch: RegExpExecArray | null;
        const bodyRanges = this.getInlineCodeRanges(bodyContent);
        while ((macroMatch = macroRegex.exec(bodyContent)) !== null) {
          if (this.isInsideRange(macroMatch.index, bodyRanges)) continue;
          const macroStart = bodyStart + macroMatch.index;
          const macroEnd = macroStart + macroMatch[0].length;

          if (!graphEnabled) {
            replacements.push({ start: macroStart, end: macroEnd, text: "" });
            continue;
          }

          const targetId = macroMatch[1] || itemId;
          const depth = macroMatch[2] ? parseInt(macroMatch[2], 10) : 1;
          const dotSource = this.traceability.graph.toDot(targetId, depth);
          if (!dotSource) {
            replacements.push({ start: macroStart, end: macroEnd, text: "" });
            continue;
          }

          const url = this.krokiUrl("graphviz", dotSource);
          replacements.push({
            start: macroStart,
            end: macroEnd,
            text: `\nimage::${url}[Relationship graph for ${itemId}]\n`,
          });
        }
      }

      // Handle graph macros outside item blocks: traceability:graph[ID]
      const externalRegex = new RegExp(
        `${RENDERING_MACRO_NS}:graph\\[([A-Z][A-Z0-9-]*)(?:,\\s*(\\d+))?\\]`,
        "g",
      );
      let externalMatch: RegExpExecArray | null;

      // Build ranges to exclude: item headers + item bodies, plus verbatim
      // blocks and inline code spans that hold example/documentation text.
      const graphExcludeRanges = blocks.map((b) => ({
        start: b.headerStart,
        end: b.bodyEnd,
      }));
      const verbatimRanges = this.findVerbatimRanges(content);
      const inlineRanges = this.getInlineCodeRanges(content);

      while ((externalMatch = externalRegex.exec(content)) !== null) {
        const matchStart = externalMatch.index;
        if (
          graphExcludeRanges.some(
            (r) => matchStart >= r.start && matchStart <= r.end,
          ) ||
          this.isInsideRange(matchStart, verbatimRanges) ||
          this.isInsideRange(matchStart, inlineRanges)
        )
          continue;

        const macroEnd = matchStart + externalMatch[0].length;
        if (!graphEnabled) {
          replacements.push({ start: matchStart, end: macroEnd, text: "" });
          continue;
        }

        const targetId = externalMatch[1];
        const depth = externalMatch[2] ? parseInt(externalMatch[2], 10) : 1;
        const dotSource = this.traceability.graph.toDot(targetId, depth);
        if (!dotSource) {
          replacements.push({ start: matchStart, end: macroEnd, text: "" });
          continue;
        }

        const url = this.krokiUrl("graphviz", dotSource);
        replacements.push({
          start: matchStart,
          end: macroEnd,
          text: `\nimage::${url}[Relationship graph for ${targetId}]\n`,
        });
      }

      if (replacements.length > 0) {
        let modifiedContent = content;
        for (let i = replacements.length - 1; i >= 0; i--) {
          const r = replacements[i];
          modifiedContent =
            modifiedContent.slice(0, r.start) +
            r.text +
            modifiedContent.slice(r.end);
        }
        const buf = Buffer.from(modifiedContent, "utf8");
        if (file.contents) file.contents = buf;
        if (file.src?.contents) file.src.contents = buf;
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Error expanding graphs in ${file.src?.path}: ${message}`,
      );
    }
  }

  /**
   * Expand traceability:graph-coverage[] macros into Kroki Vega-Lite images.
   */
  private expandCoverageMacros(file: ClassifiedFile): void {
    if (!this.traceability) return;
    try {
      const contentsBuffer = file.contents || file.src?.contents;
      if (!contentsBuffer) return;
      const content = contentsBuffer.toString("utf8");
      const docAttrs = this.resolveDocAttributes(file, content);
      if (
        !RENDERING_MACRO_NAMESPACES.some((ns) =>
          content.includes(`${ns}:graph-coverage[`),
        )
      )
        return;

      const graphEnabled = file.__isPartial || this.isGraphEnabled(docAttrs);
      const blocks = this.findItemBlocks(content);
      const replacements: Array<{ start: number; end: number; text: string }> =
        [];

      for (const { itemId, bodyStart, bodyEnd } of blocks) {
        const bodyContent = content.slice(bodyStart, bodyEnd);
        const macroRegex = new RegExp(
          `${RENDERING_MACRO_NS}:graph-coverage\\[\\]`,
          "g",
        );
        let macroMatch: RegExpExecArray | null;
        const bodyRanges = this.getInlineCodeRanges(bodyContent);
        while ((macroMatch = macroRegex.exec(bodyContent)) !== null) {
          if (this.isInsideRange(macroMatch.index, bodyRanges)) continue;
          const macroStart = bodyStart + macroMatch.index;
          const macroEnd = macroStart + macroMatch[0].length;

          if (!graphEnabled) {
            replacements.push({ start: macroStart, end: macroEnd, text: "" });
            continue;
          }

          const vegaSource = this.traceability.graph.toVegaLite(itemId);
          if (!vegaSource) {
            replacements.push({ start: macroStart, end: macroEnd, text: "" });
            continue;
          }

          const url = this.krokiUrl("vegalite", vegaSource);
          replacements.push({
            start: macroStart,
            end: macroEnd,
            text: `\nimage::${url}[Coverage chart for ${itemId}]\n`,
          });
        }
      }

      // Handle global coverage (outside item blocks)
      const globalRegex = new RegExp(
        `${RENDERING_MACRO_NS}:graph-coverage\\[\\]`,
        "g",
      );
      let globalMatch: RegExpExecArray | null;

      // Build ranges to exclude: item headers + item bodies, plus verbatim
      // blocks and inline code spans that hold example/documentation text.
      const excludeRanges = blocks.map((b) => ({
        start: b.headerStart,
        end: b.bodyEnd,
      }));
      const verbatimRanges = this.findVerbatimRanges(content);
      const inlineRanges = this.getInlineCodeRanges(content);

      while ((globalMatch = globalRegex.exec(content)) !== null) {
        const matchStart = globalMatch.index;
        // Skip if inside an item header or body
        if (
          excludeRanges.some(
            (r) => matchStart >= r.start && matchStart <= r.end,
          ) ||
          this.isInsideRange(matchStart, verbatimRanges) ||
          this.isInsideRange(matchStart, inlineRanges)
        )
          continue;

        const macroEnd = matchStart + globalMatch[0].length;
        if (!graphEnabled) {
          replacements.push({ start: matchStart, end: macroEnd, text: "" });
          continue;
        }

        const vegaSource = this.traceability.graph.toVegaLite();
        if (!vegaSource) {
          replacements.push({ start: matchStart, end: macroEnd, text: "" });
          continue;
        }

        const url = this.krokiUrl("vegalite", vegaSource);
        replacements.push({
          start: matchStart,
          end: macroEnd,
          text: `\nimage::${url}[Global coverage chart]\n`,
        });
      }

      if (replacements.length > 0) {
        let modifiedContent = content;
        for (let i = replacements.length - 1; i >= 0; i--) {
          const r = replacements[i];
          modifiedContent =
            modifiedContent.slice(0, r.start) +
            r.text +
            modifiedContent.slice(r.end);
        }
        const buf = Buffer.from(modifiedContent, "utf8");
        if (file.contents) file.contents = buf;
        if (file.src?.contents) file.src.contents = buf;
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Error expanding coverage in ${file.src?.path}: ${message}`,
      );
    }
  }

  /**
   * Expand traceability:config-graph[] macros into Kroki GraphViz images.
   * Renders the effective traceability configuration (roles + declared relations).
   */
  private expandConfigGraphMacros(file: ClassifiedFile): void {
    if (!this.traceability) return;
    try {
      const contentsBuffer = file.contents || file.src?.contents;
      if (!contentsBuffer) return;
      const content = contentsBuffer.toString("utf8");
      if (
        !RENDERING_MACRO_NAMESPACES.some((ns) =>
          content.includes(`${ns}:config-graph[`),
        )
      )
        return;

      const docAttrs = this.resolveDocAttributes(file, content);
      const graphEnabled = file.__isPartial || this.isGraphEnabled(docAttrs);

      // Resolve the effective config once; unavailable config strips the macro.
      let config: ReturnType<typeof this.traceability.getConfig>;
      try {
        config = this.traceability.getConfig();
      } catch {
        config = undefined;
      }

      const replacements: Array<{ start: number; end: number; text: string }> =
        [];
      const macroRegex = new RegExp(
        `${RENDERING_MACRO_NS}:config-graph\\[\\]`,
        "g",
      );
      // Skip inline code spans and verbatim/source blocks (documentation text).
      const protectedRanges = [
        ...this.getInlineCodeRanges(content),
        ...this.findVerbatimRanges(content),
      ];
      let match: RegExpExecArray | null;

      while ((match = macroRegex.exec(content)) !== null) {
        if (this.isInsideRange(match.index, protectedRanges)) continue;
        const macroStart = match.index;
        const macroEnd = macroStart + match[0].length;

        if (!graphEnabled || !config) {
          replacements.push({ start: macroStart, end: macroEnd, text: "" });
          continue;
        }

        const dotSource = toConfigDot(config);
        const url = this.krokiUrl("graphviz", dotSource);
        replacements.push({
          start: macroStart,
          end: macroEnd,
          text: `\nimage::${url}[Traceability configuration graph]\n`,
        });
      }

      if (replacements.length > 0) {
        let modifiedContent = content;
        for (let i = replacements.length - 1; i >= 0; i--) {
          const r = replacements[i];
          modifiedContent =
            modifiedContent.slice(0, r.start) +
            r.text +
            modifiedContent.slice(r.end);
        }
        const buf = Buffer.from(modifiedContent, "utf8");
        if (file.contents) file.contents = buf;
        if (file.src?.contents) file.src.contents = buf;
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Error expanding config graph in ${file.src?.path}: ${message}`,
      );
    }
  }

  private registerContentClassifier(): void {
    this.context.on("contentClassified", (event: any) => {
      const contentCatalog = event.contentCatalog;
      if (!contentCatalog) {
        this.logger.warn("contentCatalog not found in contentClassified event");
        return;
      }
      this.contentCatalog = contentCatalog;

      this.logger.info("Processing content for traceability");
      const pageFiles = contentCatalog.findBy({ family: "page" }) || [];
      const adocFiles = pageFiles.filter(
        (file: any) =>
          file.src?.path?.endsWith(".adoc") &&
          !this.config.excludeComponents.includes(file.src?.component),
      );

      const partialPageMap: PartialPageTargets = new Map();
      for (const file of adocFiles) {
        let content: string;
        try {
          content = file.contents?.toString("utf8") || "";
        } catch {
          continue;
        }
        const page = this.normalizeSourceFile(file.src.path);
        const component = file.src?.component || undefined;
        const moduleName = file.src?.module || "ROOT";
        const version = file.src?.version || undefined;
        const pageTarget: PartialPageTarget = {
          sourceFile: page,
          component,
          module: moduleName,
          version,
          pubUrl: file.pub?.url,
        };
        // The include scan is shared with the lint rule, so the fence/inline-code
        // exclusion (a documented directive is not an include) has one home.
        for (const includeTarget of findPartialIncludes(content)) {
          const key = partialTargetKey(component, moduleName, includeTarget);
          const targets = partialPageMap.get(key) || [];
          // The same page path exists once per component version, so identity
          // must include the version. Deduplicating on sourceFile alone drops
          // every version after the first, and buildXref then falls back to a
          // same-page fragment for the dropped versions.
          if (
            !targets.some(
              (candidate) =>
                candidate.sourceFile === page && candidate.version === version,
            )
          ) {
            targets.push(pageTarget);
            partialPageMap.set(key, targets);
          }
        }
      }
      const partialFiles = contentCatalog.findBy({ family: "partial" }) || [];
      const adocPartials = partialFiles.filter(
        (file: any) =>
          file.src?.path?.endsWith(".adoc") &&
          !this.config.excludeComponents.includes(file.src?.component),
      );

      const allModules = new Set<string>();
      for (const file of [...adocFiles, ...adocPartials]) {
        allModules.add(file.src?.module || "ROOT");
      }
      if (allModules.size === 0) allModules.add("ROOT");

      // An item body that is an `include::` directive resolves to the text it
      // names. The catalog is the file set; partial and example families are
      // both reachable this way.
      const resolvable: ResolvableFile[] = [];
      for (const file of [...adocFiles, ...adocPartials]) {
        let content: string;
        try {
          content = file.contents?.toString("utf8") || "";
        } catch {
          continue;
        }
        resolvable.push({ path: file.src?.path || file.path || "", content });
      }
      this.traceability?.setIncludeResolver(createIncludeResolver(resolvable));

      // Group files by version so each version's graph is isolated while
      // items from different components at the same version can still
      // cross-reference each other (cross-component xrefs, REQ-117/REQ-119).
      // Antora xrefs are version-scoped — an xref from v0.10.x cannot resolve
      // to a page in v0.11.x. Clearing the graph between versions prevents
      // items from one version leaking into another version's xref generation.
      const groupByVersion = (files: ClassifiedFile[]) => {
        const groups = new Map<string, ClassifiedFile[]>();
        for (const file of files) {
          const key = file.src?.version ?? "unknown";
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key)!.push(file);
        }
        return groups;
      };

      const pageGroups = groupByVersion(adocFiles);
      const partialGroups = groupByVersion(adocPartials);
      const allKeys = new Set([...pageGroups.keys(), ...partialGroups.keys()]);

      // Map each version to the components that publish it, so generated
      // attachments (matrices, overview, guidance) register per component+version.
      const versionComponents = new Map<string, Set<string>>();
      for (const file of [...adocFiles, ...adocPartials]) {
        const version = file.src?.version ?? "unknown";
        const component = file.src?.component ?? "unknown";
        if (!versionComponents.has(version)) {
          versionComponents.set(version, new Set());
        }
        versionComponents.get(version)!.add(component);
      }

      const htmlStyle = event.playbook?.urls?.html_style;

      // Reset the accumulated full graph — rebuilt below by merging each
      // version's working graph.
      this.fullGraph?.clear();

      for (const version of allKeys) {
        const pageFilesForVersion = pageGroups.get(version) || [];
        const partialFilesForVersion = partialGroups.get(version) || [];
        const components = [...(versionComponents.get(version) ?? ["unknown"])];
        this.partialPageMap = partialPageMap;

        // Clear the graph so each version is self-contained
        if (this.traceability) {
          this.traceability.graph.clear();
        }

        // Process files to populate the traceability graph. Same-file
        // duplicate IDs are reported by the parser (the graph sees only
        // cross-file ones); collect them so the duplicate check below covers
        // both cases.
        this.duplicateIdMessages = [];
        for (const file of pageFilesForVersion) {
          this.processAsciiDocFile(file);
        }
        for (const file of partialFilesForVersion) {
          this.processAsciiDocFile(file, file.src?.fileUri);
        }

        // Items are collected across files before canonicalizing relationships;
        // otherwise a reverse relation whose target is in a later file is kept
        // in its authored direction.
        this.traceability?.graph.canonicalizeRelationships();

        // Accumulate this version's items into the full graph used by the
        // sitePublished generation passes.
        if (this.fullGraph && this.traceability) {
          this.fullGraph.merge(this.traceability.graph);
        }

        // Duplicate item IDs are merge-time conflicts, not recoverable state.
        // Fail the build so the collision surfaces instead of silently
        // dropping one definition, unless the site opts out. Cross-file
        // duplicates come from the graph; same-file ones from the parser.
        const duplicates =
          this.traceability?.graph.getDuplicateWarnings() ?? [];
        const duplicateDetails = [
          ...duplicates.map((d) => d.message),
          ...this.duplicateIdMessages,
        ];
        if (duplicateDetails.length > 0) {
          const details = duplicateDetails.join("\n");
          const summary = `Duplicate item IDs detected in version '${version}' (components: ${components.join(", ")}):\n${details}`;
          if (this.config.allowDuplicateIds) {
            this.logger.warn(summary);
          } else {
            throw new Error(summary);
          }
        }

        // Configured workflow gates (validation.<role>.<status>.requiresRoles)
        // are graph-level obligations; fail the build like any other graph
        // error so a site cannot publish in a state its config forbids.
        const workflowErrors =
          this.traceability?.graph.getWorkflowValidationErrors() ?? [];
        if (workflowErrors.length > 0) {
          throw new Error(
            `Unmet workflow requirements in version '${version}' (components: ${components.join(", ")}):\n${workflowErrors.join("\n")}`,
          );
        }

        // Expand macros on pages
        for (const file of pageFilesForVersion) {
          this.expandRelationMacros(file);
          this.expandGraphMacros(file);
          this.expandCoverageMacros(file);
          this.expandConfigGraphMacros(file);
          this.expandEmbedMacros(file);
        }

        // Expand macros on partials — mark them so expand methods default
        // links/graph to enabled (partials have no doc attributes of their own)
        for (const file of partialFilesForVersion) {
          file.__isPartial = true;
          this.expandRelationMacros(file, true);
          this.expandGraphMacros(file);
          this.expandCoverageMacros(file);
          this.expandConfigGraphMacros(file);
          this.expandEmbedMacros(file, true);
        }

        // Substitute relationship macros with xrefs — both pages and partials
        for (const file of pageFilesForVersion) {
          this.substituteLinksInFile(file);
        }
        for (const file of partialFilesForVersion) {
          this.substituteLinksInFile(file);
        }

        // Register generated matrices in the content catalog as attachments so
        // xref:attachment$traceability/matrix-*.{format}[...] resolves during
        // document conversion (which happens after this contentClassified event).
        const versionFiles = pageFilesForVersion.concat(partialFilesForVersion);
        for (const component of components) {
          this.registerMatricesInCatalog(
            contentCatalog,
            component,
            version,
            versionFiles,
            htmlStyle,
          );
          this.registerGraphJsonInCatalog(
            contentCatalog,
            component,
            version,
            versionFiles,
          );
        }
      }

      // Register the supersession overview as an attachment so it is navigable
      // via xref:attachment$... — the full graph is complete only after the loop.
      if (this.config.generateOverview && this.fullGraph) {
        const overviewPath =
          this.config.overviewTarget || "traceability/overview.html";
        for (const version of allKeys) {
          for (const component of versionComponents.get(version) ?? [
            "unknown",
          ]) {
            for (const module of allModules) {
              const relativePathPrefix =
                module === "ROOT" ? "../../" : "../../../";
              const overviewContent =
                this.generateOverviewContent(relativePathPrefix);
              this.registerAttachmentInCatalog(
                contentCatalog,
                component,
                version,
                module,
                overviewPath,
                overviewContent,
              );
            }
          }
        }
      }

      // Register role authoring guidance pages as attachments so they render
      // in the site and are navigable via xref:attachment$traceability/guidance/...
      const guidanceEntries = this.resolveGuidanceEntries();
      if (guidanceEntries.length > 0) {
        for (const version of allKeys) {
          for (const component of versionComponents.get(version) ?? [
            "unknown",
          ]) {
            for (const module of allModules) {
              for (const { role, html } of guidanceEntries) {
                this.registerAttachmentInCatalog(
                  contentCatalog,
                  component,
                  version,
                  module,
                  `traceability/guidance/${role}.html`,
                  html,
                );
              }
            }
          }
        }
      }
    });
  }

  /**
   * Render each resolved role guidance page to HTML for registration in the
   * content catalog. Returns an empty list when the config has no guidance.
   */
  private resolveGuidanceEntries(): Array<{ role: string; html: string }> {
    const config = this.traceability?.configLoader?.getConfig();
    if (!config?.roleGuidance) return [];
    const entries: Array<{ role: string; html: string }> = [];
    // @asciidoctor/core's runtime default export is a factory function, but its
    // bundled types model a namespace; cast to the runtime shape.
    const Asciidoctor = (
      asciidoctor as unknown as () => { convert(content: string): string }
    )();
    for (const [role, guidance] of Object.entries(config.roleGuidance)) {
      if (!guidance.page || !existsSync(guidance.page)) continue;
      try {
        const adoc = readFileSync(guidance.page, "utf8");
        const html = Asciidoctor.convert(adoc);
        if (html) entries.push({ role, html: String(html) });
      } catch (error: any) {
        this.logger.warn(
          `Failed to render guidance for role '${role}': ${error.message}`,
        );
      }
    }
    return entries;
  }

  /**
   * Register generated matrix files in the content catalog as attachments for a
   * single component version. Files are registered under every module that has
   * AsciiDoc content so xref:attachment$traceability/... resolves from any page
   * or nav file in that module during document conversion.
   *
   * Runs during contentClassified — after classification but before
   * convertDocuments — the window in which xrefs are resolved.
   */
  private registerMatricesInCatalog(
    contentCatalog: any,
    component: string,
    version: string,
    files: any[],
    htmlStyle?: string,
  ): void {
    if (!this.config.generateMatrices || !this.traceability) return;
    if (this.traceability.graph.getAllItems().length === 0) return;

    const modules = new Set<string>();
    for (const file of files) {
      modules.add(file.src?.module || "ROOT");
    }
    if (modules.size === 0) modules.add("ROOT");

    for (const module of modules) {
      const relativePathPrefix = module === "ROOT" ? "../../" : "../../../";
      const { files: matrixFiles } = this.generateMatrixFiles(
        htmlStyle,
        relativePathPrefix,
        `${relativePathPrefix}../../`,
      );
      for (const { fileName, content } of matrixFiles) {
        this.registerAttachmentInCatalog(
          contentCatalog,
          component,
          version,
          module,
          `traceability/${fileName}`,
          content,
        );
      }
    }
  }

  /**
   * Serialize the current (per-version) graph to the canonical snapshot format,
   * stamped with the component and version. `snapshotPayload` drops the
   * recomputable `pubUrl` and the machine-specific `sourceRoot`, and orders
   * both lists canonically, so two builds of one tree publish equal bytes.
   */
  private serializeGraphSnapshot(component: string, version: string): string {
    return JSON.stringify(
      {
        format: SNAPSHOT_FORMAT,
        component,
        version,
        ...snapshotPayload(this.traceability!.graph),
      },
      null,
      2,
    );
  }

  /**
   * Register the per-version graph JSON snapshot as a site attachment under
   * every module that has AsciiDoc content, mirroring the matrix registration
   * so `attachment$traceability/graph.json` resolves from any page or nav file.
   */
  private registerGraphJsonInCatalog(
    contentCatalog: any,
    component: string,
    version: string,
    files: any[],
  ): void {
    if (!this.config.generateMatrices || !this.traceability) return;
    if (this.traceability.graph.getAllItems().length === 0) return;

    const modules = new Set<string>();
    for (const file of files) {
      modules.add(file.src?.module || "ROOT");
    }
    if (modules.size === 0) modules.add("ROOT");

    const content = this.serializeGraphSnapshot(component, version);
    for (const module of modules) {
      this.registerAttachmentInCatalog(
        contentCatalog,
        component,
        version,
        module,
        "traceability/graph.json",
        content,
      );
    }
  }

  /**
   * Add (or refresh) a single attachment in the content catalog. If a committed
   * copy already exists (e.g. matrices checked into modules/ROOT/attachments/),
   * its contents are replaced so the freshly generated output is authoritative.
   */
  private registerAttachmentInCatalog(
    contentCatalog: any,
    component: string,
    version: string,
    module: string,
    relative: string,
    content: string,
  ): void {
    const family = "attachment";
    const id = { component, version, module, family, relative };
    const existing = contentCatalog.getById?.(id);
    if (existing) {
      existing.contents = Buffer.from(content, "utf8");
      return;
    }
    try {
      contentCatalog.addFile({
        src: { component, version, module, family, relative },
        contents: Buffer.from(content, "utf8"),
      });
    } catch (error: any) {
      this.logger.warn(
        `Failed to register ${relative} in content catalog: ${error.message}`,
      );
    }
  }

  private processAsciiDocFile(file: any, viewUrl?: string): void {
    if (!this.traceability) {
      this.logger.debug("Extension not loaded yet, skipping file processing");
      return;
    }
    try {
      const contentsBuffer = file.contents || file.src?.contents;
      if (!contentsBuffer) {
        return;
      }
      const content = contentsBuffer.toString("utf8");
      // A local content source makes Antora emit a file:// view URL pointing at
      // the build machine's worktree. That is a filesystem location, not a
      // link, so fall back to the repo-relative source path for it. Genuine
      // http(s) view URLs (hosted repositories) are kept as authored.
      let sourceFile =
        viewUrl && !viewUrl.startsWith("file://")
          ? viewUrl
          : file.src?.path || file.path || "unknown";
      sourceFile = this.normalizeSourceFile(sourceFile);
      const component = file.src?.component || undefined;
      const moduleName = file.src?.module || undefined;
      const parsed = this.traceability.process(content, {
        sourceFile,
        component,
        module: moduleName,
        version: file.src?.version || undefined,
        pubUrl: file.pub?.url,
      });
      for (const error of parsed.errors) {
        if (error.type === "duplicate_id") {
          this.duplicateIdMessages.push(error.message);
        }
      }
      // A parser warning names a defect the graph cannot represent — a header
      // that never became an item, a fence that swallowed the rest of a file.
      // Log it with its location so an author sees it; the build continues,
      // because losing an item is the parser's report, not a fatal state.
      for (const warning of parsed.warnings) {
        const loc =
          warning.line !== undefined
            ? `${warning.file}:${warning.line}`
            : warning.file;
        this.logger.warn(`${loc}: ${warning.message}`);
      }
    } catch (error: any) {
      this.logger.warn(`Error processing ${file.src?.path}: ${error.message}`);
    }
  }

  /**
   * Expand `tracer:embed[ID]` / `traceability:embed[ID]` block macros into a
   * read-only copy of the named item's block.
   *
   * The copy carries NO `id`: the definition owns the item's anchor and a page
   * must never render the same ID twice — that is what makes embedding safe
   * where a second `include::` of the same partial is not. The copy is rebuilt
   * from the `Item` the graph holds (title, body, role, status class); an ID not
   * in this version's graph stays literal and warns, matching an unresolvable
   * `include::` in an item body. Runs after relationship expansion (so the copy
   * shows the same links as the definition) and before link substitution (so the
   * copy's inline macros are stripped by the same pass as the rest of the page).
   */
  private expandEmbedMacros(file: ClassifiedFile, isPartial = false): void {
    if (!this.traceability) return;
    const contentsBuffer = file.contents || file.src?.contents;
    if (!contentsBuffer) return;

    let content: string;
    try {
      content = contentsBuffer.toString("utf8");
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Error expanding embeds in ${file.src?.path}: ${message}`,
      );
      return;
    }

    if (
      !RENDERING_MACRO_NAMESPACES.some((ns) => content.includes(`${ns}:embed[`))
    ) {
      return;
    }

    const docAttrs = this.resolveDocAttributes(file, content);
    const style = this.getLinksStyle(docAttrs);
    const order = this.getLinksOrder(docAttrs);
    const collapsible = this.getCollapsible(docAttrs);
    const emptyStyle = this.getEmptyStyle(docAttrs);
    const sourceFile = file.src?.path || file.path || "unknown";
    const currentFile = this.normalizeSourceFile(sourceFile);
    const currentComponent = file.src?.component || undefined;
    const currentModule = file.src?.module || undefined;
    const version = file.src?.version || undefined;
    const linkDisplayPolicy = this.resolveLinkDisplayPolicy(
      docAttrs,
      sourceFile,
    );

    const skipRanges = [
      ...this.findVerbatimRanges(content),
      ...this.getInlineCodeRanges(content),
    ];
    const macroRegex = new RegExp(
      `${RENDERING_MACRO_NS}:embed\\[([^\\]]+)\\]`,
      "g",
    );

    const replacements: Array<{ start: number; end: number; text: string }> =
      [];
    let match: RegExpExecArray | null;
    while ((match = macroRegex.exec(content)) !== null) {
      if (this.isInsideRange(match.index, skipRanges)) continue;
      const id = match[1].trim();
      const macroEnd = match.index + match[0].length;
      const text = this.renderEmbeddedItem(
        id,
        currentComponent,
        version,
        {
          style,
          order,
          collapsible,
          currentFile,
          currentModule,
          emptyStyle,
          linkDisplayPolicy,
          isPartial,
          logger: this.logger,
        },
        0,
        new Set<string>(),
      );
      if (text !== undefined) {
        replacements.push({ start: match.index, end: macroEnd, text });
      }
    }

    if (replacements.length === 0) return;
    let modifiedContent = content;
    for (let i = replacements.length - 1; i >= 0; i--) {
      const r = replacements[i];
      modifiedContent =
        modifiedContent.slice(0, r.start) +
        r.text +
        modifiedContent.slice(r.end);
    }
    const buf = Buffer.from(modifiedContent, "utf8");
    if (file.contents) file.contents = buf;
    if (file.src?.contents) file.src.contents = buf;
  }

  /**
   * Render one embedded item as AsciiDoc: a header with no `#ID` anchor plus
   * the item's body, with relationship macros expanded as at the definition.
   * Returns undefined when the ID is unknown (the macro stays literal), warning
   * in that case and on a recursion bound.
   */
  private renderEmbeddedItem(
    id: string,
    component: string | undefined,
    version: string | undefined,
    ctx: {
      style: "list" | "table" | "inline";
      order: "target-id" | "target-title" | "relation-type";
      collapsible: boolean;
      currentFile: string;
      currentModule?: string;
      emptyStyle: "none" | "italic" | "admonition";
      linkDisplayPolicy?: LinkDisplayPolicy;
      isPartial: boolean;
      logger: { warn: (m: string) => void };
    },
    depth: number,
    visited: Set<string>,
  ): string | undefined {
    const item = this.traceability?.graph.getItem(id, component, version);
    if (!item) {
      ctx.logger.warn(
        `Embedded item '${id}' not found in component '${component ?? "-"}', version '${version ?? "-"}'; leaving tracer:embed[${id}] literal.`,
      );
      return undefined;
    }
    if (depth >= EMBED_MAX_DEPTH || visited.has(id)) {
      ctx.logger.warn(
        `Embedded item '${id}' recurses beyond depth ${EMBED_MAX_DEPTH} or repeats; leaving tracer:embed[${id}] literal.`,
      );
      return undefined;
    }
    visited.add(id);

    // Relationships are rendered for this item's own body once — the copy shows
    // the same output as the definition (no per-site re-expansion).
    let body = item.content ?? "";
    const relRegex = new RegExp(
      `(${RENDERING_MACRO_NS}):(links|outgoing|incoming)\\[\\]`,
      "g",
    );
    body = body.replace(relRegex, (_m, _ns, macroName: RelationMacro) =>
      this.buildRelationMacroOutput(
        id,
        macroName,
        ctx.style,
        ctx.order,
        ctx.currentFile,
        ctx.collapsible,
        component,
        ctx.currentModule,
        ctx.emptyStyle,
        undefined,
        ctx.linkDisplayPolicy,
        ctx.isPartial,
      ),
    );

    // Nested embeds inside the copy expand too, with the recursion guard.
    body = this.expandEmbedsInText(
      body,
      id,
      component,
      version,
      ctx,
      depth,
      visited,
    );
    visited.delete(id);

    const className = statusClass(item.status);
    // Role classes share one dotted prefix: separate list entries would make
    // only the first one a role.
    const attrs: string[] = [className ? `.tracer.${className}` : ".tracer"];
    attrs.push("item");
    if (item.role) attrs.push(`role=${item.role}`);
    if (item.title) attrs.push(`title=${quoteAttr(item.title)}`);
    return `\n[${attrs.join(", ")}]\n--\n${body.trim()}\n--\n`;
  }

  /**
   * Expand `tracer:embed[…]` occurrences inside an already-extracted body,
   * guarding recursion with the shared depth/visited set.
   */
  private expandEmbedsInText(
    body: string,
    parentId: string,
    component: string | undefined,
    version: string | undefined,
    ctx: Parameters<AntoraTraceabilityExtension["renderEmbeddedItem"]>[3],
    depth: number,
    visited: Set<string>,
  ): string {
    const re = new RegExp(`${RENDERING_MACRO_NS}:embed\\[([^\\]]+)\\]`, "g");
    return body.replace(re, (whole, rawId: string) => {
      const nested = rawId.trim();
      const rendered = this.renderEmbeddedItem(
        nested,
        component,
        version,
        ctx,
        depth + 1,
        visited,
      );
      if (rendered === undefined) {
        ctx.logger.warn(
          `Nested embed '${nested}' inside '${parentId}' could not resolve; left literal.`,
        );
        return whole;
      }
      return rendered;
    });
  }

  /**
   * Substitute relationship macros with Asciidoctor xrefs in the file's
   * in-memory content buffer. Must be called AFTER all files have been processed
   * so the graph contains all target items.
   */
  private substituteLinksInFile(file: any): void {
    if (!this.traceability) return;
    try {
      const contentsBuffer = file.contents || file.src?.contents;
      if (!contentsBuffer) return;

      const content = contentsBuffer.toString("utf8");

      // Unindent: strip leading whitespace from [#..., item, ...] lines so
      // Asciidoctor doesn't treat them as literal blocks.
      let modifiedContent = this.unindentItemMacros(content);

      if (!this.config.renderSuperseded) {
        modifiedContent = this.stripSupersededBlocks(modifiedContent);
      }

      // Strip inline macros (always invisible)
      modifiedContent = this.substituteRelationshipLinks(modifiedContent);

      // Pass 2b: Prepend item IDs to title attributes for visible display
      modifiedContent = this.injectTitleIds(modifiedContent);

      if (modifiedContent !== content) {
        const buf = Buffer.from(modifiedContent, "utf8");
        if (file.contents) file.contents = buf;
        if (file.src?.contents) file.src.contents = buf;
      }
    } catch (error: any) {
      this.logger.warn(
        `Error substituting links in ${file.src?.path}: ${error.message}`,
      );
    }
  }

  /**
   * Strip leading whitespace from [#..., item, ...] lines so that Asciidoctor
   * recognizes them as block macros instead of literal blocks.
   * Uses quote-aware scanning to find the real closing ']'.
   */
  private unindentItemMacros(content: string): string {
    const macroStartRe = /^[ \t]+(\[(?:\.[A-Za-z0-9_-]+)*#[^,\]]+,\s*item,?)/gm;
    const replacements: Array<{ start: number; end: number; text: string }> =
      [];
    let m: RegExpExecArray | null;

    while ((m = macroStartRe.exec(content)) !== null) {
      const prefix = m[1]; // Item header prefix, including an optional tracer role
      const attrStart = m.index + m[0].length;

      let macroEnd = -1;
      let inQ = false;
      let qChar = "";
      for (let i = attrStart; i < content.length; i++) {
        const ch = content[i];
        if (
          (ch === '"' || ch === "'") &&
          (i === 0 || content[i - 1] !== "\\")
        ) {
          if (!inQ) {
            inQ = true;
            qChar = ch;
          } else if (ch === qChar) {
            inQ = false;
            qChar = "";
          }
        } else if (ch === "]" && !inQ) {
          macroEnd = i;
          break;
        }
      }
      if (macroEnd === -1) continue;

      // Build the unindented macro line: [#ID, item, …\n
      const attrs = content.slice(attrStart, macroEnd);
      const trailing = content.slice(macroEnd, macroEnd + 1); // "]"
      replacements.push({
        start: m.index,
        end: macroEnd + 1,
        text: `${prefix}${attrs}${trailing}`,
      });
    }

    let result = content;
    for (let i = replacements.length - 1; i >= 0; i--) {
      const r = replacements[i];
      result = result.slice(0, r.start) + r.text + result.slice(r.end);
    }
    return result;
  }

  /**
   * Prepend item IDs to title attributes so they appear in rendered block titles.
   * Uses quote-aware scanning to find the closing ']' of the item macro so that
   * ']' inside quoted attribute values (e.g. title="traceability:outgoing[]")
   * doesn't prematurely terminate the match.
   */
  private injectTitleIds(content: string): string {
    if (!this.traceability) return content;

    const macroStartRe = /^[ \t]*\[(?:\.[A-Za-z0-9_-]+)*#([^,\]]+),\s*item,?/gm;
    const replacements: Array<{ start: number; end: number; text: string }> =
      [];
    let m: RegExpExecArray | null;
    // Don't touch item-like patterns inside verbatim/source blocks (examples).
    const verbatimRanges = this.findVerbatimRanges(content);

    while ((m = macroStartRe.exec(content)) !== null) {
      if (this.isInsideRange(m.index, verbatimRanges)) continue;
      const id = m[1].trim();
      const startPos = m.index;
      const attrStart = startPos + m[0].length;

      // Scan forward for the closing ']' outside quoted strings
      let macroEnd = -1;
      let inQ = false;
      let qChar = "";
      for (let i = attrStart; i < content.length; i++) {
        const ch = content[i];
        if (
          (ch === '"' || ch === "'") &&
          (i === 0 || content[i - 1] !== "\\")
        ) {
          if (!inQ) {
            inQ = true;
            qChar = ch;
          } else if (ch === qChar) {
            inQ = false;
            qChar = "";
          }
        } else if (ch === "]" && !inQ) {
          macroEnd = i;
          break;
        }
      }
      if (macroEnd === -1) continue;

      const fullMacro = content.slice(startPos, macroEnd + 1);

      // Every item block carries the `tracer` role class so a site stylesheet
      // has one stable selector for item blocks. Idempotent, so an authored
      // `.tracer` role is left as is.
      let fixedMacro = addRoleClassToHeader(fullMacro, "tracer");

      // Emit the item's status as a CSS class on the block header so a site
      // stylesheet can decorate it. Unstyled, the class renders nothing.
      const className = statusClass(
        this.traceability.graph.getItem(id)?.status,
      );
      if (className) fixedMacro = addRoleClassToHeader(fixedMacro, className);

      // Replace the title attribute value within this macro
      fixedMacro = fixedMacro.replace(
        /title="([^"]*)"/,
        (_titleMatch: string, titleVal: string) => {
          const base = titleVal.startsWith(`${id} \u2014 `)
            ? titleVal
            : `${id} \u2014 ${titleVal}`;
          const successors = this.traceability!.graph.isSuperseded(id)
            ? this.traceability!.graph.getSuccessors(id)
                .map((s) => s.id)
                .join(", ")
            : "";
          const suffix = successors ? ` (superseded by ${successors})` : "";
          if (suffix && base.endsWith(suffix)) return `title="${base}"`;
          return `title="${base}${suffix}"`;
        },
      );

      if (fixedMacro !== fullMacro) {
        replacements.push({
          start: startPos,
          end: macroEnd + 1,
          text: fixedMacro,
        });
      }
    }

    // Apply replacements in reverse order to preserve positions
    let result = content;
    for (let i = replacements.length - 1; i >= 0; i--) {
      const r = replacements[i];
      result = result.slice(0, r.start) + r.text + result.slice(r.end);
    }
    return result;
  }

  /**
   * Substitute inline relationship macros with Asciidoctor xrefs in the
   * in-memory content buffer. Inline macros (e.g., addresses:REQ-001[]) are
   * always invisible — pure data markers stored in the traceability graph.
   * traceability:outgoing[] and traceability:incoming[] are excluded from
   * this pass (they are handled in expandRelationMacros).
   */
  private substituteRelationshipLinks(content: string): string {
    // Inline macros are always invisible — pure data markers.
    // Exclude traceability:outgoing[] and traceability:incoming[] (the rendering macros).
    const relRegex = new RegExp(
      `\\b${RENDERING_MACRO_LOOKAHEAD}(\\w+):([\\w][-.\\w]*(?:\\s*,\\s*[\\w][-.\\w]*)*)\\[\\]`,
      "g",
    );

    // Preserve verbatim blocks and inline code spans — these hold example or
    // documentation text whose macros must not be stripped.
    const ranges = [
      ...this.findVerbatimRanges(content),
      ...this.getInlineCodeRanges(content),
    ].sort((a, b) => a.start - b.start);

    if (ranges.length === 0) {
      return content.replace(relRegex, "");
    }

    // Segment-based processing: strip macros from non-protected parts,
    // preserve protected segments as-is (they are example/documentation code).
    let result = "";
    let pos = 0;
    for (const range of ranges) {
      if (range.start < pos) continue; // skip nested ranges already protected
      result += content.slice(pos, range.start).replace(relRegex, "");
      result += content.slice(range.start, range.end);
      pos = range.end;
    }
    result += content.slice(pos).replace(relRegex, "");
    return result;
  }

  /**
   * Find verbatim block ranges (---- and .... fences) for content preservation.
   * Mirrors DocumentParser.findVerbatimRanges — these are example code blocks
   * whose content should not be stripped or parsed.
   */
  private findVerbatimRanges(
    content: string,
  ): Array<{ start: number; end: number }> {
    const ranges: Array<{ start: number; end: number }> = [];
    const fenceRegex = /(?:^|\n)(----|\.\.\.\.)[ \t]*\r?\n/g;
    let match: RegExpExecArray | null;

    while ((match = fenceRegex.exec(content)) !== null) {
      const fence = match[1];
      const openEnd = match.index + match[0].length;
      const closePattern =
        fence === "----"
          ? "\\r?\\n----[ \\t]*(?:\\r?\\n|$)"
          : "\\r?\\n\\.\\.\\.\\.[ \\t]*(?:\\r?\\n|$)";
      const closeRegex = new RegExp(closePattern, "g");
      closeRegex.lastIndex = openEnd;
      const closeMatch = closeRegex.exec(content);

      if (closeMatch) {
        const rangeEnd = closeMatch.index + closeMatch[0].length;
        ranges.push({ start: match.index, end: rangeEnd });
        fenceRegex.lastIndex = rangeEnd;
      } else {
        ranges.push({ start: match.index, end: content.length });
        break;
      }
    }

    return ranges;
  }

  /**
   * Find inline code span ranges (backtick-enclosed text) in content.
   * Returns start/end positions of each backtick code span so macro
   * expansion can skip them.
   */
  private getInlineCodeRanges(
    content: string,
  ): Array<{ start: number; end: number }> {
    const ranges: Array<{ start: number; end: number }> = [];
    // Match backtick code spans, including the empty `` form, so a stray
    // empty span doesn't mis-pair the next backtick and swallow content.
    const btRe = /`[^`]*`/g;
    let m: RegExpExecArray | null;
    while ((m = btRe.exec(content)) !== null) {
      ranges.push({ start: m.index, end: m.index + m[0].length });
    }
    return ranges;
  }

  /**
   * Check if a position falls within any of the given ranges.
   */
  private isInsideRange(
    pos: number,
    ranges: Array<{ start: number; end: number }>,
  ): boolean {
    return ranges.some((r) => pos >= r.start && pos < r.end);
  }

  private registerPageProcessor(): void {
    this.context.on("sitePublished", (event: any) => {
      try {
        if (!this.config.generateMatrices && !this.config.generateOverview) {
          return;
        }
        this.generateTraceabilityFiles(event);
      } catch (error: any) {
        this.logger.error(`Error in sitePublished handler: ${error.message}`);
      }
    });
  }

  private generateMatrixFiles(
    htmlStyle?: string,
    relativePathPrefix = "../../",
    siteRootPath?: string,
  ): {
    matrixNames: string[];
    files: Array<{ fileName: string; content: string }>;
  } {
    const files: Array<{ fileName: string; content: string }> = [];
    if (!this.traceability || !this.fullGraph)
      return { matrixNames: [], files };

    const matrices =
      this.traceability.configLoader?.getConfig()?.matrices || [];
    const matrixNames =
      matrices.length > 0
        ? matrices.map((m: any) => m.name)
        : this.generateDefaultMatrixNames(this.fullGraph!.getAllRoles());

    const generator = new MatrixGenerator(
      this.fullGraph!,
      this.traceability.configLoader,
      {
        linkResolver: new LinkResolver({
          relativePathPrefix,
          siteRootPath,
          indexify: htmlStyle !== "default",
          partialTargets: this.partialPageMap,
        }),
      },
    );
    for (const matrixName of matrixNames) {
      for (const format of this.config.matrixFormats) {
        try {
          const matrix = generator.generateMatrix(matrixName);
          let content: string;
          if (format === "html") {
            content = generator.exportToHTML(matrix);
          } else if (format === "json") {
            content = JSON.stringify(matrix, null, 2);
          } else {
            content = generator.exportToCSV(matrix);
          }
          const safeName = matrixName
            .replace(/[^a-zA-Z0-9-]/g, "-")
            .toLowerCase();
          files.push({ fileName: `matrix-${safeName}.${format}`, content });
        } catch (error: any) {
          this.logger.warn(
            `Failed to generate matrix ${matrixName} (${format}): ${error.message}`,
          );
        }
      }
    }

    return { matrixNames, files };
  }

  private generateTraceabilityFiles(event: any): void {
    if (!this.traceability || !this.fullGraph) {
      this.logger.warn(
        "Traceability extension not initialized, skipping file generation",
      );
      return;
    }
    try {
      const outputDir =
        event.playbook?.output?.dir || event.playbook?.dir || "_site";
      const traceabilityDir = join(outputDir, this.config.outputDir);
      this.logger.info(`Writing traceability files to ${traceabilityDir}`);
      mkdirSync(traceabilityDir, { recursive: true });
      if (this.fullGraph!.getAllItems().length === 0) {
        this.logger.warn(
          "No traceable items found. Skipping matrix generation.",
        );
        return;
      }

      const { matrixNames, files } = this.generateMatrixFiles(
        event.playbook?.urls?.html_style,
        "../../",
        "../",
      );
      if (this.config.generateMatrices) {
        for (const { fileName, content } of files) {
          writeFileSync(join(traceabilityDir, fileName), content, "utf8");
          this.logger.info(`Generated ${fileName}`);
        }
        this.generateCoverageReport(traceabilityDir);
      }

      if (this.config.generateOverview) {
        writeFileSync(
          join(traceabilityDir, "overview.html"),
          this.generateOverviewContent(),
          "utf8",
        );
        this.logger.info("Generated overview.html");
      }
      const indexContent = this.generateIndexContent(matrixNames);
      writeFileSync(join(traceabilityDir, "index.html"), indexContent, "utf8");
      this.logger.info("Generated index.html");
      this.logger.info(
        `Traceability files written to ${this.config.outputDir}/`,
      );
    } catch (error: any) {
      this.logger.error(
        `Error generating traceability pages: ${error.message}`,
      );
    }
  }

  private generateDefaultMatrixNames(roles: string[]): string[] {
    if (!this.traceability) return ["default"];
    const matrices: string[] = [];
    const roleList = Array.from(new Set(roles));
    if (roleList.includes("requirement")) {
      if (roleList.includes("implementation"))
        matrices.push("requirements-implementations");
      if (roleList.includes("test")) matrices.push("requirements-tests");
      if (roleList.includes("design")) matrices.push("requirements-design");
    }
    if (matrices.length === 0 && roleList.length > 0) {
      matrices.push("all-items");
    }
    return matrices.length > 0 ? matrices : ["default"];
  }

  private generateCoverageReport(traceabilityDir: string): void {
    if (!this.traceability || !this.fullGraph) {
      this.logger.warn(
        "Traceability extension not initialized, skipping coverage report",
      );
      return;
    }
    try {
      const stats = this.fullGraph!.getRoleStatistics();
      const generator = new MatrixGenerator(
        this.fullGraph!,
        this.traceability.configLoader,
      );
      const coverage = generator.getCoverageReport();
      const coverageContent = this.formatCoverageReport(stats, coverage);
      writeFileSync(
        join(traceabilityDir, "coverage.html"),
        coverageContent,
        "utf8",
      );
      this.logger.info("Generated coverage.html");
    } catch (error: any) {
      this.logger.warn(`Failed to generate coverage report: ${error.message}`);
    }
  }

  private formatCoverageReport(
    stats: Record<string, number>,
    _coverage: Record<string, any>,
  ): string {
    const total = Object.values(stats).reduce((sum, count) => sum + count, 0);
    const coverageCards = Object.entries(stats)
      .map(([role, count]) => {
        const percentage = total > 0 ? ((count / total) * 100).toFixed(1) : "0";
        const percentNum = parseFloat(percentage);
        const color =
          percentNum >= 80
            ? "#28a745"
            : percentNum >= 50
              ? "#ffc107"
              : "#dc3545";
        return `
        <div class="coverage-card">
          <h3>${role}</h3>
          <div class="metric-value" style="color: ${color}">${count}</div>
          <div class="progress-bar"><div class="progress-fill" style="width: ${percentage}%; background: ${color}"></div></div>
          <div class="metric-label">${percentage}% of ${total} items</div>
        </div>
      `;
      })
      .join("\n");

    const rows = Object.entries(stats)
      .map(([role, count]) => {
        const percentage = total > 0 ? ((count / total) * 100).toFixed(1) : 0;
        return `<tr><td>${role}</td><td>${count}</td><td>${percentage}%</td></tr>`;
      })
      .join("\n");

    return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Traceability Coverage Report</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 20px; background: #f5f5f5; }
    .container { max-width: 1200px; margin: 0 auto; }
    header { background: linear-gradient(135deg, #007bff, #0056b3); color: white; padding: 30px 0; margin-bottom: 30px; }
    header h1 { margin: 0; font-size: 2rem; }
    .coverage-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 20px; margin-bottom: 30px; }
    .coverage-card { background: white; padding: 25px; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
    .metric-value { font-size: 2.5rem; font-weight: bold; margin: 10px 0; }
    .progress-bar { height: 8px; background: #e9ecef; border-radius: 4px; margin: 15px 0; overflow: hidden; }
    .progress-fill { height: 100%; border-radius: 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 15px; }
    th, td { padding: 10px; text-align: left; border-bottom: 1px solid #eee; }
    th { background: #f8f9fa; font-weight: 600; }
    footer { text-align: center; padding: 20px; color: #666; }
  </style>
</head>
<body>
  <header><div class="container"><h1>Traceability Coverage Report</h1></div></header>
  <div class="container">
    <h2>Items by Role</h2>
    <div class="coverage-grid">${coverageCards}</div>
    <h2>Summary</h2>
    <p>Total: <strong>${total}</strong> items</p>
    <table><thead><tr><th>Role</th><th>Count</th><th>Percentage</th></tr></thead><tbody>${rows}</tbody></table>
    <footer><p>Antora Requirements Traceability Extension</p></footer>
  </div>
</body>
</html>
    `;
  }

  private stripSupersededBlocks(content: string): string {
    if (!this.traceability) return content;
    const graph = this.traceability.graph;
    const verbatimRanges = this.findVerbatimRanges(content);
    return content.replace(
      /^\[(?:\.[A-Za-z0-9_-]+)*#([A-Za-z0-9_-]+),\s*item,[^\]]*\]\n(--|====)\n[\s\S]*?\n\2\n?/gm,
      (match: string, id: string, _delimiter: string, offset: number) =>
        !this.isInsideRange(offset, verbatimRanges) && graph.isSuperseded(id)
          ? ""
          : match,
    );
  }

  private generateOverviewContent(relativePathPrefix = "../../"): string {
    if (!this.fullGraph) return "";
    const graph = this.fullGraph;
    const esc = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const linkResolver = new LinkResolver({
      relativePathPrefix,
      indexify: true,
    });
    const itemLink = (item: Item | undefined, label: string): string => {
      if (!item?.sourceFile) return esc(label);
      return `<a href="${esc(linkResolver.generateItemLink(item))}">${esc(label)}</a>`;
    };

    const all = graph.getAllItems();
    const superseded = graph.getSupersededItems();
    const supersededIds = new Set(superseded.map((i) => i.id));
    const activeCount = all.length - supersededIds.size;
    const roles = graph.getAllRoles().sort();

    const roleRows = roles
      .map((role) => {
        const roleAll = all.filter((i) => i.role === role);
        const roleSup = superseded.filter((i) => i.role === role).length;
        return `<tr><td>${esc(role)}</td><td>${roleAll.length}</td><td>${
          roleAll.length - roleSup
        }</td><td>${roleSup}</td></tr>`;
      })
      .join("\n");

    const supersededRows = superseded
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(
        (item) =>
          `<tr><td>${itemLink(item, item.id)}</td><td>${esc(item.title)}</td></tr>`,
      )
      .join("\n");

    const danglingRows = graph
      .getDanglingReferences()
      .map((rel) => {
        const source = graph.getItem(rel.fromId);
        return `<tr><td>${itemLink(source, rel.fromId)}</td><td>${esc(rel.type)}</td><td>${esc(rel.targetId)}</td></tr>`;
      })
      .join("\n");

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Traceability Overview</title>
<style>
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 20px; background: #f5f5f5; }
.container { max-width: 1000px; margin: 0 auto; }
h1, h2 { color: #333; }
.card { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); margin-bottom: 20px; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; padding: 8px; border-bottom: 1px solid #eee; }
</style>
</head>
<body>
<div class="container">
<h1>Traceability Overview</h1>
<div class="card"><h2>Totals</h2><table><tr><th>Managed</th><th>Active</th><th>Superseded</th></tr><tr><td>${all.length}</td><td>${activeCount}</td><td>${supersededIds.size}</td></tr></table></div>
<div class="card"><h2>Per-role statistics</h2><table><tr><th>Role</th><th>Total</th><th>Active</th><th>Superseded</th></tr>${roleRows}</table></div>
<div class="card"><h2>Superseded items</h2><table><tr><th>ID</th><th>Title</th></tr>${supersededRows}</table></div>
<div class="card"><h2>Dangling references</h2><table><tr><th>Source</th><th>Relation</th><th>Missing target</th></tr>${danglingRows}</table></div>
</div>
</body>
</html>`;
  }

  private generateIndexContent(matrixNames: string[]): string {
    const formats = this.config.matrixFormats;
    const overviewLink = this.config.generateOverview
      ? `<li><a href="overview.html">Traceability Overview</a></li>`
      : "";
    const links = matrixNames
      .flatMap((name) => {
        const safeName = name.replace(/[^a-zA-Z0-9-]/g, "-").toLowerCase();
        const displayName = name.replace(/-/g, " ");
        return formats.map(
          (f) =>
            `<li><a href="matrix-${safeName}.${f}">${displayName} (${f.toUpperCase()})</a></li>`,
        );
      })
      .join("\n");

    return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Requirements Traceability</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 20px; background: #f5f5f5; }
    .container { max-width: 1200px; margin: 0 auto; }
    header { background: linear-gradient(135deg, #007bff, #0056b3); color: white; padding: 30px 0; margin-bottom: 30px; }
    header h1 { margin: 0; font-size: 2rem; }
    .card { background: white; padding: 25px; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); margin-bottom: 20px; }
    .card ul { list-style: none; padding: 0; margin: 0; }
    .card li { padding: 10px 0; border-bottom: 1px solid #eee; }
    .card li:last-child { border-bottom: none; }
    .card a { color: #007bff; text-decoration: none; display: block; }
    footer { text-align: center; padding: 20px; color: #666; }
  </style>
</head>
<body>
  <header><div class="container"><h1>Requirements Traceability</h1></div></header>
  <div class="container">
    <div class="card"><h2>Traceability Artifacts</h2><p>Browse traceability matrices and reports:</p><ul>${overviewLink}${links}</ul></div>
    <footer><p>Antora Requirements Traceability Extension</p></footer>
  </div>
</body>
</html>
    `;
  }

  private registerNavigationEnhancer(): void {
    if (!this.config.includeInNavigation) return;
    this.context.on("navigationBuilt", (event: NavigationBuiltEvent) => {
      const groups = new Map<
        string,
        {
          component: string;
          version: string;
          matrices: Map<string, { url: string; module?: string }>;
        }
      >();
      for (const file of event.contentCatalog.findBy({
        family: "attachment",
      })) {
        const { component, version, relative, module } = file.src;
        const url = file.pub?.url;
        if (
          !url ||
          !relative.startsWith("traceability/matrix-") ||
          !relative.endsWith(".html")
        ) {
          continue;
        }
        const key = `${version}@${component}`;
        let group = groups.get(key);
        if (!group) {
          group = { component, version, matrices: new Map() };
          groups.set(key, group);
        }
        const existing = group.matrices.get(relative);
        if (!existing || (module === "ROOT" && existing.module !== "ROOT")) {
          group.matrices.set(relative, { url, module });
        }
      }

      const labels = new Map<string, string>();
      for (const matrix of this.traceability?.getMatrixDefinitions() ?? []) {
        if (typeof matrix.name !== "string") continue;
        const safeName = matrix.name
          .replace(/[^a-zA-Z0-9-]/g, "-")
          .toLowerCase();
        labels.set(
          `traceability/matrix-${safeName}.html`,
          typeof matrix.description === "string" && matrix.description
            ? matrix.description
            : matrix.name.replace(/-/g, " "),
        );
      }

      const findEntry = (
        entries: NavigationEntry[],
        predicate: (entry: NavigationEntry) => boolean,
      ): NavigationEntry | undefined => {
        for (const entry of entries) {
          if (predicate(entry)) return entry;
          const nested = findEntry(entry.items ?? [], predicate);
          if (nested) return nested;
        }
        return undefined;
      };

      for (const { component, version, matrices } of groups.values()) {
        const entries =
          event.navigationCatalog.getNavigation(component, version) ?? [];
        const missing = [...matrices].filter(
          ([relative, matrix]) =>
            !findEntry(entries, (entry) => {
              const href = entry.url?.split(/[?#]/, 1)[0] ?? "";
              return (
                entry.url === matrix.url ||
                href.endsWith(`_attachments/${relative}`)
              );
            }),
        );
        if (!missing.length) continue;

        const items: NavigationEntry[] = missing.map(([relative, matrix]) => {
          const slug = relative
            .slice("traceability/matrix-".length, -".html".length)
            .replace(/-/g, " ");
          const label = labels.get(relative) ?? slug;
          return {
            content: label.charAt(0).toUpperCase() + label.slice(1),
            url: matrix.url,
            urlType: "internal",
          };
        });
        const section = findEntry(
          entries,
          (entry) => entry.content?.trim().toLowerCase() === "traceability",
        );
        if (section) {
          (section.items ??= []).push(...items);
        } else {
          const root = [...entries].reverse().find((entry) => entry.root);
          const traceability: NavigationEntry = {
            content: "Traceability",
            items,
          };
          if (root) {
            (root.items ??= []).push(traceability);
          } else {
            entries.push({
              root: true,
              order:
                entries.reduce(
                  (max, entry) => Math.max(max, entry.order ?? -1),
                  -1,
                ) + 1,
              items: [traceability],
            });
          }
        }
        event.navigationCatalog.addNavigation(component, version, entries);
      }
    });
  }

  getTraceabilityExtension() {
    if (!this.traceability) {
      throw new Error("Traceability extension not initialized");
    }
    return this.traceability;
  }
}

/**
 * Add a CSS role class to an item block header (`[.tracer#ID, item, ...]`).
 * No-op when the class is already present, so repeated passes stay idempotent
 * and an author-written class is left untouched. Headers without a leading
 * role list and without an anchor are returned unchanged.
 */
function addRoleClassToHeader(header: string, className: string): string {
  const idMatch = header.match(/^\[(?:\.[A-Za-z0-9_-]+)*#/);
  if (!idMatch) return header;
  const open = idMatch[0];
  const rolePrefix = open.slice(1, -1); // ".tracer.status-draft"
  if (rolePrefix.split(".").includes(className)) return header;
  return `[${rolePrefix}.${className}${header.slice(open.length - 1)}`;
}

function register(
  context: AntoraExtensionContext,
  antoraConfig?: { config?: Partial<AntoraTraceabilityConfig> },
): void {
  new AntoraTraceabilityExtension(context, antoraConfig);
}

function createAntoraExtension(
  context: AntoraExtensionContext,
  antoraConfig?: { config?: Partial<AntoraTraceabilityConfig> },
): AntoraTraceabilityExtension {
  return new AntoraTraceabilityExtension(context, antoraConfig);
}

export { createAntoraExtension, register };
export default { register };
