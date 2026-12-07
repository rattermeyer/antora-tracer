/**
 * Tests for the authoring lint catalogue (openspec change
 * `authoring-lint-command`).
 *
 * Each rule is checked against a fixture graph and configuration that makes it
 * fire, plus the negative case that it stays quiet on a clean one. Two rules
 * were removed after running them on the project's own site: the matrix
 * coverage rule reported what the matrix already renders, and the supersession
 * status rule contradicted ADR-0009 (a predecessor's status is deliberately
 * derived, never authored).
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { ConfigLoader } from "../src/config/TraceabilityConfig.js";
import { type Finding, LINT_RULES, lintGraph } from "../src/LintRules.js";
import { TraceabilityGraph } from "../src/TraceabilityGraph.js";
import type { Item, ItemRelationship } from "../src/types.js";

function item(id: string, role: string, extra: Partial<Item> = {}): Item {
  return {
    id,
    role,
    title: id,
    attributes: {},
    sourceFile: "test.adoc",
    sourceLine: 1,
    ...extra,
  };
}

function rel(fromId: string, targetId: string, type: string): ItemRelationship {
  return { id: `${fromId}-${type}-${targetId}`, fromId, targetId, type };
}

/** Load a config from a temp YAML string; the caller removes the directory. */
function configFrom(yaml: string): {
  loader: ConfigLoader;
  dir: string;
} {
  const dir = mkdtempSync(join(tmpdir(), "lint-config-"));
  const path = join(dir, "traceability.yml");
  writeFileSync(path, yaml);
  const loader = new ConfigLoader();
  loader.load(path);
  return { loader, dir };
}

function rules(findings: Finding[]): string[] {
  return findings.map((f) => f.rule);
}

describe("authoring lint catalogue", () => {
  describe("id-padding-drift", () => {
    it("reports one prefix written with two widths", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(item("REQ-7", "requirement"));
      graph.addItem(item("REQ-007", "requirement"));

      expect(rules(lintGraph({ graph }))).to.include("id-padding-drift");
    });

    it("stays quiet when every ID shares a width", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(item("REQ-007", "requirement"));
      graph.addItem(item("REQ-008", "requirement"));

      expect(rules(lintGraph({ graph }))).to.not.include("id-padding-drift");
    });
  });

  describe("relation-type-casing", () => {
    it("reports the same relation authored in two casings", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(item("ARC-001", "design"));
      graph.addItem(item("REQ-001", "requirement"));
      graph.addItem(item("REQ-002", "requirement"));
      graph.addRelationship(rel("ARC-001", "REQ-001", "addresses"));
      graph.addRelationship(rel("REQ-001", "REQ-002", "Addresses"));

      expect(rules(lintGraph({ graph }))).to.include("relation-type-casing");
    });

    it("stays quiet for one spelling", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(item("ARC-001", "design"));
      graph.addItem(item("REQ-001", "requirement"));
      graph.addItem(item("REQ-002", "requirement"));
      graph.addRelationship(rel("ARC-001", "REQ-001", "addresses"));
      graph.addRelationship(rel("REQ-001", "REQ-002", "addresses"));

      expect(rules(lintGraph({ graph }))).to.not.include(
        "relation-type-casing",
      );
    });
  });

  describe("status-outside-workflow", () => {
    it("reports a misspelled status against the role's declared states", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [requirement]",
          "relations: {}",
          "workflow:",
          "  requirement:",
          "    states: [draft, approved]",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("REQ-001", "requirement", { status: "aproved" }));

        const found = lintGraph({ graph, configLoader: loader });
        const hit = found.find((f) => f.rule === "status-outside-workflow");
        expect(hit, "expected one status finding").to.exist;
        expect(hit!.message).to.include("aproved");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("stays quiet for a declared state and for a role with no workflow", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [requirement, design]",
          "relations: {}",
          "workflow:",
          "  requirement:",
          "    states: [draft, approved]",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("REQ-001", "requirement", { status: "approved" }));
        graph.addItem(item("ARC-001", "design", { status: "anything" }));

        expect(
          rules(lintGraph({ graph, configLoader: loader })),
        ).to.not.include("status-outside-workflow");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("coverage-relation-undeclared", () => {
    it("reports a coverage relation the relations block never declares", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [requirement, design]",
          "relations:",
          "  design:",
          "    requirement:",
          "      addresses:",
          "        reverse: addressed_by",
          "matrices:",
          "  - name: m",
          "    rows: requirement",
          "    columns: [design]",
          "    coverageRelations:",
          "      design: [addressess]",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("REQ-001", "requirement"));
        graph.addItem(item("ARC-001", "design"));

        const found = lintGraph({ graph, configLoader: loader });
        const hit = found.find(
          (f) => f.rule === "coverage-relation-undeclared",
        );
        expect(hit, "expected one coverage finding").to.exist;
        expect(hit!.severity).to.equal("error");
        expect(hit!.message).to.include("addressess");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("stays quiet for a declared relation, including its reverse", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [requirement, design]",
          "relations:",
          "  design:",
          "    requirement:",
          "      addresses:",
          "        reverse: addressed_by",
          "matrices:",
          "  - name: m",
          "    rows: requirement",
          "    columns: [design]",
          "    coverageRelations:",
          "      design: [addressed_by]",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("REQ-001", "requirement"));
        graph.addItem(item("ARC-001", "design"));

        expect(
          rules(lintGraph({ graph, configLoader: loader })),
        ).to.not.include("coverage-relation-undeclared");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("label-undeclared-relation", () => {
    it("reports a label keyed by a misspelled relation", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [requirement, design]",
          "relations:",
          "  design:",
          "    requirement:",
          "      addresses:",
          "        reverse: addressed_by",
          "labels:",
          "  addreses: Addresses",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("REQ-001", "requirement"));

        const hit = lintGraph({ graph, configLoader: loader }).find(
          (f) => f.rule === "label-undeclared-relation",
        );
        expect(hit, "expected one label finding").to.exist;
        expect(hit!.message).to.include("addreses");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("role-guidance-page-missing", () => {
    it("reports a guidance page that is not on disk", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [requirement]",
          "relations: {}",
          "roleGuidance:",
          "  requirement:",
          "    page: absent.adoc",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("REQ-001", "requirement"));

        const hit = lintGraph({ graph, configLoader: loader }).find(
          (f) => f.rule === "role-guidance-page-missing",
        );
        expect(hit, "expected one guidance finding").to.exist;
        expect(hit!.severity).to.equal("error");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("stays quiet when the page exists", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [requirement]",
          "relations: {}",
          "roleGuidance:",
          "  requirement:",
          "    page: guidance.adoc",
        ].join("\n"),
      );
      try {
        mkdirSync(join(dir, "guidance"), { recursive: true });
        writeFileSync(join(dir, "guidance.adoc"), "= Guidance\n");
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("REQ-001", "requirement"));

        expect(
          rules(lintGraph({ graph, configLoader: loader })),
        ).to.not.include("role-guidance-page-missing");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("validation-status-unreachable", () => {
    it("reports a rule gating a status the workflow never declares", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [change, requirement]",
          "relations: {}",
          "workflow:",
          "  change:",
          "    states: [proposed, accepted]",
          "validation:",
          "  change:",
          "    verified:",
          "      requiresRoles: [requirement]",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);

        const hit = lintGraph({ graph, configLoader: loader }).find(
          (f) => f.rule === "validation-status-unreachable",
        );
        expect(hit, "expected one unreachable-status finding").to.exist;
        expect(hit!.message).to.include("verified");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("matrix-row-role-empty", () => {
    it("reports a matrix whose row role has no items", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [requirement, design, test]",
          "relations: {}",
          "matrices:",
          "  - name: m",
          "    rows: test",
          "    columns: [requirement]",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("REQ-001", "requirement"));

        const hit = lintGraph({ graph, configLoader: loader }).find(
          (f) => f.rule === "matrix-row-role-empty",
        );
        expect(hit, "expected one empty-matrix finding").to.exist;
        expect(hit!.message).to.include("test");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("id-prefix-mismatch", () => {
    it("reports an item whose ID contradicts its role's configured prefix", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [requirement, test]",
          "relations: {}",
          "roleGuidance:",
          "  test:",
          "    idPrefix: TST",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);
        // A test-role item carrying a requirement's prefix.
        graph.addItem(item("REQ-001", "test"));

        const hit = lintGraph({ graph, configLoader: loader }).find(
          (f) => f.rule === "id-prefix-mismatch",
        );
        expect(hit, "expected one prefix finding").to.exist;
        expect(hit!.message).to.include("TST-");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("stays quiet when the prefix matches", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [test]",
          "relations: {}",
          "roleGuidance:",
          "  test:",
          "    idPrefix: TST",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("TST-001", "test"));

        expect(
          rules(lintGraph({ graph, configLoader: loader })),
        ).to.not.include("id-prefix-mismatch");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("catalogue shape", () => {
    it("stamps every finding with its rule name and severity", () => {
      // A finding with no rule/severity would silently break the JSON contract
      // and the severity-based exit code.
      const graph = new TraceabilityGraph();
      graph.addItem(item("REQ-7", "requirement"));
      graph.addItem(item("REQ-007", "requirement"));

      const found = lintGraph({ graph });
      expect(found.length).to.be.greaterThan(0);
      const ruleNames = new Set(LINT_RULES.map((r) => r.name));
      for (const f of found) {
        expect(ruleNames.has(f.rule)).to.be.true;
        expect(f.severity).to.be.oneOf(["error", "warning", "info"]);
        expect(f.message).to.be.a("string").and.not.equal("");
      }
    });

    it("skips configuration-scoped rules when no config is loaded", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(item("REQ-001", "requirement"));

      // No config: no config-scoped rule may run, and none may throw.
      expect(lintGraph({ graph })).to.deep.equal([]);
    });
  });

  describe("multiple-partial-includers", () => {
    const partial = (path: string, content: string) => ({
      path,
      content,
      component: "test",
      module: "ROOT",
      version: "1.0",
    });
    const page = (path: string, content: string) =>
      partial(`modules/ROOT/pages/${path}`, content);

    const DEFINING = `[#ARC-005, item, role=design, title="Zero overhead"]\n--\nBody.\n--\n`;

    it("reports an item-defining partial included by two pages", () => {
      const files = [
        page("a.adoc", "include::partial$shared.adoc[]\n"),
        page("b.adoc", "include::partial$shared.adoc[]\n"),
        partial("modules/ROOT/partials/shared.adoc", DEFINING),
      ];

      const found = lintGraph({ graph: new TraceabilityGraph(), files });

      expect(rules(found)).to.include("multiple-partial-includers");
      const hit = found.find((f) => f.rule === "multiple-partial-includers")!;
      expect(hit.severity).to.equal("warning");
      expect(hit.message).to.include("ARC-005");
      expect(hit.message).to.include("a.adoc");
      expect(hit.message).to.include("b.adoc");
    });

    it("stays quiet with a single includer", () => {
      const files = [
        page("a.adoc", "include::partial$shared.adoc[]\n"),
        partial("modules/ROOT/partials/shared.adoc", DEFINING),
      ];
      expect(
        rules(lintGraph({ graph: new TraceabilityGraph(), files })),
      ).to.not.include("multiple-partial-includers");
    });

    it("stays quiet for a partial that declares no items", () => {
      const files = [
        page("a.adoc", "include::partial$plain.adoc[]\n"),
        page("b.adoc", "include::partial$plain.adoc[]\n"),
        partial("modules/ROOT/partials/plain.adoc", "Just prose.\n"),
      ];
      expect(
        rules(lintGraph({ graph: new TraceabilityGraph(), files })),
      ).to.not.include("multiple-partial-includers");
    });

    it("does not count an include shown inside a code fence", () => {
      const files = [
        page(
          "how-to.adoc",
          "[source,asciidoc]\n----\ninclude::partial$shared.adoc[]\n----\n",
        ),
        page("real.adoc", "include::partial$shared.adoc[]\n"),
        partial("modules/ROOT/partials/shared.adoc", DEFINING),
      ];
      // Only one real includer (real.adoc); how-to.adoc merely documents it.
      expect(
        rules(lintGraph({ graph: new TraceabilityGraph(), files })),
      ).to.not.include("multiple-partial-includers");
    });

    it("does not run without a file set", () => {
      // A --snapshot run has no files; the rule must be skipped, not report.
      const graph = new TraceabilityGraph();
      graph.addItem(item("ARC-005", "design"));
      expect(rules(lintGraph({ graph }))).to.not.include(
        "multiple-partial-includers",
      );
    });

    it("does not count tracer:embed as an includer", () => {
      // Embedding shows the item elsewhere without including the partial; only a
      // real include:: registers a page, so the include-once pattern holds.
      const files = [
        page("a.adoc", "include::partial$shared.adoc[]\n"),
        page("b.adoc", "tracer:embed[ARC-005]\n"),
        page("c.adoc", "tracer:embed[ARC-005]\n"),
        partial("modules/ROOT/partials/shared.adoc", DEFINING),
      ];
      expect(
        rules(lintGraph({ graph: new TraceabilityGraph(), files })),
      ).to.not.include("multiple-partial-includers");
    });
  });

  describe("role-no-relations", () => {
    it("reports a declared role no relations entry names", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [requirement, constraint]",
          "relations:",
          "  requirement:",
          "    requirement:",
          "      refines:",
          "        reverse: refined_by",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("REQ-001", "requirement"));

        const found = lintGraph({ graph, configLoader: loader });
        const hits = found.filter((f) => f.rule === "role-no-relations");
        expect(hits).to.have.lengthOf(1);
        expect(hits[0]!.message).to.include("constraint");
        expect(hits[0]!.severity).to.equal("warning");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("stays quiet for a role named only as a target", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [requirement, targetonly]",
          "relations:",
          "  requirement:",
          "    targetonly:",
          "      refines:",
          "        reverse: refined_by",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("REQ-001", "requirement"));

        expect(
          rules(lintGraph({ graph, configLoader: loader })),
        ).to.not.include("role-no-relations");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("reports every role when no relations are declared", () => {
      const { loader, dir } = configFrom("roles: [requirement, design]\n");
      try {
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("REQ-001", "requirement"));

        const hits = lintGraph({ graph, configLoader: loader }).filter(
          (f) => f.rule === "role-no-relations",
        );
        expect(hits).to.have.lengthOf(2);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("relation-type-unused", () => {
    it("reports a declared type the graph never authors", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [requirement]",
          "relations:",
          "  requirement:",
          "    requirement:",
          "      refines:",
          "        reverse: refined_by",
          "      conflicts_with:",
          "        reverse: conflicts_with",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("REQ-001", "requirement"));
        graph.addItem(item("REQ-002", "requirement"));
        graph.addRelationship(rel("REQ-001", "REQ-002", "refines"));

        const hits = lintGraph({ graph, configLoader: loader }).filter(
          (f) => f.rule === "relation-type-unused",
        );
        expect(hits).to.have.lengthOf(1);
        expect(hits[0]!.message).to.include("conflicts_with");
        expect(hits[0]!.severity).to.equal("info");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("counts a type whose declared reverse is stored as used", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [requirement]",
          "relations:",
          "  requirement:",
          "    requirement:",
          "      refines:",
          "        reverse: refined_by",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("REQ-001", "requirement"));
        graph.addItem(item("REQ-002", "requirement"));
        // Author the reverse spelling directly; canonicalization may flip it,
        // but the rule must count either spelling as use.
        graph.addRelationship(rel("REQ-002", "REQ-001", "refined_by"));

        expect(
          rules(lintGraph({ graph, configLoader: loader })),
        ).to.not.include("relation-type-unused");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("does not report an auto-derived reverse name as an unused declaration", () => {
      const { loader, dir } = configFrom(
        [
          "roles: [design, requirement]",
          "relations:",
          "  design:",
          "    requirement:",
          "      addresses:",
          "        reverse: addressed_by",
        ].join("\n"),
      );
      try {
        const graph = new TraceabilityGraph(loader);
        graph.addItem(item("ARC-001", "design"));
        graph.addItem(item("REQ-001", "requirement"));
        graph.addRelationship(rel("ARC-001", "REQ-001", "addresses"));

        const hits = lintGraph({ graph, configLoader: loader }).filter(
          (f) => f.rule === "relation-type-unused",
        );
        expect(hits).to.deep.equal([]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });
});
