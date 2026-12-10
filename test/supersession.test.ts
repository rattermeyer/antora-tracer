/**
 * Tests for requirement supersession: supersedes relation, derived state,
 * split/merge, validation, and current-item filtering.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { ConfigLoader } from "../src/config/TraceabilityConfig.js";
import { MatrixGenerator } from "../src/MatrixGenerator.js";
import { TraceabilityGraph } from "../src/TraceabilityGraph.js";

function setup(): { graph: TraceabilityGraph; loader: ConfigLoader } {
  const dir = mkdtempSync(join(tmpdir(), "supersession-"));
  const cfg = join(dir, "config.yml");
  writeFileSync(
    cfg,
    [
      "roles: [requirement, design, test]",
      "relations:",
      "  requirement:",
      "    requirement:",
      "      supersedes:",
      "        reverse: superseded_by",
      "    # test -> requirement, declared with the requirement as source; the",
      "    # authorable reverse name is `verifies`.",
      "    test:",
      "      verified_by:",
      "        reverse: verifies",
      "  design:",
      "    requirement:",
      "      addresses:",
      "        reverse: addressed_by",
      "matrices:",
      "  - name: req-matrix",
      "    rows: requirement",
      "    columns: [design]",
      "    coverageRelations:",
      "      design: [addresses]",
    ].join("\n"),
  );
  const loader = new ConfigLoader();
  loader.load(cfg);
  rmSync(dir, { recursive: true, force: true });
  return { graph: new TraceabilityGraph(loader), loader };
}

function add(g: TraceabilityGraph, id: string, role: string): void {
  g.addItem({
    id,
    role,
    title: id,
    attributes: {},
    sourceFile: "test.adoc",
  });
}

describe("Supersession", () => {
  it("derives superseded state and successors from the supersedes relation", () => {
    const { graph } = setup();
    add(graph, "REQ-042", "requirement");
    add(graph, "REQ-043", "requirement");
    graph.addRelationship({
      id: "r1",
      fromId: "REQ-043",
      targetId: "REQ-042",
      type: "supersedes",
    });

    expect(graph.isSuperseded("REQ-042")).to.be.true;
    expect(graph.isSuperseded("REQ-043")).to.be.false;
    expect(graph.getSuccessors("REQ-042").map((s) => s.id)).to.deep.equal([
      "REQ-043",
    ]);
    expect(graph.isHistoryRelation("supersedes")).to.be.true;
    expect(graph.isHistoryRelation("superseded_by")).to.be.true;
    expect(graph.isHistoryRelation("addresses")).to.be.false;
  });

  it("derives orphaned state from supersession and incoming functional links", () => {
    const { graph } = setup();
    add(graph, "REQ-042", "requirement");
    add(graph, "REQ-043", "requirement");
    add(graph, "ARC-001", "design");
    graph.addRelationship({
      id: "r1",
      fromId: "REQ-043",
      targetId: "REQ-042",
      type: "supersedes",
    });

    // Only the history link targets REQ-042, so it is orphaned.
    expect(graph.isOrphaned("REQ-042")).to.be.true;

    // A functional link keeps it in use, so it is no longer orphaned.
    graph.addRelationship({
      id: "r2",
      fromId: "ARC-001",
      targetId: "REQ-042",
      type: "addresses",
    });
    expect(graph.isOrphaned("REQ-042")).to.be.false;

    // Non-superseded items are never orphaned.
    expect(graph.isOrphaned("REQ-043")).to.be.false;
  });

  it("reports dangling references and classifies them by history type", () => {
    const { graph } = setup();
    add(graph, "REQ-043", "requirement");
    add(graph, "ARC-001", "design");
    graph.addRelationship({
      id: "r1",
      fromId: "REQ-043",
      targetId: "REQ-042",
      type: "supersedes",
    });
    graph.addRelationship({
      id: "r2",
      fromId: "ARC-001",
      targetId: "REQ-999",
      type: "addresses",
    });

    expect(
      graph
        .getDanglingReferences()
        .map((r) => r.id)
        .sort(),
    ).to.deep.equal(["r1", "r2"]);

    const validation = graph.validate();
    // Functional dangling reference stays an error.
    expect(validation.errors.some((e) => e.includes("REQ-999"))).to.be.true;
    // History dangling reference is advisory, not an error.
    expect(validation.errors.some((e) => e.includes("REQ-042"))).to.be.false;
    expect(
      validation.warnings.some(
        (w) => w.type === "dangling_link" && w.message.includes("REQ-042"),
      ),
    ).to.be.true;
  });

  it("supports splits and merges", () => {
    const { graph } = setup();
    for (const id of ["REQ-041", "REQ-042", "REQ-043", "REQ-044"]) {
      add(graph, id, "requirement");
    }
    // split: REQ-043 and REQ-044 supersede REQ-042
    graph.addRelationship({
      id: "r1",
      fromId: "REQ-043",
      targetId: "REQ-042",
      type: "supersedes",
    });
    graph.addRelationship({
      id: "r2",
      fromId: "REQ-044",
      targetId: "REQ-042",
      type: "supersedes",
    });
    expect(
      graph
        .getSuccessors("REQ-042")
        .map((s) => s.id)
        .sort(),
    ).to.deep.equal(["REQ-043", "REQ-044"]);

    // merge: REQ-043 also supersedes REQ-041
    graph.addRelationship({
      id: "r3",
      fromId: "REQ-043",
      targetId: "REQ-041",
      type: "supersedes",
    });
    expect(graph.getSuccessors("REQ-041").map((s) => s.id)).to.deep.equal([
      "REQ-043",
    ]);
  });

  it("flags self-supersession as a validation error", () => {
    const { graph } = setup();
    add(graph, "REQ-042", "requirement");
    graph.addRelationship({
      id: "r1",
      fromId: "REQ-042",
      targetId: "REQ-042",
      type: "supersedes",
    });
    expect(graph.validate().errors.some((e) => e.includes("Self-supersession")))
      .to.be.true;
  });

  it("flags supersession cycles as validation errors", () => {
    const { graph } = setup();
    add(graph, "A", "requirement");
    add(graph, "B", "requirement");
    graph.addRelationship({
      id: "r1",
      fromId: "A",
      targetId: "B",
      type: "supersedes",
    });
    graph.addRelationship({
      id: "r2",
      fromId: "B",
      targetId: "A",
      type: "supersedes",
    });
    expect(
      graph.validate().errors.some((e) => e.includes("Supersession cycle")),
    ).to.be.true;
  });

  it("warns (advisory) when a functional link targets a superseded item", () => {
    const { graph } = setup();
    add(graph, "REQ-042", "requirement");
    add(graph, "REQ-043", "requirement");
    add(graph, "DES-007", "design");
    graph.addRelationship({
      id: "r1",
      fromId: "REQ-043",
      targetId: "REQ-042",
      type: "supersedes",
    });
    graph.addRelationship({
      id: "r2",
      fromId: "DES-007",
      targetId: "REQ-042",
      type: "addresses",
    });

    const result = graph.validate();
    const stale = result.warnings.filter((w) => w.type === "stale_link");
    expect(stale).to.have.lengthOf(1);
    expect(stale[0].message).to.include("REQ-043");
    // supersedes itself is not flagged as stale
    expect(stale[0].message).to.not.include("supersedes");
  });

  it("warns about a functional link authored with the superseded item as source", () => {
    // `verifies` is declared `requirement.test.verified_by`, so authoring
    // `verifies:REQ-042[]` on a test stores the requirement as the edge's
    // source. The stale-link check must see it anyway.
    const { graph } = setup();
    add(graph, "REQ-042", "requirement");
    add(graph, "REQ-043", "requirement");
    add(graph, "TST-008", "test");
    graph.addRelationship({
      id: "r1",
      fromId: "REQ-043",
      targetId: "REQ-042",
      type: "supersedes",
    });
    // Stored edge is REQ-042 -> TST-008 : verified_by (the canonical primary).
    graph.addRelationship({
      id: "r2",
      fromId: "REQ-042",
      targetId: "TST-008",
      type: "verified_by",
    });

    const result = graph.validate();
    const stale = result.warnings.filter((w) => w.type === "stale_link");
    expect(
      stale,
      "a link stored with the superseded item as source must still warn",
    ).to.have.lengthOf(1);
    expect(stale[0].message).to.include("REQ-042");
    expect(stale[0].message).to.include("REQ-043");
  });

  it("does not treat a source-side functional link as absent when judging orphaned", () => {
    const { graph } = setup();
    add(graph, "REQ-042", "requirement");
    add(graph, "REQ-043", "requirement");
    add(graph, "TST-008", "test");
    graph.addRelationship({
      id: "r1",
      fromId: "REQ-043",
      targetId: "REQ-042",
      type: "supersedes",
    });
    graph.addRelationship({
      id: "r2",
      fromId: "REQ-042",
      targetId: "TST-008",
      type: "verified_by",
    });

    // REQ-042 is verified by TST-008, so it is not orphaned.
    expect(graph.isOrphaned("REQ-042")).to.be.false;
  });

  it("excludes superseded items from current-item queries and matrices", () => {
    const { graph, loader } = setup();
    add(graph, "REQ-042", "requirement");
    add(graph, "REQ-043", "requirement");
    add(graph, "DES-007", "design");
    graph.addRelationship({
      id: "r1",
      fromId: "REQ-043",
      targetId: "REQ-042",
      type: "supersedes",
    });
    graph.addRelationship({
      id: "r2",
      fromId: "DES-007",
      targetId: "REQ-043",
      type: "addresses",
    });

    expect(
      graph.getCurrentItemsByRole("requirement").map((i) => i.id),
    ).to.deep.equal(["REQ-043"]);

    const matrix = new MatrixGenerator(graph, loader).generateMatrix(
      "req-matrix",
    );
    expect(matrix.rows.map((r) => r.rowId)).to.deep.equal(["REQ-043"]);
  });

  it("does not warn about a stale link a successor already carries", () => {
    const { graph } = setup();
    add(graph, "REQ-042", "requirement");
    add(graph, "REQ-043", "requirement");
    add(graph, "REQ-044", "requirement");
    graph.addRelationship({
      id: "r1",
      fromId: "REQ-043",
      targetId: "REQ-042",
      type: "supersedes",
    });
    // The superseded item refines REQ-044, and its successor refines it too:
    // the successor owns the edge, so the redundant copy is not flagged.
    graph.addRelationship({
      id: "r2",
      fromId: "REQ-042",
      targetId: "REQ-044",
      type: "refines",
    });
    graph.addRelationship({
      id: "r3",
      fromId: "REQ-043",
      targetId: "REQ-044",
      type: "refines",
    });

    const stale = graph
      .validate()
      .warnings.filter((w) => w.type === "stale_link");
    expect(stale).to.have.lengthOf(0);
  });

  it("still warns when no successor carries the stale link", () => {
    const { graph } = setup();
    add(graph, "REQ-042", "requirement");
    add(graph, "REQ-043", "requirement");
    add(graph, "REQ-044", "requirement");
    add(graph, "REQ-045", "requirement");
    graph.addRelationship({
      id: "r1",
      fromId: "REQ-043",
      targetId: "REQ-042",
      type: "supersedes",
    });
    // The superseded item refines REQ-044, but the successor refines REQ-045
    // instead: REQ-042's edge is the only record of the REQ-044 link.
    graph.addRelationship({
      id: "r2",
      fromId: "REQ-042",
      targetId: "REQ-044",
      type: "refines",
    });
    graph.addRelationship({
      id: "r3",
      fromId: "REQ-043",
      targetId: "REQ-045",
      type: "refines",
    });

    const stale = graph
      .validate()
      .warnings.filter((w) => w.type === "stale_link");
    expect(stale).to.have.lengthOf(1);
    expect(stale[0].message).to.include("REQ-044");
  });

  it("reports the same inheritance verdict through linkInheritance", () => {
    const { graph } = setup();
    add(graph, "REQ-042", "requirement");
    add(graph, "REQ-043", "requirement");
    add(graph, "REQ-044", "requirement");
    graph.addRelationship({
      id: "r1",
      fromId: "REQ-043",
      targetId: "REQ-042",
      type: "supersedes",
    });
    graph.addRelationship({
      id: "r2",
      fromId: "REQ-042",
      targetId: "REQ-044",
      type: "refines",
    });
    graph.addRelationship({
      id: "r3",
      fromId: "REQ-043",
      targetId: "REQ-044",
      type: "refines",
    });

    const edge = graph
      .getFunctionalLinksInvolving("REQ-042")
      .find((r) => r.type === "refines");
    expect(edge).to.not.be.undefined;
    expect(graph.linkInheritance(edge!, "REQ-042")).to.deep.equal({
      verdict: "inherited",
      carriers: ["REQ-043"],
    });
  });
});
