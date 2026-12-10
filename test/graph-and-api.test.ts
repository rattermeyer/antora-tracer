/**
 * Tests for Graph Query methods and API methods (Sections 4 & 5)
 *
 * Tests the TraceabilityGraph query methods (merge, findPath, impact analysis)
 * and RequirementsTraceabilityExtension API methods (processFiles, validate,
 * config access, lifecycle).
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { toConfigDot } from "../src/config/TraceabilityConfig.js";
import {
  ConfigLoader,
  RequirementsTraceabilityExtension,
} from "../src/index.js";
import { TraceabilityGraph } from "../src/TraceabilityGraph.js";

// ============================================================================
// Helpers
// ============================================================================

function createItem(id: string, role: string, title?: string): any {
  return {
    id,
    role,
    title: title || id,
    attributes: {},
    sourceFile: "test.adoc",
    sourceLine: 1,
  };
}

function createRel(
  id: string,
  fromId: string,
  targetId: string,
  type: string,
): any {
  return { id, fromId, targetId, type, sourceFile: "test.adoc" };
}

function processContent(
  extension: RequirementsTraceabilityExtension,
  content: string,
  file = "input.adoc",
) {
  extension.process(content, { sourceFile: file });
}

// ============================================================================
// Section 4: Graph Query Tests
// ============================================================================

describe("TraceabilityGraph - Extended Queries", () => {
  // 4.1
  describe("merge()", () => {
    it("should merge items from another graph", () => {
      const graphA = new TraceabilityGraph();
      graphA.addItem(createItem("REQ-001", "requirement", "Req 1"));
      graphA.addItem(createItem("DES-001", "design", "Design 1"));

      const graphB = new TraceabilityGraph();
      graphB.addItem(createItem("IMP-001", "implementation", "Impl 1"));

      graphA.merge(graphB);
      const items = graphA.getAllItems();
      expect(items).to.have.lengthOf(3);
      expect(graphA.getItem("IMP-001")).to.exist;
    });

    it("should merge relationships from another graph", () => {
      const graphA = new TraceabilityGraph();
      graphA.addItem(createItem("REQ-001", "requirement"));
      graphA.addItem(createItem("DES-001", "design"));

      const graphB = new TraceabilityGraph();
      graphB.addItem(createItem("DES-001", "design"));
      graphB.addItem(createItem("REQ-001", "requirement"));
      graphB.addRelationship(
        createRel("R1", "DES-001", "REQ-001", "addresses"),
      );

      graphA.merge(graphB);
      expect(graphA.getAllItems()).to.have.lengthOf(2);
      expect(graphA.getAllRelationships()).to.have.lengthOf(1);
    });

    it("should not modify the source graph after merge", () => {
      const graphA = new TraceabilityGraph();
      graphA.addItem(createItem("REQ-001", "requirement"));

      const graphB = new TraceabilityGraph();
      graphB.addItem(createItem("DES-001", "design"));

      graphA.merge(graphB);
      expect(graphB.getItem("DES-001")).to.exist;
    });
  });

  // 4.2
  describe("getRelatedItems()", () => {
    it("should return items related via forward relationships", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("DES-001", "design"));
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addItem(createItem("REQ-002", "requirement"));
      graph.addRelationship(createRel("R1", "DES-001", "REQ-001", "addresses"));
      graph.addRelationship(createRel("R2", "DES-001", "REQ-002", "addresses"));

      const related = graph.getRelatedItems("DES-001");
      expect(related).to.have.lengthOf(2);
      expect(related.map((r) => r.id)).to.include.members([
        "REQ-001",
        "REQ-002",
      ]);
    });

    it("should filter by relation type", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("IMP-001", "implementation"));
      graph.addItem(createItem("DES-001", "design"));
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addRelationship(
        createRel("R1", "IMP-001", "DES-001", "implements"),
      );
      graph.addRelationship(createRel("R2", "IMP-001", "REQ-001", "satisfies"));

      const rels = graph.getRelatedItems("IMP-001", "implements");
      expect(rels).to.have.lengthOf(1);
      expect(rels[0].id).to.equal("DES-001");
    });

    it("should return empty array for item without relationships", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement"));

      const related = graph.getRelatedItems("REQ-001");
      expect(related).to.be.an("array").that.is.empty;
    });
  });

  // 4.3
  describe("getItemsWithRelationTo()", () => {
    it("should return items that have relationships pointing to the given item", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addItem(createItem("DES-001", "design"));
      graph.addItem(createItem("IMP-001", "implementation"));
      graph.addRelationship(createRel("R1", "DES-001", "REQ-001", "addresses"));
      graph.addRelationship(createRel("R2", "IMP-001", "REQ-001", "satisfies"));

      const sources = graph.getItemsWithRelationTo("REQ-001");
      expect(sources).to.have.lengthOf(2);
      expect(sources.map((s) => s.id)).to.include.members([
        "DES-001",
        "IMP-001",
      ]);
    });

    it("should filter by relation type in reverse", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addItem(createItem("DES-001", "design"));
      graph.addItem(createItem("IMP-001", "implementation"));
      graph.addRelationship(createRel("R1", "DES-001", "REQ-001", "addresses"));
      graph.addRelationship(createRel("R2", "IMP-001", "REQ-001", "satisfies"));

      const sources = graph.getItemsWithRelationTo("REQ-001", "addresses");
      expect(sources).to.have.lengthOf(1);
      expect(sources[0].id).to.equal("DES-001");
    });
  });

  // 4.4
  describe("getRelationshipsByRoles()", () => {
    it("should return relationships between two roles", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addItem(createItem("REQ-002", "requirement"));
      graph.addItem(createItem("DES-001", "design"));
      graph.addItem(createItem("IMP-001", "implementation"));
      graph.addRelationship(createRel("R1", "DES-001", "REQ-001", "addresses"));
      graph.addRelationship(createRel("R2", "IMP-001", "REQ-002", "satisfies"));

      const fromDesign = graph.getRelationshipsByRoles("design", "requirement");
      expect(fromDesign).to.have.lengthOf(1);
      expect(fromDesign[0].fromId).to.equal("DES-001");
    });

    it("should return empty array when no relationships match roles", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addItem(createItem("IMP-001", "implementation"));
      graph.addRelationship(createRel("R1", "IMP-001", "REQ-001", "satisfies"));

      const fromDesign = graph.getRelationshipsByRoles("design", "requirement");
      expect(fromDesign).to.be.an("array").that.is.empty;
    });
  });

  // 4.5-4.7
  describe("findPath()", () => {
    it("should find path between directly connected items", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addItem(createItem("DES-001", "design"));
      graph.addRelationship(createRel("R1", "DES-001", "REQ-001", "addresses"));

      const path = graph.findPath("DES-001", "REQ-001");
      expect(path).to.not.be.null;
      expect(path).to.include.members(["DES-001", "REQ-001"]);
    });

    it("should find path through intermediate items", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addItem(createItem("DES-001", "design"));
      graph.addItem(createItem("IMP-001", "implementation"));
      graph.addRelationship(createRel("R1", "DES-001", "REQ-001", "addresses"));
      graph.addRelationship(
        createRel("R2", "IMP-001", "DES-001", "implements"),
      );

      const path = graph.findPath("IMP-001", "REQ-001");
      expect(path).to.not.be.null;
      expect(path?.length).to.be.greaterThanOrEqual(2);
    });

    // 4.6
    it("should return null for disconnected items", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addItem(createItem("DES-001", "design"));

      const path = graph.findPath("REQ-001", "DES-001");
      expect(path).to.be.null;
    });

    // 4.7
    it("should respect maxDepth parameter", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addItem(createItem("DES-001", "design"));
      graph.addItem(createItem("IMP-001", "implementation"));
      graph.addRelationship(createRel("R1", "DES-001", "REQ-001", "addresses"));
      graph.addRelationship(
        createRel("R2", "IMP-001", "DES-001", "implements"),
      );

      // Depth 1 won't reach REQ-001 from IMP-001 (needs 2 steps)
      const path = graph.findPath("IMP-001", "REQ-001", 1);
      expect(path).to.be.null;

      // Depth 2 should work
      const path2 = graph.findPath("IMP-001", "REQ-001", 2);
      expect(path2).to.not.be.null;
    });
  });

  // 4.8
  describe("getImpactAnalysis()", () => {
    it("should return all reachable items in both directions", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addItem(createItem("DES-001", "design"));
      graph.addItem(createItem("IMP-001", "implementation"));
      graph.addRelationship(createRel("R1", "DES-001", "REQ-001", "addresses"));
      graph.addRelationship(
        createRel("R2", "IMP-001", "DES-001", "implements"),
      );

      const impacted = graph.getImpactAnalysis("REQ-001");
      expect(impacted).to.include.members(["DES-001", "IMP-001"]);
    });

    it("should handle items with no relationships", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement"));

      const impacted = graph.getImpactAnalysis("REQ-001");
      expect(impacted).to.be.an("array").that.is.empty;
    });

    it("should exclude the source item from results", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addItem(createItem("DES-001", "design"));
      graph.addRelationship(createRel("R1", "DES-001", "REQ-001", "addresses"));

      const impacted = graph.getImpactAnalysis("REQ-001");
      expect(impacted).to.not.include("REQ-001");
    });

    it("should bound the walk with maxDepth", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addItem(createItem("DES-001", "design"));
      graph.addItem(createItem("IMP-001", "implementation"));
      graph.addRelationship(createRel("R1", "DES-001", "REQ-001", "addresses"));
      graph.addRelationship(
        createRel("R2", "IMP-001", "DES-001", "implements"),
      );

      expect(
        graph.getImpactAnalysis("REQ-001", undefined, undefined, 1),
      ).to.deep.equal(["DES-001"]);
      expect(
        graph.getImpactAnalysis("REQ-001", undefined, undefined, 2).sort(),
      ).to.deep.equal(["DES-001", "IMP-001"]);
    });
  });

  describe("getLinkedItems()", () => {
    it("follows outgoing paths once through cycles and convergent paths", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-000", "requirement"));
      graph.addItem(createItem("DES-001", "design"));
      graph.addItem(createItem("TST-001", "test"));
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addItem(createItem("REQ-002", "requirement"));
      graph.addItem(createItem("ARC-001", "design"));
      graph.addRelationship(createRel("R1", "REQ-000", "DES-001", "links"));
      graph.addRelationship(createRel("R2", "REQ-000", "TST-001", "links"));
      graph.addRelationship(createRel("R3", "DES-001", "REQ-001", "links"));
      graph.addRelationship(createRel("R4", "TST-001", "REQ-001", "links"));
      graph.addRelationship(createRel("R5", "REQ-001", "REQ-000", "links"));
      graph.addRelationship(createRel("R6", "REQ-001", "ARC-001", "links"));
      graph.addRelationship(createRel("R7", "ARC-001", "REQ-002", "links"));
      graph.addRelationship(createRel("R8", "ARC-001", "REQ-000", "links"));

      expect(
        graph.getLinkedItems("REQ-000", "requirement").map((i) => i.id),
      ).to.have.members(["REQ-001", "REQ-002"]);
    });

    it("does not traverse inbound-only relationships", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-000", "requirement"));
      graph.addItem(createItem("DES-001", "design"));
      graph.addRelationship(createRel("R1", "DES-001", "REQ-000", "links"));

      expect(graph.getLinkedItems("REQ-000", "design")).to.deep.equal([]);
    });
  });
  // ============================================================================
  // Section 4E: toDot() and toVegaLite() — Graph visualization (REQ-053)
  // ============================================================================

  describe("toDot()", () => {
    let graph: TraceabilityGraph;

    beforeEach(() => {
      graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement", "Login Security"));
      graph.addItem(createItem("DES-001", "design", "Auth Module"));
      graph.addItem(createItem("IMP-001", "implementation", "auth-service"));
      graph.addRelationship(createRel("R1", "DES-001", "REQ-001", "addresses"));
      graph.addRelationship(
        createRel("R2", "IMP-001", "DES-001", "implements"),
      );
    });

    it("should return empty string for unknown item", () => {
      expect(graph.toDot("NONEXISTENT")).to.equal("");
    });

    it("should return a digraph DOT string", () => {
      const dot = graph.toDot("REQ-001");
      expect(dot).to.be.a("string");
      expect(dot).to.include("digraph Traceability");
      expect(dot).to.include("rankdir=LR");
    });

    it("should include the source node", () => {
      const dot = graph.toDot("REQ-001");
      expect(dot).to.include('"REQ-001"');
    });

    it("should include directly related nodes at depth 1", () => {
      const dot = graph.toDot("REQ-001");
      // DES-001 has an addresses relationship to REQ-001 (incoming)
      // toDot now traverses both outgoing and incoming relationships
      expect(dot).to.include('"REQ-001"');
      expect(dot).to.include('"DES-001"');
    });

    it("should include nodes connected via incoming relationships", () => {
      // REQ-001 has no outgoing relationships, but DES-001 addresses it
      // The bidirectional traversal should find DES-001 via reverse index
      const dot = graph.toDot("REQ-001");
      expect(dot).to.include('"DES-001"');
      expect(dot).to.include('"REQ-001"');
    });

    it("should limit to depth 1 by default", () => {
      const dot = graph.toDot("IMP-001"); // IMP→DES→REQ (2 hops)
      // IMP-001 outgoing -> DES-001; DES-001 outgoing -> REQ-001
      // At depth 1: IMP-001 and DES-001
      expect(dot).to.include('"IMP-001"');
      expect(dot).to.include('"DES-001"');
      expect(dot).to.not.include('"REQ-001"');
    });

    it("should include deeper nodes with depth > 1", () => {
      const dot = graph.toDot("IMP-001", 2);
      expect(dot).to.include('"IMP-001"');
      expect(dot).to.include('"DES-001"');
      expect(dot).to.include('"REQ-001"');
    });

    it("should color nodes by role using ROLE_COLORS", () => {
      const dot = graph.toDot("DES-001");
      // Design role has a color in ROLE_COLORS
      expect(dot).to.include("fillcolor=");
      expect(dot).to.include("fontcolor=white");
    });

    it("should label edges with relation type", () => {
      const dot = graph.toDot("DES-001");
      expect(dot).to.include('label="addresses"');
    });

    it("should use dir=both for bidirectional edges", () => {
      // Add a bidirectional relationship for REQ-001
      const bidirRel = createRel("R3", "REQ-001", "DES-001", "leads_to");
      bidirRel.bidirectional = true;
      graph.addRelationship(bidirRel);

      const dot = graph.toDot("REQ-001");
      expect(dot).to.include("dir=both");
      expect(dot).to.include("style=dashed");
    });
  });

  describe("toVegaLite()", () => {
    let graph: TraceabilityGraph;

    beforeEach(() => {
      graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement", "Security"));
      graph.addItem(createItem("REQ-002", "requirement", "Performance"));
      graph.addItem(createItem("DES-001", "design", "Auth Module"));
      graph.addItem(createItem("IMP-001", "implementation", "auth-svc"));
      graph.addRelationship(createRel("R1", "DES-001", "REQ-001", "addresses"));
      graph.addRelationship(
        createRel("R2", "IMP-001", "DES-001", "implements"),
      );
    });

    it("should return a JSON string", () => {
      const spec = graph.toVegaLite();
      expect(spec).to.be.a("string");
      const parsed = JSON.parse(spec);
      expect(parsed).to.be.an("object");
    });

    it("should return a valid Vega-Lite spec (global)", () => {
      const spec = graph.toVegaLite();
      const parsed = JSON.parse(spec);
      expect(parsed.$schema).to.include("vega-lite");
      expect(parsed.mark).to.equal("bar");
      expect(parsed.encoding).to.be.an("object");
    });

    it("should include global coverage data by role", () => {
      const spec = graph.toVegaLite();
      const parsed = JSON.parse(spec);
      // Should have data with role-based counts
      expect(parsed.data).to.be.an("object");
      expect(parsed.data.values).to.be.an("array");
      expect(parsed.data.values.length).to.be.greaterThan(0);
    });

    it("should return per-item coverage when itemId is provided", () => {
      const spec = graph.toVegaLite("DES-001");
      const parsed = JSON.parse(spec);
      expect(parsed.$schema).to.include("vega-lite");
      expect(parsed.mark).to.equal("bar");
    });

    it("should return empty string for unknown item", () => {
      expect(graph.toVegaLite("NONEXISTENT")).to.equal("");
    });

    it("should show different data for per-item vs global", () => {
      const globalSpec = graph.toVegaLite();
      const itemSpec = graph.toVegaLite("DES-001");
      expect(globalSpec).to.not.equal(itemSpec);
    });
  });

  // ========================================================================
  // 4F: validate() — Circular Reference Detection
  // ========================================================================

  describe("validate() with circular references", () => {
    it("should detect direct circular references", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement", "A"));
      graph.addItem(createItem("REQ-002", "requirement", "B"));
      graph.addRelationship(createRel("R1", "REQ-001", "REQ-002", "addresses"));
      graph.addRelationship(createRel("R2", "REQ-002", "REQ-001", "addresses"));

      const result = graph.validate();
      expect(result.errors).to.be.an("array");
      expect(result.errors.some((e) => e.includes("Circular"))).to.be.true;
    });

    it("should detect indirect (3-node) circular references", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement", "A"));
      graph.addItem(createItem("REQ-002", "requirement", "B"));
      graph.addItem(createItem("REQ-003", "requirement", "C"));
      graph.addRelationship(createRel("R1", "REQ-001", "REQ-002", "addresses"));
      graph.addRelationship(createRel("R2", "REQ-002", "REQ-003", "addresses"));
      graph.addRelationship(createRel("R3", "REQ-003", "REQ-001", "addresses"));

      const result = graph.validate();
      expect(result.errors.some((e) => e.includes("Circular"))).to.be.true;
    });

    it("should report valid for acyclic graph", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement", "A"));
      graph.addItem(createItem("REQ-002", "requirement", "B"));
      graph.addItem(createItem("REQ-003", "requirement", "C"));
      graph.addRelationship(createRel("R1", "REQ-001", "REQ-002", "addresses"));
      graph.addRelationship(createRel("R2", "REQ-002", "REQ-003", "addresses"));

      const result = graph.validate();
      // Graph might not be "valid" due to other checks but shouldn't have
      // circular reference errors
      const circularErrors = result.errors.filter((e) =>
        e.includes("Circular"),
      );
      expect(circularErrors).to.be.an("array").that.is.empty;
    });

    it("should detect self-referencing cycles", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement", "A"));
      graph.addRelationship(createRel("R1", "REQ-001", "REQ-001", "addresses"));

      const result = graph.validate();
      expect(result.errors.some((e) => e.includes("Circular"))).to.be.true;
    });

    it("should not report bidirectional pair as circular reference", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("REQ-001", "requirement", "Login"));
      graph.addItem(createItem("REQ-002", "requirement", "Auth"));
      // Manually mark as bidirectional to simulate merged pair
      const rel = createRel("R1", "REQ-001", "REQ-002", "addresses");
      rel.bidirectional = true;
      graph.addRelationship(rel);

      const result = graph.validate();
      const circularErrors = result.errors.filter((e) =>
        e.includes("Circular"),
      );
      expect(circularErrors).to.be.an("array").that.is.empty;
    });
  });

  describe("validate() suppresses a pending-target warning once the target appears", () => {
    it("drops the warning for an existing lowercase ID", () => {
      // A relationship is stored pending when its target is not yet in the
      // graph. The stale-warning filter derived the ID from the message with
      // an uppercase-only class, so a lowercase item that did exist kept a
      // false "Target item not found" warning.
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("des-1", "design", "Design"));
      graph.addRelationship(createRel("R1", "des-1", "req-7", "addresses"));
      graph.addItem(createItem("req-7", "requirement", "Lowercase target"));

      const result = graph.validate();
      expect(
        result.warnings.filter((w) =>
          w.message.includes("Target item not found: req-7"),
        ),
      ).to.have.lengthOf(0);
    });

    it("keeps the warning for a target that never appears", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("des-1", "design", "Design"));
      graph.addRelationship(createRel("R1", "des-1", "req-404", "addresses"));

      const result = graph.validate();
      expect(
        result.warnings.some((w) =>
          w.message.includes("Target item not found: req-404"),
        ),
      ).to.be.true;
    });
  });

  describe("validate() enforces validation.<role>.<status>.requiresRoles", () => {
    function loaderWithValidation(): ConfigLoader {
      const dir = mkdtempSync(join(tmpdir(), "wf-"));
      const cfgPath = join(dir, "config.yml");
      writeFileSync(
        cfgPath,
        `roles:\n  - change\n  - requirement\n  - adr\n  - design_concept\nrelations:\n  change:\n    requirement:\n      addresses:\n        reverse: addressed_by\n  adr:\n    design_concept:\n      leads_to:\n        reverse: derived_from\nvalidation:\n  change:\n    accepted:\n      requiresRoles: [requirement]\n`,
      );
      const loader = new ConfigLoader();
      loader.load(cfgPath);
      rmSync(dir, { recursive: true, force: true });
      return loader;
    }

    function itemWithStatus(id: string, role: string, status: string): any {
      return { ...createItem(id, role), status };
    }

    /** The workflow-rule errors in a validation result. */
    function workflowErrors(graph: TraceabilityGraph): string[] {
      return graph.validate().errors.filter((e) => e.includes("workflow"));
    }

    it("reports an item whose required role is unmet", () => {
      const graph = new TraceabilityGraph(loaderWithValidation());
      graph.addItem(itemWithStatus("CHG-001", "change", "accepted"));

      const errors = workflowErrors(graph);
      expect(errors).to.have.lengthOf(1);
      expect(errors[0]).to.include("CHG-001");
      expect(errors[0]).to.include("'requirement'");
    });

    it("passes when a relation to the required role exists", () => {
      // Control: the same item without the relation must error, so a green
      // result below cannot come from the rule being inert.
      const unmet = new TraceabilityGraph(loaderWithValidation());
      unmet.addItem(itemWithStatus("CHG-001", "change", "accepted"));
      expect(workflowErrors(unmet)).to.have.lengthOf(1);

      const graph = new TraceabilityGraph(loaderWithValidation());
      graph.addItem(itemWithStatus("CHG-001", "change", "accepted"));
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addRelationship(createRel("R1", "CHG-001", "REQ-001", "addresses"));

      expect(workflowErrors(graph)).to.be.empty;
    });

    it("passes when the relation is authored from the other endpoint", () => {
      const graph = new TraceabilityGraph(loaderWithValidation());
      graph.addItem(itemWithStatus("CHG-001", "change", "accepted"));
      graph.addItem(createItem("REQ-001", "requirement"));
      graph.addRelationship(
        createRel("R1", "REQ-001", "CHG-001", "addressed_by"),
      );

      expect(workflowErrors(graph)).to.be.empty;
    });

    it("passes when the related item's role differs from a linked one", () => {
      // A relation to an item of the wrong role must not satisfy the rule.
      const graph = new TraceabilityGraph(loaderWithValidation());
      graph.addItem(itemWithStatus("CHG-001", "change", "accepted"));
      graph.addItem(createItem("ADR-001", "adr"));
      graph.addRelationship(createRel("R1", "CHG-001", "ADR-001", "records"));

      expect(workflowErrors(graph)).to.have.lengthOf(1);
    });

    it("ignores a status with no configured rule", () => {
      const graph = new TraceabilityGraph(loaderWithValidation());
      graph.addItem(itemWithStatus("CHG-001", "change", "proposed"));

      expect(workflowErrors(graph)).to.be.empty;
    });

    it("ignores an item with no status", () => {
      const graph = new TraceabilityGraph(loaderWithValidation());
      graph.addItem(createItem("CHG-001", "change"));

      expect(workflowErrors(graph)).to.be.empty;
    });
  });

  describe("bidirectional relationship merge", () => {
    it("should merge inverse pair into single bidirectional edge", () => {
      const dir = mkdtempSync(join(tmpdir(), "cfg-"));
      const cfgPath = join(dir, "config.yml");
      writeFileSync(
        cfgPath,
        `roles:\n  - requirement\n  - design\nrelations:\n  design:\n    requirement:\n      addresses:\n        reverse: addressed_by\n`,
      );
      const loader = new ConfigLoader();
      loader.load(cfgPath);
      rmSync(dir, { recursive: true, force: true });

      const graph = new TraceabilityGraph(loader);
      graph.addItem(createItem("ARC-001", "design", "Auth Module"));
      graph.addItem(createItem("REQ-001", "requirement", "Security"));
      graph.addRelationship(createRel("R1", "ARC-001", "REQ-001", "addresses"));
      graph.addRelationship(
        createRel("R2", "REQ-001", "ARC-001", "addressed_by"),
      );

      const allRels = graph.getAllRelationships();
      expect(allRels).to.have.lengthOf(1);
      expect(allRels[0].bidirectional).to.be.true;
      expect(allRels[0].fromId).to.equal("ARC-001");
      expect(allRels[0].type).to.equal("addresses");
    });

    it("should store single-direction relationship normally", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("UC-003", "use_case", "Write Items"));
      graph.addItem(createItem("REQ-001", "requirement", "Next ID"));
      graph.addRelationship(createRel("R1", "UC-003", "REQ-001", "leads_to"));

      const allRels = graph.getAllRelationships();
      expect(allRels).to.have.lengthOf(1);
      expect(allRels[0].bidirectional).to.not.be.true;
    });

    it("should not merge when inverse type is not configured", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("A", "requirement", "Item A"));
      graph.addItem(createItem("B", "design", "Item B"));
      graph.addRelationship(createRel("R1", "A", "B", "custom_widget"));
      // Opposite direction with same type — no inverse mapping
      graph.addRelationship(createRel("R2", "B", "A", "custom_widget"));

      // Not merged — two separate relationships
      const allRels = graph.getAllRelationships();
      expect(allRels).to.have.lengthOf(2);
    });

    it("should not merge same-type pairs (intentional cycles)", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("A", "requirement", "Item A"));
      graph.addItem(createItem("B", "requirement", "Item B"));
      graph.addRelationship(createRel("R1", "A", "B", "depends"));
      // depends inverse is depended-by, but user wrote depends again
      graph.addRelationship(createRel("R2", "B", "A", "depends"));

      // Not merged — types are the same
      const allRels = graph.getAllRelationships();
      expect(allRels).to.have.lengthOf(2);
      expect(allRels.some((r) => r.bidirectional)).to.be.false;
    });

    it("should canonicalize reverse-authored edges via config reverse", () => {
      const dir = mkdtempSync(join(tmpdir(), "cfg-"));
      const cfgPath = join(dir, "config.yml");
      writeFileSync(
        cfgPath,
        `roles:\n  - requirement\n  - design\nrelations:\n  design:\n    requirement:\n      addresses:\n        reverse: addressed_by\n`,
      );
      const loader = new ConfigLoader();
      loader.load(cfgPath);
      rmSync(dir, { recursive: true, force: true });

      const graph = new TraceabilityGraph(loader);
      graph.addItem(createItem("ARC-001", "design", "Auth Module"));
      graph.addItem(createItem("REQ-001", "requirement", "Security"));
      // Authoring only the reverse name canonicalizes to the primary edge.
      graph.addRelationship(
        createRel("R1", "REQ-001", "ARC-001", "addressed_by"),
      );

      const allRels = graph.getAllRelationships();
      expect(allRels).to.have.lengthOf(1);
      expect(allRels[0].fromId).to.equal("ARC-001");
      expect(allRels[0].type).to.equal("addresses");
      expect(allRels[0].bidirectional).to.be.true;
    });
  });
});

// ============================================================================
// Section 5: API Methods Tests (on RequirementsTraceabilityExtension)
// ============================================================================

describe("RequirementsTraceabilityExtension - API Methods", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "api-test-"));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  // 5.1
  describe("processFiles()", () => {
    it("should process multiple files", () => {
      const extension = new RequirementsTraceabilityExtension();
      const result = extension.processFiles([
        {
          path: "reqs.adoc",
          content: `\n[#REQ-001, item, role=requirement, title="Req 1"]\n====\nReq 1 content\n====\n`,
        },
        {
          path: "design.adoc",
          content: `\n[#DES-001, item, role=design, title="Design 1"]\n====\nDesign 1 content\n====\n`,
        },
      ]);

      expect(result.fileResults).to.have.lengthOf(2);
      expect(result.result.items).to.have.lengthOf(2);
      expect(extension.getAllItems()).to.have.lengthOf(2);
    });

    it("should track per-file item and relationship counts", () => {
      const extension = new RequirementsTraceabilityExtension();
      const result = extension.processFiles([
        {
          path: "reqs.adoc",
          content: `\n[#REQ-001, item, role=requirement]\n====\nReq 1\n====\n\n[#REQ-002, item, role=requirement]\n====\nReq 2\n====\n`,
        },
        {
          path: "design.adoc",
          content: `\n[#DES-001, item, role=design]\n====\nDesign 1\n\naddresses:REQ-001[]\n====\n`,
        },
      ]);

      expect(result.fileResults[0].items).to.equal(2);
      expect(result.fileResults[0].relationships).to.equal(0);
      expect(result.fileResults[1].items).to.equal(1);
      expect(result.fileResults[1].relationships).to.equal(1);
    });

    it("should handle empty files array", () => {
      const extension = new RequirementsTraceabilityExtension();
      const result = extension.processFiles([]);

      expect(result.fileResults).to.be.an("array").that.is.empty;
      expect(result.result.items).to.have.lengthOf(0);
    });

    it("canonicalizes reverse relationships authored before the target is known", () => {
      const configPath = join(tempDir, "traceability.yml");
      writeFileSync(
        configPath,
        [
          "roles: [requirement, use_case]",
          "relations:",
          "  use_case:",
          "    requirement:",
          "      leads_to:",
          "        reverse: is_derived_from",
          "",
        ].join("\n"),
      );
      const configLoader = new ConfigLoader();
      configLoader.load(configPath);
      const extension = new RequirementsTraceabilityExtension(configLoader);

      extension.processFiles([
        {
          path: "reqs.adoc",
          content: `\n[#REQ-0001, item, role=requirement]\n====\nis_derived_from:OBJ-0305[]\n====\n`,
        },
        {
          path: "objects.adoc",
          content: `\n[#OBJ-0305, item, role=use_case]\n====\nleads_to:REQ-0001[]\n====\n`,
        },
      ]);

      // Both directions must collapse to the single canonical primary edge.
      const rels = extension.getAllRelationships();
      expect(rels).to.have.lengthOf(1);
      expect(rels[0].fromId).to.equal("OBJ-0305");
      expect(rels[0].targetId).to.equal("REQ-0001");
      expect(rels[0].type).to.equal("leads_to");
    });
  });

  // 5.2
  describe("getAllItems()", () => {
    it("should return empty array when no items exist", () => {
      const extension = new RequirementsTraceabilityExtension();
      const items = extension.getAllItems();
      expect(items).to.be.an("array").that.is.empty;
    });
  });

  // 5.3
  describe("getAllRelationships()", () => {
    it("should return empty array when no relationships exist", () => {
      const extension = new RequirementsTraceabilityExtension();
      const rels = extension.getAllRelationships();
      expect(rels).to.be.an("array").that.is.empty;
    });
  });

  // 5.4
  describe("getItemsByRole()", () => {
    it("should return empty array for unknown role", () => {
      const extension = new RequirementsTraceabilityExtension();
      processContent(
        extension,
        `\n[#REQ-001, item, role=requirement]\n====\nReq 1\n====\n`,
      );

      const items = extension.getItemsByRole("nonexistent");
      expect(items).to.be.an("array").that.is.empty;
    });
  });

  // 5.5
  describe("getRelationships() with type filter", () => {
    it("should filter relationships by type", () => {
      const extension = new RequirementsTraceabilityExtension();
      processContent(
        extension,
        `\n[#REQ-001, item, role=requirement]\n====\nReq 1\n====\n\n[#DES-001, item, role=design]\n====\nDesign 1\n\naddresses:REQ-001[]\n====\n\n[#IMP-001, item, role=implementation]\n====\nImpl 1\n\nimplements:DES-001[]\n====\n`,
      );

      const implementsRels = extension.getRelationships(
        "IMP-001",
        "implements",
      );
      expect(implementsRels).to.have.lengthOf(1);

      const addressesRels = extension.getRelationships("IMP-001", "addresses");
      expect(addressesRels).to.have.lengthOf(0);
    });

    it("should return empty array for item without relationships", () => {
      const extension = new RequirementsTraceabilityExtension();
      processContent(
        extension,
        `\n[#REQ-001, item, role=requirement]\n====\nReq 1\n====\n`,
      );

      const rels = extension.getRelationships("REQ-001");
      expect(rels).to.be.an("array").that.is.empty;
    });
  });

  // 5.6
  describe("getRelatedItems()", () => {
    it("should return empty array for item without outgoing relationships", () => {
      const extension = new RequirementsTraceabilityExtension();
      processContent(
        extension,
        `\n[#REQ-001, item, role=requirement]\n====\nReq 1\n====\n`,
      );

      const related = extension.getRelatedItems("REQ-001");
      expect(related).to.be.an("array").that.is.empty;
    });
  });

  // 5.7
  describe("getRoleStatistics()", () => {
    it("should return empty object for empty graph", () => {
      const extension = new RequirementsTraceabilityExtension();
      const stats = extension.getRoleStatistics();
      expect(Object.keys(stats)).to.have.lengthOf(0);
    });
  });

  // 5.8
  describe("validate()", () => {
    it("should return validation result with no errors for empty graph", () => {
      const extension = new RequirementsTraceabilityExtension();
      const validation = extension.validate();
      expect(validation.errors).to.be.an("array").that.is.empty;
      expect(validation.warnings).to.be.an("array").that.is.empty;
    });

    it("should report duplicate item IDs as errors, not warnings", () => {
      const extension = new RequirementsTraceabilityExtension();
      extension.graph.addItem(createItem("REQ-001", "requirement"));
      extension.graph.addItem(createItem("REQ-001", "requirement"));

      const validation = extension.validate();
      expect(validation.errors).to.have.length(1);
      expect(validation.errors[0]).to.include("Duplicate item ID: REQ-001");
      expect(validation.warnings.filter((w) => w.type === "duplicate_node")).to
        .be.empty;
    });

    it("should detect dangling references via validate()", () => {
      const extension = new RequirementsTraceabilityExtension();
      // Add items and a relationship where both endpoints exist
      extension.graph.addItem(createItem("REQ-001", "requirement"));
      extension.graph.addItem(createItem("DES-001", "design"));
      extension.graph.addRelationship({
        id: "R1",
        fromId: "DES-001",
        targetId: "REQ-001",
        type: "addresses",
        sourceFile: "test.adoc",
        line: 5,
      });

      // Now remove the target item to create a dangling reference
      // Access the internal map to bypass validation
      (extension.graph as any)._items.delete("REQ-001");

      const validation = extension.validate();
      expect(validation.errors.length).to.be.greaterThan(0);
      const orphanError = validation.errors.find((e) =>
        e.includes("does not exist"),
      );
      expect(orphanError).to.exist;
      expect(orphanError).to.include("Dangling reference");
      // Error message carries the sourceFile:line location for usability
      expect(orphanError).to.include("at test.adoc:5");
      expect(orphanError).to.include("declares addresses");
    });

    it("should include expected target role hint in dangling reference error", async () => {
      const extension =
        await RequirementsTraceabilityExtension.createWithPreset(
          "requirements-engineering",
        );
      extension.graph.addItem(createItem("REQ-001", "requirement"));
      extension.graph.addItem(createItem("DES-001", "design"));
      extension.graph.addRelationship({
        id: "R1",
        fromId: "DES-001",
        targetId: "REQ-001",
        type: "addresses",
        sourceFile: "test.adoc",
        line: 42,
      });

      // Remove the target to create a dangling reference
      (extension.graph as any)._items.delete("REQ-001");

      const validation = extension.validate();
      const orphanError = validation.errors.find((e) =>
        e.includes("does not exist"),
      );
      expect(orphanError).to.exist;
      // Config design->requirement allows `addresses`, so the hint names
      // the expected target role to help the author fix the typo
      expect(orphanError).to.include("expected target role: requirement");
    });

    it("should report invalid relation with allowed relations hint", async () => {
      const extension =
        await RequirementsTraceabilityExtension.createWithPreset(
          "requirements-engineering",
        );
      extension.graph.addItem(createItem("REQ-001", "requirement"));
      extension.graph.addItem(createItem("REQ-002", "requirement"));
      // requirement->requirement allows the declared relations plus the
      // implicit same-role supersession.
      extension.graph.addRelationship({
        id: "R1",
        fromId: "REQ-001",
        targetId: "REQ-002",
        type: "addresses",
        sourceFile: "test.adoc",
        line: 7,
      });

      const validation = extension.validate();
      const invalidError = validation.errors.find((e) =>
        e.includes("Invalid relation"),
      );
      expect(invalidError).to.exist;
      expect(invalidError).to.include("at test.adoc:7");
      expect(invalidError).to.include("(requirement) declares addresses ->");
      expect(invalidError).to.include("Allowed: [supersedes, superseded_by");
      expect(invalidError).to.include("refines, depends_on, conflicts_with");
    });

    it("should report only implicit supersession allowed between undeclared roles", async () => {
      const extension =
        await RequirementsTraceabilityExtension.createWithPreset(
          "requirements-engineering",
        );
      extension.graph.addItem(createItem("TST-001", "test"));
      extension.graph.addItem(createItem("TST-002", "test"));
      // The preset declares no test->test relations; implicit same-role
      // supersession is the only edge test may carry.
      extension.graph.addRelationship({
        id: "R1",
        fromId: "TST-001",
        targetId: "TST-002",
        type: "validates",
        sourceFile: "test.adoc",
      });

      const validation = extension.validate();
      const invalidError = validation.errors.find((e) =>
        e.includes("Invalid relation"),
      );
      expect(invalidError).to.exist;
      expect(invalidError).to.include("Allowed: [supersedes, superseded_by]");
    });
  });

  // 5.9
  describe("getConfigErrors()", () => {
    it("should return error when no configLoader is set", () => {
      const extension = new RequirementsTraceabilityExtension();
      const errors = extension.getConfigErrors();
      expect(errors).to.be.an("array");
      expect(errors.length).to.be.greaterThan(0);
      expect(errors[0]).to.include("No configuration loaded");
    });

    it("should return empty array when configLoader is set", async () => {
      const extension =
        await RequirementsTraceabilityExtension.createWithPreset(
          "requirements-engineering",
        );
      const errors = extension.getConfigErrors();
      expect(errors).to.be.an("array").that.is.empty;
    });
  });

  // 5.10
  describe("createNeo4jExporter()", () => {
    it("should create exporter instance", () => {
      const extension = new RequirementsTraceabilityExtension();
      const exporter = extension.createNeo4jExporter();
      expect(exporter).to.exist;
    });
  });

  // 5.11
  describe("exportToNeo4jCSV()", () => {
    it("should export graph with items and relationships", () => {
      const extension = new RequirementsTraceabilityExtension();
      processContent(
        extension,
        `\n[#REQ-001, item, role=requirement]\n====\nReq 1\n====\n\n[#DES-001, item, role=design]\n====\nDesign 1\n\naddresses:REQ-001[]\n====\n`,
      );

      const result = extension.exportToNeo4jCSV({
        outputDir: tempDir,
        format: "csv",
        includeContent: true,
        includeAllAttributes: true,
      });

      expect(result).to.exist;
      expect(result.nodeCount).to.equal(2);
      expect(result.relationshipCount).to.equal(1);
    });

    it("should export empty graph without error", () => {
      const extension = new RequirementsTraceabilityExtension();
      const result = extension.exportToNeo4jCSV({
        outputDir: tempDir,
        format: "csv",
        includeContent: true,
        includeAllAttributes: true,
      });

      expect(result.nodeCount).to.equal(0);
      expect(result.relationshipCount).to.equal(0);
    });
  });

  // 5.12
  describe("getCoverageReport()", () => {
    it("should return role statistics when no configLoader is set", () => {
      const extension = new RequirementsTraceabilityExtension();
      processContent(
        extension,
        `\n[#REQ-001, item, role=requirement]\n====\nReq 1\n====\n\n[#DES-001, item, role=design]\n====\nDesign 1\n====\n`,
      );

      const report = extension.getCoverageReport();
      expect(report.requirement).to.equal(1);
      expect(report.design).to.equal(1);
    });

    it("should include matrix-specific coverage when configLoader is set", async () => {
      const extension =
        await RequirementsTraceabilityExtension.createWithPreset(
          "requirements-engineering",
        );
      processContent(
        extension,
        `\n[#REQ-001, item, role=requirement]\n====\nReq 1\n====\n`,
      );

      const report = extension.getCoverageReport();
      expect(report.requirement).to.equal(1);
    });

    it("should return empty stats for empty graph", () => {
      const extension = new RequirementsTraceabilityExtension();
      const report = extension.getCoverageReport();
      expect(report).to.be.an("object");
    });
  });

  // 5.13
  describe("getMatrixDefinitions()", () => {
    it("should return empty array when no configLoader is set", () => {
      const extension = new RequirementsTraceabilityExtension();
      const defs = extension.getMatrixDefinitions();
      expect(defs).to.be.an("array").that.is.empty;
    });

    it("should return matrix definitions when configLoader is set", async () => {
      const extension =
        await RequirementsTraceabilityExtension.createWithPreset(
          "requirements-engineering",
        );
      const defs = extension.getMatrixDefinitions();
      expect(defs.length).to.be.greaterThan(0);
      expect(defs[0]).to.have.property("name");
      expect(defs[0]).to.have.property("rows");
      expect(defs[0]).to.have.property("columns");
    });
  });

  // 5.14
  describe("isKnownRole()", () => {
    it("should return false when no configLoader is set", () => {
      const extension = new RequirementsTraceabilityExtension();
      expect(extension.isKnownRole("requirement")).to.be.false;
    });

    it("should return true for known roles when configLoader is set", async () => {
      const extension =
        await RequirementsTraceabilityExtension.createWithPreset(
          "requirements-engineering",
        );
      expect(extension.isKnownRole("requirement")).to.be.true;
      expect(extension.isKnownRole("design")).to.be.true;
    });

    it("should return false for unknown roles when configLoader is set", async () => {
      const extension =
        await RequirementsTraceabilityExtension.createWithPreset(
          "requirements-engineering",
        );
      expect(extension.isKnownRole("widget")).to.be.false;
    });
  });

  // 5.15
  describe("isRelationAllowed()", () => {
    it("should return true when no configLoader is set (default allow)", () => {
      const extension = new RequirementsTraceabilityExtension();
      expect(extension.isRelationAllowed("requirement", "design", "addresses"))
        .to.be.true;
    });

    it("should return true for allowed relations when configLoader is set", async () => {
      const extension =
        await RequirementsTraceabilityExtension.createWithPreset(
          "requirements-engineering",
        );
      expect(extension.isRelationAllowed("design", "requirement", "addresses"))
        .to.be.true;
    });

    it("should return false for disallowed relations when configLoader is set", async () => {
      const extension =
        await RequirementsTraceabilityExtension.createWithPreset(
          "requirements-engineering",
        );
      expect(extension.isRelationAllowed("design", "requirement", "addresses"))
        .to.be.true;
      expect(
        extension.isRelationAllowed("design", "requirement", "verified_by"),
      ).to.be.false;
    });
  });

  // 5.16
  describe("getAllowedRelations()", () => {
    it("should return empty array when no configLoader is set", () => {
      const extension = new RequirementsTraceabilityExtension();
      const allowed = extension.getAllowedRelations("design", "requirement");
      expect(allowed).to.be.an("array").that.is.empty;
    });

    it("should return allowed relation types when configLoader is set", async () => {
      const extension =
        await RequirementsTraceabilityExtension.createWithPreset(
          "requirements-engineering",
        );
      const allowed = extension.getAllowedRelations("design", "requirement");
      expect(allowed).to.include("addresses");
    });
  });

  // 5.17
  describe("listPresets()", () => {
    it("should list all available presets", () => {
      const extension = new RequirementsTraceabilityExtension();
      const presets = extension.listPresets();
      expect(presets).to.be.an("array");
      expect(presets.length).to.be.greaterThanOrEqual(3);
      const names = presets.map((p) => p.name);
      expect(names).to.include("requirements-engineering");
      expect(names).to.include("agile");
      expect(names).to.include("medical-iec62304");
    });
  });

  // 5.18
  describe("getPreset()", () => {
    it("should return preset details by name", () => {
      const extension = new RequirementsTraceabilityExtension();
      const preset = extension.getPreset("requirements-engineering");
      expect(preset).to.exist;
      expect(preset.name).to.equal("requirements-engineering");
      expect(preset).to.have.property("traceability");
      expect(preset.traceability).to.have.property("roles");
    });
  });

  // 5.19
  describe("clear()", () => {
    it("should clear all items and relationships", () => {
      const extension = new RequirementsTraceabilityExtension();
      processContent(
        extension,
        `\n[#REQ-001, item, role=requirement]\n====\nReq 1\n====\n\n[#DES-001, item, role=design]\n====\nDesign 1\n\naddresses:REQ-001[]\n====\n`,
      );

      expect(extension.getAllItems()).to.have.lengthOf(2);
      expect(extension.getAllRelationships()).to.have.lengthOf(1);

      extension.clear();
      expect(extension.getAllItems()).to.have.lengthOf(0);
      expect(extension.getAllRelationships()).to.have.lengthOf(0);
    });

    it("should be idempotent on already empty graph", () => {
      const extension = new RequirementsTraceabilityExtension();
      extension.clear();
      expect(extension.getAllItems()).to.have.lengthOf(0);
    });
  });

  // 5.20
  describe("resetWithConfig()", () => {
    it("should set a new configLoader", () => {
      const extension = new RequirementsTraceabilityExtension();
      expect(extension.configLoader).to.be.undefined;

      const loader = new ConfigLoader();
      extension.resetWithConfig(loader);
      expect(extension.configLoader).to.exist;
    });

    it("should update the configLoader on the graph", () => {
      const extension = new RequirementsTraceabilityExtension();
      const loader = new ConfigLoader();
      extension.resetWithConfig(loader);
      // Graph should now have the configLoader
      expect(extension.graph.configLoader).to.equal(loader);
    });
  });

  // Additional: findPath and getImpactAnalysis on the extension
  describe("findPath() on extension", () => {
    it("should find path via extension method", () => {
      const extension = new RequirementsTraceabilityExtension();
      extension.graph.addItem(createItem("REQ-001", "requirement"));
      extension.graph.addItem(createItem("DES-001", "design"));
      extension.graph.addRelationship(
        createRel("R1", "DES-001", "REQ-001", "addresses"),
      );

      const path = extension.findPath("DES-001", "REQ-001");
      expect(path).to.not.be.null;
      expect(path?.length).to.equal(2);
    });
  });

  describe("getImpactAnalysis() on extension", () => {
    it("should return impacted items via extension method", () => {
      const extension = new RequirementsTraceabilityExtension();
      extension.graph.addItem(createItem("REQ-001", "requirement"));
      extension.graph.addItem(createItem("DES-001", "design"));
      extension.graph.addRelationship(
        createRel("R1", "DES-001", "REQ-001", "addresses"),
      );

      const impacted = extension.getImpactAnalysis("REQ-001");
      expect(impacted).to.include("DES-001");
    });
  });

  describe("getRelationshipsByRoles() on extension", () => {
    it("should return relationships between roles via extension method", () => {
      const extension = new RequirementsTraceabilityExtension();
      extension.graph.addItem(createItem("REQ-001", "requirement"));
      extension.graph.addItem(createItem("DES-001", "design"));
      extension.graph.addRelationship(
        createRel("R1", "DES-001", "REQ-001", "addresses"),
      );

      const rels = extension.getRelationshipsByRoles("design", "requirement");
      expect(rels).to.have.lengthOf(1);
    });
  });

  describe("getSiblings() on extension", () => {
    const buildGraph = () => {
      const extension = new RequirementsTraceabilityExtension();
      const items = [
        createItem("PRQ-004", "process_requirement"),
        createItem("PRQ-009", "process_requirement"),
        createItem("REQ-072", "requirement"),
        createItem("TEST-020", "test"),
      ];
      for (const item of items) {
        extension.graph.addItem(item);
      }
      extension.graph.addRelationship(
        createRel("R1", "PRQ-004", "REQ-072", "validates"),
      );
      extension.graph.addRelationship(
        createRel("R2", "PRQ-009", "REQ-072", "validates"),
      );
      extension.graph.addRelationship(
        createRel("R3", "TEST-020", "REQ-072", "verifies"),
      );
      return extension.graph;
    };

    it("returns siblings via shared target", () => {
      const siblings = buildGraph().getSiblings("PRQ-004");
      expect(siblings.map((s) => s.siblingId)).to.deep.equal([
        "PRQ-009",
        "TEST-020",
      ]);
      const prq009 = siblings.find((s) => s.siblingId === "PRQ-009")!;
      expect(prq009.sharedTargets).to.deep.equal(["REQ-072"]);
    });

    it("returns siblings via shared source (undirected)", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("PRQ-002", "process_requirement"));
      graph.addItem(createItem("REQ-087", "requirement"));
      graph.addItem(createItem("REQ-088", "requirement"));
      graph.addRelationship(createRel("R1", "PRQ-002", "REQ-087", "validates"));
      graph.addRelationship(createRel("R2", "PRQ-002", "REQ-088", "validates"));

      const siblings = graph.getSiblings("REQ-087");
      expect(siblings.map((s) => s.siblingId)).to.deep.equal(["REQ-088"]);
      expect(siblings[0].sharedTargets).to.deep.equal(["PRQ-002"]);
    });

    it("treats neighbors as neighbors, not siblings", () => {
      // A -> B, C -> B, D -> A: siblings of A are {C} (shared neighbor B), not D
      const graph = new TraceabilityGraph();
      for (const id of ["A", "B", "C", "D"]) {
        graph.addItem(createItem(id, "requirement"));
      }
      graph.addRelationship(createRel("R1", "A", "B", "validates"));
      graph.addRelationship(createRel("R2", "C", "B", "validates"));
      graph.addRelationship(createRel("R3", "D", "A", "validates"));

      expect(graph.getSiblings("A").map((s) => s.siblingId)).to.deep.equal([
        "C",
      ]);
    });

    it("aggregates multiple shared neighbors", () => {
      const graph = new TraceabilityGraph();
      for (const id of ["X", "Y", "N1", "N2"]) {
        graph.addItem(createItem(id, "requirement"));
      }
      graph.addRelationship(createRel("R1", "X", "N1", "validates"));
      graph.addRelationship(createRel("R2", "X", "N2", "validates"));
      graph.addRelationship(createRel("R3", "Y", "N1", "validates"));
      graph.addRelationship(createRel("R4", "Y", "N2", "validates"));

      const siblings = graph.getSiblings("X");
      expect(siblings[0].sharedTargets).to.deep.equal(["N1", "N2"]);
    });

    it("filters by relation type on both sides", () => {
      // PRQ-004 validates REQ-072; TEST-020 verifies REQ-072 — different
      // relation types sharing the neighbor: excluded under validates filter
      const siblings = buildGraph().getSiblings("PRQ-004", "validates");
      expect(siblings.map((s) => s.siblingId)).to.deep.equal(["PRQ-009"]);

      const all = buildGraph().getSiblings("PRQ-004");
      expect(all.map((s) => s.siblingId)).to.include("TEST-020");
    });

    it("returns empty for an item with no shared neighbors", () => {
      const graph = new TraceabilityGraph();
      graph.addItem(createItem("L1", "requirement"));
      graph.addItem(createItem("L2", "requirement"));
      graph.addItem(createItem("L3", "requirement"));
      graph.addRelationship(createRel("R1", "L1", "L2", "validates"));

      expect(graph.getSiblings("L1")).to.deep.equal([]);
    });

    it("includes supersession status and successors", () => {
      const graph = new TraceabilityGraph();
      for (const id of ["OLD-1", "NEW-1", "CUR-1", "HUB"]) {
        graph.addItem(createItem(id, "requirement"));
      }
      graph.addRelationship(createRel("R1", "OLD-1", "HUB", "validates"));
      graph.addRelationship(createRel("R2", "NEW-1", "HUB", "validates"));
      graph.addRelationship(createRel("R3", "CUR-1", "HUB", "validates"));
      graph.addRelationship(createRel("R4", "NEW-1", "OLD-1", "supersedes"));

      const siblings = graph.getSiblings("CUR-1");
      const old1 = siblings.find((s) => s.siblingId === "OLD-1")!;
      expect(old1.superseded).to.equal(true);
      expect(old1.successorIds).to.deep.equal(["NEW-1"]);
      const new1 = siblings.find((s) => s.siblingId === "NEW-1")!;
      expect(new1.superseded).to.equal(false);
      expect(new1.successorIds).to.deep.equal([]);
    });
  });
});

// ============================================================================
// toConfigDot() — configuration graph rendering
// ============================================================================

describe("toConfigDot()", () => {
  it("should generate a digraph DOT string", () => {
    const dot = toConfigDot({
      roles: ["requirement", "design"],
      relations: {
        design: { requirement: { addresses: { reverse: "addressed_by" } } },
      },
    });
    expect(dot).to.include("digraph TraceabilityConfig");
    expect(dot).to.include("rankdir=LR");
  });

  it("should include a node for every role", () => {
    const dot = toConfigDot({
      roles: ["requirement", "design", "test"],
      relations: {},
    });
    expect(dot).to.include('"requirement"');
    expect(dot).to.include('"design"');
    expect(dot).to.include('"test"');
  });

  it("should include an edge per declared relation with type labels", () => {
    const dot = toConfigDot({
      roles: ["design", "requirement"],
      relations: {
        design: {
          requirement: {
            addresses: { reverse: "addressed_by" },
            satisfies: { reverse: "satisfied_by" },
          },
        },
      },
    });
    expect(dot).to.include(
      '"design" -> "requirement" [label="addresses, satisfies"];',
    );
  });

  it("should preserve self-loops", () => {
    const dot = toConfigDot({
      roles: ["requirement"],
      relations: {
        requirement: { requirement: { refines: { reverse: "refined_by" } } },
      },
    });
    expect(dot).to.include('"requirement" -> "requirement" [label="refines"];');
  });

  it("should render an isolated role as a node with no edges", () => {
    const dot = toConfigDot({
      roles: ["requirement", "constraint"],
      relations: {
        requirement: { requirement: { refines: { reverse: "refined_by" } } },
      },
    });
    expect(dot).to.include('"constraint"');
    expect(dot).to.not.include('"constraint" ->');
    expect(dot).to.not.include('-> "constraint"');
  });

  it("should not render reverse-derived edges", () => {
    const dot = toConfigDot({
      roles: ["design", "requirement"],
      relations: {
        design: { requirement: { addresses: { reverse: "addressed_by" } } },
      },
      labels: { addresses: "Addresses" },
    });
    expect(dot).to.include('"design" -> "requirement"');
    expect(dot).to.not.include('"requirement" -> "design"');
    expect(dot).to.not.include("addressed_by");
  });
});
