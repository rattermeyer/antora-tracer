/**
 * Tests for baselined-item immutability: an item whose body changed after it
 * was baselined, without a superseding successor, is reported.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { ConfigLoader } from "../src/config/TraceabilityConfig.js";
import { diffGraphLike, immutabilityViolations } from "../src/GraphDiff.js";
import {
  deserializeSnapshot,
  serializeSnapshot,
} from "../src/GraphSnapshot.js";
import { TraceabilityGraph } from "../src/TraceabilityGraph.js";

const CONFIG = [
  "roles: [requirement, design]",
  "workflow:",
  "  requirement:",
  "    states: [draft, approved, superseded]",
  "    transitions:",
  "      draft: [approved]",
  "      approved: [superseded]",
  "      superseded: []",
  "    baselined: [approved]",
  "relations:",
  "  requirement:",
  "    requirement:",
  "      supersedes:",
  "        reverse: superseded_by",
].join("\n");

function loadConfig(text = CONFIG): ConfigLoader {
  const dir = mkdtempSync(join(tmpdir(), "immutability-"));
  const path = join(dir, "config.yml");
  writeFileSync(path, text);
  const loader = new ConfigLoader();
  loader.load(path);
  rmSync(dir, { recursive: true, force: true });
  return loader;
}

function graph(): TraceabilityGraph {
  return new TraceabilityGraph();
}

function item(
  g: TraceabilityGraph,
  id: string,
  status: string,
  content: string,
  extra: Record<string, unknown> = {},
): void {
  g.addItem({
    id,
    role: "requirement",
    status,
    title: id,
    content,
    attributes: {},
    sourceFile: "t.adoc",
    ...extra,
  });
}

function snapshotOf(g: TraceabilityGraph) {
  return deserializeSnapshot(serializeSnapshot(g));
}

describe("baselined item immutability", () => {
  it("reports a body change on a baselined item", () => {
    const prev = graph();
    const next = graph();
    item(prev, "REQ-001", "approved", "The system SHALL do A.");
    item(next, "REQ-001", "approved", "The system SHALL do B.");

    const v = immutabilityViolations(prev, next, loadConfig().getConfig());
    expect(v).to.deep.equal([
      { id: "REQ-001", role: "requirement", changedFields: ["content"] },
    ]);
  });

  it("does not report a superseded item", () => {
    const prev = graph();
    const next = graph();
    item(prev, "REQ-001", "approved", "The system SHALL do A.");
    item(next, "REQ-001", "superseded", "The system SHALL do B.");
    item(next, "REQ-002", "approved", "The system SHALL do B properly.");
    next.addRelationship({
      id: "r1",
      fromId: "REQ-002",
      targetId: "REQ-001",
      type: "supersedes",
    });

    const v = immutabilityViolations(prev, next, loadConfig().getConfig());
    expect(v).to.deep.equal([]);
  });

  it("does not report an unbaselined item", () => {
    const prev = graph();
    const next = graph();
    item(prev, "REQ-001", "draft", "The system SHALL do A.");
    item(next, "REQ-001", "draft", "The system SHALL do B.");

    const v = immutabilityViolations(prev, next, loadConfig().getConfig());
    expect(v).to.deep.equal([]);
  });

  it("does not report a metadata-only change", () => {
    const prev = graph();
    const next = graph();
    item(prev, "REQ-001", "approved", "Same body.", { attributes: { a: "1" } });
    item(next, "REQ-001", "approved", "Same body.", { attributes: { a: "2" } });

    const v = immutabilityViolations(prev, next, loadConfig().getConfig());
    expect(v).to.deep.equal([]);
  });

  it("reports a title change on a baselined item", () => {
    const prev = graph();
    const next = graph();
    item(prev, "REQ-001", "approved", "Body.");
    item(next, "REQ-001", "approved", "Body.");
    next.getItem("REQ-001")!.title = "Renamed";

    const v = immutabilityViolations(prev, next, loadConfig().getConfig());
    expect(v.map((x) => x.changedFields)).to.deep.equal([["title"]]);
  });

  it("is inert when no role declares baselined", () => {
    const prev = graph();
    const next = graph();
    item(prev, "REQ-001", "approved", "The system SHALL do A.");
    item(next, "REQ-001", "approved", "The system SHALL do B.");

    const v = immutabilityViolations(
      prev,
      next,
      loadConfig(CONFIG.replace("    baselined: [approved]\n", "")).getConfig(),
    );
    expect(v).to.deep.equal([]);
  });

  it("compares a graph against a snapshot", () => {
    const prev = graph();
    item(prev, "REQ-001", "approved", "The system SHALL do A.");
    const snapshot = snapshotOf(prev);
    const next = graph();
    item(next, "REQ-001", "approved", "The system SHALL do B.");

    const delta = diffGraphLike(snapshot, next);
    expect(delta.items.map((d) => d.kind)).to.deep.equal(["modified"]);
    const v = immutabilityViolations(snapshot, next, loadConfig().getConfig());
    expect(v.map((x) => x.id)).to.deep.equal(["REQ-001"]);
  });
});

describe("baselined config validation", () => {
  it("rejects a baselined state that is not declared", () => {
    expect(() =>
      loadConfig(
        [
          "roles: [requirement]",
          "workflow:",
          "  requirement:",
          "    states: [draft, approved]",
          "    baselined: [frozen]",
        ].join("\n"),
      ),
    ).to.throw(/baselined names 'frozen'/);
  });
});
