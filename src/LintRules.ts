/**
 * Authoring lint catalogue.
 *
 * `validate` reports what makes the graph illegal — dangling references,
 * invalid relations, duplicate IDs, cycles, unmet workflow gates. Everything
 * here is legal but probably unintended, and is the only place it gets
 * reported.
 *
 * A rule is data: a name, a severity, the scope it reads, and a `check` over
 * {@link LintContext}. A rule returns findings without rule/severity fields —
 * {@link lintGraph} stamps those — so a rule body carries only its message and
 * location.
 */

import { readFileSync } from "node:fs";
import type { ConfigLoader } from "./config/TraceabilityConfig.js";
import {
  findIncluders,
  findItemDefiningPartials,
  type PartialScanFile,
} from "./PartialIncluders.js";
import type { TraceabilityGraph } from "./TraceabilityGraph.js";

/** Severity of one finding. Lint exits non-zero only above a configured bar. */
export type LintSeverity = "error" | "warning" | "info";

/** What a rule needs to decide: the graph, the configuration, and the source. */
export interface LintContext {
  graph: TraceabilityGraph;
  configLoader?: ConfigLoader;
  /**
   * The file set the graph was built from, for rules that read source text the
   * graph does not carry (e.g. `include::` directives). Absent for a
   * `--snapshot` run, which has no filesystem; a `source`-scoped rule is then
   * skipped rather than reporting every input as absent.
   */
  files?: readonly PartialScanFile[];
}

/** One reported condition, before its rule identity is stamped on. */
export interface LintFinding {
  message: string;
  file?: string;
  line?: number;
}

/** One reported condition, as printed or serialized. */
export interface Finding extends LintFinding {
  /** Stable rule name, e.g. `relation-type-casing`. */
  rule: string;
  severity: LintSeverity;
}

/**
 * Which inputs a rule reads. Used only to decide whether it can run: `config`
 * and `both` need a configuration, `source` needs the file set.
 */
export type LintScope = "graph" | "config" | "both" | "source";

export interface LintRule {
  name: string;
  severity: LintSeverity;
  scope: LintScope;
  check(context: LintContext): LintFinding[];
}

/** `<PREFIX>-<digits>` — the one shape `next-id` and the seed exporter read. */
const ALLOCATABLE_ID = /^(.*)-(\d+)$/;

// ============================================================================
// Graph-only rules
// ============================================================================

const paddingDrift: LintRule = {
  name: "id-padding-drift",
  severity: "warning",
  scope: "graph",
  check({ graph }) {
    // One scope, one padding convention: `REQ-7` beside `REQ-007` sorts apart
    // and makes the allocator's next value ambiguous to a reader.
    const byPrefix = new Map<string, Map<number, string[]>>();
    for (const item of graph.getAllItems()) {
      const match = ALLOCATABLE_ID.exec(item.id);
      if (!match) continue;
      const [, prefix, digits] = match;
      const widths = byPrefix.get(prefix) ?? new Map<number, string[]>();
      byPrefix.set(prefix, widths);
      const ids = widths.get(digits.length) ?? [];
      ids.push(item.id);
      widths.set(digits.length, ids);
    }

    const findings: LintFinding[] = [];
    for (const [prefix, widths] of byPrefix) {
      if (widths.size < 2) continue;
      const groups = [...widths.entries()]
        .sort(([a], [b]) => a - b)
        .map(([width, ids]) => `${width}-digit (${ids.join(", ")})`);
      findings.push({
        message: `ID prefix '${prefix}' is written with inconsistent zero-padding: ${groups.join("; ")}.`,
      });
    }
    return findings;
  },
};

const relationTypeCasing: LintRule = {
  name: "relation-type-casing",
  severity: "warning",
  scope: "graph",
  check({ graph }) {
    // `addresses` and `Addresses` are the same relation to a human and two
    // edges to the graph's duplicate detection.
    const spellings = new Map<string, Set<string>>();
    for (const rel of graph.getAllRelationships()) {
      const key = rel.type.toLowerCase().replace(/[^a-z0-9]/g, "");
      const variants = spellings.get(key) ?? new Set<string>();
      variants.add(rel.type);
      spellings.set(key, variants);
    }

    const findings: LintFinding[] = [];
    for (const variants of spellings.values()) {
      if (variants.size < 2) continue;
      findings.push({
        message: `Relation type is authored with different casing: ${[
          ...variants,
        ]
          .sort()
          .map((v) => `'${v}'`)
          .join(", ")}. Each spelling is a distinct edge.`,
      });
    }
    return findings;
  },
};

const statusOutsideWorkflow: LintRule = {
  name: "status-outside-workflow",
  severity: "warning",
  scope: "both",
  check({ graph, configLoader }) {
    const findings: LintFinding[] = [];
    for (const item of graph.getAllItems()) {
      if (!item.status) continue;
      const states = configLoader?.getWorkflowStates(item.role);
      // No declared lifecycle means nothing to contradict.
      if (!states || states.size === 0) continue;
      if (states.has(item.status.toLowerCase())) continue;
      findings.push({
        message: `Item '${item.id}' (role: ${item.role}) has status '${item.status}', which is not among its role's workflow states: ${[...states].join(", ")}.`,
        file: item.sourceFile,
        line: item.sourceLine,
      });
    }
    return findings;
  },
};

// ============================================================================
// Config-only rules
// ============================================================================

const undeclaredCoverageRelation: LintRule = {
  name: "coverage-relation-undeclared",
  severity: "error",
  scope: "config",
  check({ configLoader }) {
    const declared = configLoader?.getDeclaredRelationTypes();
    if (!declared) return [];
    const findings: LintFinding[] = [];
    for (const matrix of configLoader?.getMatrices() ?? []) {
      for (const [columnRole, relations] of Object.entries(
        matrix.coverageRelations ?? {},
      )) {
        for (const relation of relations) {
          if (declared.has(relation) || declared.has(relation.toLowerCase())) {
            continue;
          }
          findings.push({
            message: `Matrix '${matrix.name}' counts coverage for column role '${columnRole}' by relation '${relation}', which the 'relations' block never declares, so it can never match.`,
          });
        }
      }
    }
    return findings;
  },
};

const undeclaredLabel: LintRule = {
  name: "label-undeclared-relation",
  severity: "warning",
  scope: "config",
  check({ configLoader }) {
    const declared = configLoader?.getDeclaredRelationTypes();
    const labels = configLoader?.getConfig().labels;
    if (!declared || !labels) return [];
    return Object.keys(labels)
      .filter((key) => !declared.has(key) && !declared.has(key.toLowerCase()))
      .map((key) => ({
        message: `Label '${labels[key]}' is keyed by relation '${key}', which the 'relations' block never declares.`,
      }));
  },
};

const missingGuidancePage: LintRule = {
  name: "role-guidance-page-missing",
  severity: "error",
  scope: "config",
  // The build skips a missing guidance page silently, and `role-guidance`
  // prints the path without checking it.
  check({ configLoader }) {
    const guidance = configLoader?.getConfig().roleGuidance;
    if (!guidance) return [];
    const findings: LintFinding[] = [];
    for (const [role, entry] of Object.entries(guidance)) {
      if (!entry.page) continue;
      try {
        readFileSync(entry.page);
      } catch {
        findings.push({
          message: `Role '${role}' declares guidance page '${entry.page}', which does not exist.`,
        });
      }
    }
    return findings;
  },
};

const unreachableValidationStatus: LintRule = {
  name: "validation-status-unreachable",
  severity: "warning",
  scope: "config",
  check({ configLoader }) {
    const validation = configLoader?.getConfig().validation;
    if (!validation) return [];
    const findings: LintFinding[] = [];
    for (const [role, statuses] of Object.entries(validation)) {
      const states = configLoader?.getWorkflowStates(role);
      if (!states || states.size === 0) continue;
      for (const status of Object.keys(statuses)) {
        if (states.has(status.toLowerCase())) continue;
        findings.push({
          message: `Validation rule '${role}.${status}' gates a status absent from that role's workflow states (${[...states].join(", ")}), so it can never apply.`,
        });
      }
    }
    return findings;
  },
};

const emptyMatrixRows: LintRule = {
  name: "matrix-row-role-empty",
  severity: "warning",
  scope: "both",
  check({ graph, configLoader }) {
    return (configLoader?.getMatrices() ?? [])
      .filter((matrix) => graph.getCurrentItemsByRole(matrix.rows).length === 0)
      .map((matrix) => ({
        message: `Matrix '${matrix.name}' uses role '${matrix.rows}' for its rows, but the graph has no item of that role, so it renders empty.`,
      }));
  },
};

// ============================================================================
// Graph + config
// ============================================================================

const prefixMismatch: LintRule = {
  name: "id-prefix-mismatch",
  severity: "warning",
  scope: "both",
  check({ graph, configLoader }) {
    const guidance = configLoader?.getConfig().roleGuidance;
    if (!guidance) return [];
    const findings: LintFinding[] = [];
    for (const item of graph.getAllItems()) {
      const expected = guidance[item.role.toLowerCase()]?.idPrefix;
      if (!expected || item.id.startsWith(`${expected}-`)) continue;
      findings.push({
        message: `Item '${item.id}' has role '${item.role}', whose configured ID prefix is '${expected}-'.`,
        file: item.sourceFile,
        line: item.sourceLine,
      });
    }
    return findings;
  },
};

const deadEndRole: LintRule = {
  name: "role-no-relations",
  severity: "warning",
  scope: "both",
  // A role no `relations` entry names as a source or a target can carry no
  // functional edge, so every item of that role is unreachable by
  // traceability. Legal, and no other surface reports the declaration.
  // Implicit supersession does not count: it records history, not a functional
  // relationship, so a role reachable only through it is still a dead end.
  check({ configLoader }) {
    const config = configLoader?.getConfig();
    const relations = config?.relations;
    if (!config || !relations) return [];

    const connected = new Set<string>();
    for (const [source, targets] of Object.entries(relations)) {
      connected.add(source.toLowerCase());
      for (const target of Object.keys(targets)) {
        connected.add(target.toLowerCase());
      }
    }

    return config.roles
      .filter((role) => !connected.has(role.toLowerCase()))
      .map((role) => ({
        message: `Role '${role}' is declared but no 'relations' entry names it as a source or a target, so no item of that role can carry a functional relationship (supersession alone does not count).`,
      }));
  },
};

const unusedRelationType: LintRule = {
  name: "relation-type-unused",
  severity: "info",
  scope: "both",
  // A declared type the graph never authors is either dead configuration or a
  // modelling gap. Compares declared *primaries* (with their reverses) against
  // the stored edges; an auto-derived reverse name is not a declaration.
  check({ graph, configLoader }) {
    const config = configLoader?.getConfig();
    const relations = config?.relations;
    if (!config || !relations) return [];

    // Declared primaries, keyed by lowercased spelling, with the reverse that
    // exercises each.
    const declared = new Map<string, { type: string; reverse: string }>();
    for (const targets of Object.values(relations)) {
      for (const typeMap of Object.values(targets)) {
        for (const [primary, def] of Object.entries(typeMap)) {
          declared.set(primary.toLowerCase(), {
            type: primary,
            reverse: (def.reverse ?? "").toLowerCase(),
          });
        }
      }
    }

    const stored = new Set(
      graph.getAllRelationships().map((rel) => rel.type.toLowerCase()),
    );

    const findings: LintFinding[] = [];
    for (const [key, { type, reverse }] of declared) {
      if (stored.has(key)) continue;
      if (reverse && stored.has(reverse)) continue;
      findings.push({
        message: `Relation type '${type}' is declared in 'relations' but no item authors it, so the declaration is never exercised.`,
      });
    }
    return findings;
  },
};

// ============================================================================
// Source-only rules
// ============================================================================

const multiplePartialIncluders: LintRule = {
  name: "multiple-partial-includers",
  severity: "warning",
  scope: "source",
  check({ files }) {
    if (!files || files.length === 0) return [];
    const definers = findItemDefiningPartials(files);
    if (definers.size === 0) return [];
    const includers = findIncluders(files);

    const findings: LintFinding[] = [];
    for (const [key, partial] of definers) {
      const pages = includers.get(key) ?? [];
      if (pages.length < 2) continue;
      const list = pages.map((p) => p.path).join(", ");
      findings.push({
        file: partial.path,
        message:
          `Partial '${partial.path}' defines ${partial.ids.length} item(s) ` +
          `(${partial.ids.join(", ")}) and is included by ${pages.length} pages: ${list}. ` +
          "The items are registered once but rendered on every including page, and links " +
          "resolve to the first including page in catalog order. Include it from exactly " +
          `one page and embed the item elsewhere.`,
      });
    }
    return findings;
  },
};

// ============================================================================
// Catalogue
// ============================================================================

/** Every rule, in reporting order. */
export const LINT_RULES: readonly LintRule[] = [
  paddingDrift,
  relationTypeCasing,
  statusOutsideWorkflow,
  undeclaredCoverageRelation,
  undeclaredLabel,
  missingGuidancePage,
  unreachableValidationStatus,
  emptyMatrixRows,
  deadEndRole,
  unusedRelationType,
  prefixMismatch,
  multiplePartialIncluders,
];

/**
 * Run the catalogue. A rule whose scope needs a configuration runs only when
 * one is loaded; a `source` rule runs only when the file set is present; a
 * snapshot has no filesystem, so the guidance-page check is skipped rather than
 * reporting every page as missing.
 */
export function lintGraph(context: LintContext): Finding[] {
  const findings: Finding[] = [];
  for (const rule of LINT_RULES) {
    if (rule.scope === "source") {
      if (!context.files) continue;
    } else if (rule.scope !== "graph" && !context.configLoader) {
      continue;
    }
    for (const found of rule.check(context)) {
      findings.push({
        rule: rule.name,
        severity: rule.severity,
        ...found,
      });
    }
  }
  return findings;
}
