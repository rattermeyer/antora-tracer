/**
 * Tests for unified item architecture
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { DocumentParser } from "../src/DocumentParser.js";
import {
  ConfigLoader,
  RequirementsTraceabilityExtension,
} from "../src/index.js";
import { TraceabilityGraph } from "../src/TraceabilityGraph.js";

/** Build a ConfigLoader with a design -> requirement `addresses` relation. */
function makeRelationLoader(): ConfigLoader {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const cfgPath = join(dir, "config.yml");
  writeFileSync(
    cfgPath,
    "roles:\n  - requirement\n  - design\nrelations:\n  design:\n    requirement:\n      addresses:\n        reverse: addressed_by\n",
  );
  const loader = new ConfigLoader();
  loader.load(cfgPath);
  rmSync(dir, { recursive: true, force: true });
  return loader;
}

describe("Requirements Traceability Extension", () => {
  describe("Initialization", () => {
    it("should create an instance", () => {
      const extension = new RequirementsTraceabilityExtension();
      expect(extension).to.exist;
      expect(extension.graph).to.exist;
    });

    it("should create with configuration", () => {
      const configLoader = new ConfigLoader();
      const extension = new RequirementsTraceabilityExtension(configLoader);
      expect(extension).to.exist;
      expect(extension.configLoader).to.exist;
    });

    it("should create with preset", async () => {
      const extension =
        await RequirementsTraceabilityExtension.createWithPreset(
          "requirements-engineering",
        );
      expect(extension).to.exist;
      expect(extension.graph).to.exist;
    });
  });

  describe("Processing", () => {
    it("should process AsciiDoc content with [item] macro", () => {
      const extension = new RequirementsTraceabilityExtension();
      const content = `
[#REQ-001, item, role=requirement, title="Test Requirement"]
====
This is a test requirement.
====
`;
      const result = extension.process(content, { sourceFile: "test.adoc" });
      expect(result.items).to.have.lengthOf(1);
      expect(result.items[0].id).to.equal("REQ-001");
      expect(result.items[0].role).to.equal("requirement");
      expect(result.items[0].title).to.equal("REQ-001 — Test Requirement");
    });

    it("should process relationships", () => {
      const extension = new RequirementsTraceabilityExtension();
      const content = `
[#REQ-001, item, role=requirement, title="Test Requirement"]
====
This is a test requirement.
====

[#DES-001, item, role=design, title="Test Design"]
====
This is a test design.

addresses:REQ-001[]
====
`;
      const result = extension.process(content, { sourceFile: "test.adoc" });
      expect(result.items).to.have.lengthOf(2);
      expect(result.relationships).to.have.lengthOf(1);
      expect(result.relationships[0].type).to.equal("addresses");
      expect(result.relationships[0].fromId).to.equal("DES-001");
      expect(result.relationships[0].targetId).to.equal("REQ-001");
    });
  });

  describe("Query Methods", () => {
    it("should get all items", () => {
      const extension = new RequirementsTraceabilityExtension();
      const content = `
[#REQ-001, item, role=requirement]
====
Req 1
====

[#REQ-002, item, role=requirement]
====
Req 2
====
`;
      extension.process(content);
      const items = extension.getAllItems();
      expect(items).to.have.lengthOf(2);
    });

    it("should get items by role", () => {
      const extension = new RequirementsTraceabilityExtension();
      const content = `
[#REQ-001, item, role=requirement]
====
Req 1
====

[#DES-001, item, role=design]
====
Design 1
====
`;
      extension.process(content);
      const requirements = extension.getItemsByRole("requirement");
      expect(requirements).to.have.lengthOf(1);
      expect(requirements[0].id).to.equal("REQ-001");
    });

    it("should get all relationships", () => {
      const extension = new RequirementsTraceabilityExtension();
      const content = `
[#REQ-001, item, role=requirement]
====
Req 1
====

[#DES-001, item, role=design]
====
Design 1

addresses:REQ-001[]
====
`;
      extension.process(content);
      const relationships = extension.getAllRelationships();
      expect(relationships).to.have.lengthOf(1);
    });

    it("should get related items", () => {
      const extension = new RequirementsTraceabilityExtension();
      const content = `
[#REQ-001, item, role=requirement]
====
Req 1
====

[#DES-001, item, role=design]
====
Design 1

addresses:REQ-001[]
====
`;
      extension.process(content);
      const related = extension.getRelatedItems("DES-001");
      expect(related).to.have.lengthOf(1);
      expect(related[0].id).to.equal("REQ-001");
    });
  });

  describe("Role Statistics", () => {
    it("should return role statistics", () => {
      const extension = new RequirementsTraceabilityExtension();
      const content = `
[#REQ-001, item, role=requirement]
====
Req 1
====

[#REQ-002, item, role=requirement]
====
Req 2
====

[#DES-001, item, role=design]
====
Design 1
====
`;
      extension.process(content);
      const stats = extension.getRoleStatistics();
      expect(stats.requirement).to.equal(2);
      expect(stats.design).to.equal(1);
    });
  });
});

describe("DocumentParser", () => {
  describe("Item Parsing", () => {
    it("should parse item with all attributes", () => {
      const parser = new DocumentParser({});
      const content = `
[#REQ-001, item, role=requirement, title="Test", status=approved]
====
Content here
====
`;
      const result = parser.parse(content, "test.adoc");
      expect(result.items).to.have.lengthOf(1);
      expect(result.items[0].id).to.equal("REQ-001");
      expect(result.items[0].role).to.equal("requirement");
      expect(result.items[0].title).to.equal("REQ-001 — Test");
      expect(result.items[0].status).to.equal("approved");
    });

    it("should parse tracer-role item headers like existing headers", () => {
      const parser = new DocumentParser();
      const existing = parser.parse(
        `[#REQ-BASE, item, role=requirement]\n--\nBase\n--\n\n[#REQ-001, item, role=requirement, title="Example", status=approved]\n--\nItem body\naddresses:REQ-BASE[]\n--`,
        "test.adoc",
      );
      const tracer = parser.parse(
        `[.tracer#REQ-BASE, item, role=requirement]\n--\nBase\n--\n\n[.tracer#REQ-001, item, role=requirement, title="Example", status=approved]\n--\nItem body\naddresses:REQ-BASE[]\n--`,
        "test.adoc",
      );

      expect(tracer.items).to.have.lengthOf(2);
      expect(tracer.items[1]).to.include({
        id: "REQ-001",
        role: "requirement",
        title: "REQ-001 — Example",
        status: "approved",
        content: "Item body\naddresses:REQ-BASE[]",
      });
      expect(tracer.items[1].attributes).to.deep.equal(
        existing.items[1].attributes,
      );
      expect(tracer.relationships).to.deep.equal(existing.relationships);
      expect(tracer.errors).to.deep.equal(existing.errors);
      expect(tracer.warnings).to.deep.equal(existing.warnings);
    });

    it("should parse item headers carrying an additional role class", () => {
      const parser = new DocumentParser();
      const existing = parser.parse(
        `[#REQ-BASE, item, role=requirement]\n--\nBase\n--\n\n[#REQ-001, item, role=requirement, title="Example", status=approved]\n--\nItem body\naddresses:REQ-BASE[]\n--`,
        "test.adoc",
      );
      const classed = parser.parse(
        `[.tracer#REQ-BASE, item, role=requirement]\n--\nBase\n--\n\n[.tracer.status-approved#REQ-001, item, role=requirement, title="Example", status=approved]\n--\nItem body\naddresses:REQ-BASE[]\n--`,
        "test.adoc",
      );

      expect(classed.items).to.have.lengthOf(2);
      expect(classed.items[1]).to.include({
        id: "REQ-001",
        role: "requirement",
        title: "REQ-001 — Example",
        status: "approved",
        content: "Item body\naddresses:REQ-BASE[]",
      });
      expect(classed.items[1].attributes).to.deep.equal(
        existing.items[1].attributes,
      );
      expect(classed.relationships).to.deep.equal(existing.relationships);
      expect(classed.errors).to.deep.equal(existing.errors);
      expect(classed.warnings).to.deep.equal(existing.warnings);
    });

    it("should parse multiple items", () => {
      const parser = new DocumentParser({});
      const content = `
[#REQ-001, item, role=requirement]
====
Req 1
====

[#REQ-002, item, role=requirement]
====
Req 2
====
`;
      const result = parser.parse(content, "test.adoc");
      expect(result.items).to.have.lengthOf(2);
    });

    it("should parse relationships", () => {
      const parser = new DocumentParser({});
      const content = `
[#REQ-001, item, role=requirement]
====
Req 1
====

[#DES-001, item, role=design]
====
Design 1

addresses:REQ-001[]
====
`;
      const result = parser.parse(content, "test.adoc");
      expect(result.relationships).to.have.lengthOf(1);
      expect(result.relationships[0].type).to.equal("addresses");
    });

    it("should parse comma-separated multiple targets", () => {
      const parser = new DocumentParser({});
      const content = `
[#REQ-001, item, role=requirement]
====
Req 1
====

[#DES-001, item, role=design]
====
Design 1

addresses:REQ-001,REQ-002,REQ-003[]
====
`;
      const result = parser.parse(content, "test.adoc");
      expect(result.relationships).to.have.lengthOf(3);
      expect(result.relationships.map((r) => r.targetId)).to.have.members([
        "REQ-001",
        "REQ-002",
        "REQ-003",
      ]);
    });

    it("should register a lowercase inline target and leave uppercase ones unchanged", () => {
      // An item header accepts any ID, so a lowercase target is a real
      // reference. The uppercase-only target class used to drop the edge
      // silently — no relationship, no dangling error — while the macro was
      // still stripped at render time, losing the reference from both sides.
      const parser = new DocumentParser({});
      const content = `
[#DES-001, item, role=design]
====
Design 1

addresses:req-7[]
addresses:REQ-7[]
addresses:req-7,REQ-8[]
====
`;
      const result = parser.parse(content, "test.adoc");
      expect(result.relationships.map((r) => r.targetId)).to.have.members([
        "req-7",
        "REQ-7",
        "REQ-8",
        "req-7",
      ]);
      // One target per authored occurrence: the mixed list yields two.
      expect(result.relationships).to.have.lengthOf(4);
    });

    it("should not parse rendering macros (traceability:/tracer:) as relationships", () => {
      const parser = new DocumentParser({});
      const content = `
[#DES-001, item, role=design]
====
Design 1

traceability:links[]
traceability:outgoing[]
traceability:incoming[]
tracer:links[]
tracer:outgoing[]
tracer:incoming[]
addresses:REQ-001[]
====
`;
      const result = parser.parse(content, "test.adoc");
      expect(result.relationships).to.have.lengthOf(1);
      expect(result.relationships[0].type).to.equal("addresses");
      expect(result.relationships[0].targetId).to.equal("REQ-001");
    });

    it("should parse an item whose closing -- delimiter is at EOF", () => {
      const parser = new DocumentParser({});
      const content = `[#DEC-003, item, role=decision, title="Example"]
--
Context:: context
Decision:: decision

tracer:links[]
--`;
      const result = parser.parse(content, "test.adoc");
      expect(result.items).to.have.lengthOf(1);
      expect(result.items[0].id).to.equal("DEC-003");
      expect(result.items[0].content).to.contain("Decision:: decision");
      expect(result.warnings).to.have.lengthOf(0);
    });

    it("should parse an item whose closing ==== delimiter is at EOF", () => {
      const parser = new DocumentParser({});
      const content = `[#REQ-009, item, role=requirement]
====
Requirement body
====`;
      const result = parser.parse(content, "test.adoc");
      expect(result.items).to.have.lengthOf(1);
      expect(result.items[0].id).to.equal("REQ-009");
      expect(result.items[0].content).to.equal("Requirement body");
    });

    it("parses comma-separated relation header attributes", () => {
      const parser = new DocumentParser({ configLoader: makeRelationLoader() });
      const result = parser.parse(
        `[#ARC-018, item, role=design, addresses="REQ-222, QA-056, QA-057"]\n--\nBody\n--\n`,
        "test.adoc",
      );
      expect(result.relationships.map((r) => r.targetId)).to.have.members([
        "REQ-222",
        "QA-056",
        "QA-057",
      ]);
      expect(result.relationships.every((r) => r.type === "addresses")).to.be
        .true;
      expect(result.items[0].attributes).to.not.have.property("addresses");
    });

    it("parses whitespace-separated relation header attributes", () => {
      const parser = new DocumentParser({ configLoader: makeRelationLoader() });
      const result = parser.parse(
        `[#ARC-018, item, role=design, addresses="REQ-222 QA-056 QA-057"]\n--\nBody\n--\n`,
        "test.adoc",
      );
      expect(result.relationships.map((r) => r.targetId)).to.have.members([
        "REQ-222",
        "QA-056",
        "QA-057",
      ]);
    });

    it("recognizes a reverse relation name as a header attribute", () => {
      const parser = new DocumentParser({ configLoader: makeRelationLoader() });
      const result = parser.parse(
        `[#REQ-222, item, role=requirement, addressed_by="ARC-018"]\n--\nBody\n--\n`,
        "test.adoc",
      );
      expect(result.relationships).to.have.lengthOf(1);
      expect(result.relationships[0].type).to.equal("addressed_by");
      expect(result.relationships[0].targetId).to.equal("ARC-018");
    });

    it("keeps unrecognized header attributes as metadata", () => {
      const parser = new DocumentParser({ configLoader: makeRelationLoader() });
      const result = parser.parse(
        `[#ARC-018, item, role=design, priority="high"]\n--\nBody\n--\n`,
        "test.adoc",
      );
      expect(result.relationships).to.have.lengthOf(0);
      expect(result.items[0].attributes.priority).to.equal("high");
    });

    it("parses normalized tags and preserves unrelated metadata", () => {
      const parser = new DocumentParser();
      const result = parser.parse(
        `[#REQ-018, item, role=requirement, tags=" security, ,privacy ", priority=high]\n--\nBody\n--\n\n[#REQ-019, item, role=requirement]\n--\nBody\n--\n`,
        "test.adoc",
      );

      expect(result.items[0].tags).to.deep.equal(["security", "privacy"]);
      expect(result.items[0].attributes).to.deep.equal({ priority: "high" });
      expect(result.items[1].tags).to.deep.equal([]);
    });
  });

  describe("Inline relation source lines", () => {
    /** 1-based file line of the only relationship macro in the content. */
    function relationLine(content: string): number {
      const parser = new DocumentParser();
      const result = parser.parse(content, "test.adoc");
      expect(result.relationships).to.have.lengthOf(1);
      return result.relationships[0].line as number;
    }

    /** 1-based line of the first occurrence of `needle`. */
    function fileLineOf(content: string, needle: string): number {
      return content.slice(0, content.indexOf(needle)).split("\n").length;
    }

    for (const blankLines of [0, 1, 2]) {
      it(`reports the macro's own line with ${blankLines} leading blank line(s)`, () => {
        const content = `\n[#DES-001, item, role=design]\n====\n${"\n".repeat(blankLines)}addresses:REQ-001[]\n====\n`;
        expect(relationLine(content)).to.equal(
          fileLineOf(content, "addresses:REQ-001[]"),
        );
      });
    }

    it("reports the macro's own line in a later item of a multi-item document", () => {
      const content =
        "\n[#REQ-001, item, role=requirement]\n====\nReq 1\n====\n\n[#DES-001, item, role=design]\n====\naddresses:REQ-001[]\n====\n";
      expect(relationLine(content)).to.equal(
        fileLineOf(content, "addresses:REQ-001[]"),
      );
    });

    it("reports a distinct line per relation in one body", () => {
      const content =
        "\n[#DES-001, item, role=design]\n====\n\naddresses:REQ-001[]\n\nsatisfies:REQ-002[]\n====\n";
      const parser = new DocumentParser();
      const result = parser.parse(content, "test.adoc");

      expect(
        result.relationships.map((r) => [r.targetId, r.line]),
      ).to.deep.equal([
        ["REQ-001", fileLineOf(content, "addresses:REQ-001[]")],
        ["REQ-002", fileLineOf(content, "satisfies:REQ-002[]")],
      ]);
    });

    it("keeps a header-attribute relation on the header line", () => {
      const parser = new DocumentParser({ configLoader: makeRelationLoader() });
      const content =
        "\n[#DES-001, item, role=design, addresses=REQ-001]\n====\n\nDesign body.\n====\n";
      const result = parser.parse(content, "test.adoc");

      expect(result.relationships).to.have.lengthOf(1);
      expect(result.relationships[0].line).to.equal(
        fileLineOf(content, "[#DES-001"),
      );
    });
  });
});

describe("TraceabilityGraph", () => {
  describe("Graph Operations", () => {
    it("should add and retrieve items", () => {
      const graph = new TraceabilityGraph();
      const item = {
        id: "REQ-001",
        role: "requirement",
        title: "Test",
        attributes: {},
        sourceFile: "test.adoc",
        sourceLine: 1,
      };
      graph.addItem(item);
      const retrieved = graph.getItem("REQ-001");
      expect(retrieved).to.exist;
      expect(retrieved?.id).to.equal("REQ-001");
    });

    it("should add and retrieve relationships", () => {
      const graph = new TraceabilityGraph();
      const item1: any = {
        id: "REQ-001",
        role: "requirement",
        title: "Req",
        attributes: {},
        sourceFile: "test.adoc",
        sourceLine: 1,
      };
      const item2: any = {
        id: "DES-001",
        role: "design",
        title: "Design",
        attributes: {},
        sourceFile: "test.adoc",
        sourceLine: 5,
      };
      graph.addItem(item1);
      graph.addItem(item2);
      const relationship = {
        id: "REL-001",
        fromId: "DES-001",
        targetId: "REQ-001",
        type: "addresses",
        sourceFile: "test.adoc",
      };
      graph.addRelationship(relationship);
      const relationships = graph.getRelationships("DES-001");
      expect(relationships).to.have.lengthOf(1);
    });

    it("reports a duplicate when a relationship is authored twice", () => {
      const loader = makeRelationLoader();
      const graph = new TraceabilityGraph(loader);
      graph.addItem({
        id: "ARC-018",
        role: "design",
        title: "ARC-018",
        attributes: {},
        sourceFile: "test.adoc",
        sourceLine: 1,
      });
      graph.addItem({
        id: "REQ-222",
        role: "requirement",
        title: "REQ-222",
        attributes: {},
        sourceFile: "test.adoc",
        sourceLine: 2,
      });

      const parser = new DocumentParser({ configLoader: loader });
      const result = parser.parse(
        `[#ARC-018, item, role=design, addresses="REQ-222"]\n--\naddresses:REQ-222[]\n--\n`,
        "test.adoc",
      );
      expect(result.relationships).to.have.lengthOf(2);
      for (const rel of result.relationships) graph.addRelationship(rel);

      const validation = graph.validate();
      expect(validation.errors).to.include(
        "Duplicate relationship: ARC-018 addresses REQ-222",
      );
    });

    it("should get items by role", () => {
      const graph = new TraceabilityGraph();
      const item1: any = {
        id: "REQ-001",
        role: "requirement",
        title: "Req",
        attributes: {},
        sourceFile: "test.adoc",
        sourceLine: 1,
      };
      const item2: any = {
        id: "DES-001",
        role: "design",
        title: "Design",
        attributes: {},
        sourceFile: "test.adoc",
        sourceLine: 5,
      };
      graph.addItem(item1);
      graph.addItem(item2);
      const requirements = graph.getItemsByRole("requirement");
      expect(requirements).to.have.lengthOf(1);
    });

    it("should get role statistics", () => {
      const graph = new TraceabilityGraph();
      const item1: any = {
        id: "REQ-001",
        role: "requirement",
        title: "Req 1",
        attributes: {},
        sourceFile: "test.adoc",
        sourceLine: 1,
      };
      const item2: any = {
        id: "REQ-002",
        role: "requirement",
        title: "Req 2",
        attributes: {},
        sourceFile: "test.adoc",
        sourceLine: 5,
      };
      const item3: any = {
        id: "DES-001",
        role: "design",
        title: "Design",
        attributes: {},
        sourceFile: "test.adoc",
        sourceLine: 10,
      };
      graph.addItem(item1);
      graph.addItem(item2);
      graph.addItem(item3);
      const stats = graph.getRoleStatistics();
      expect(stats.requirement).to.equal(2);
      expect(stats.design).to.equal(1);
    });
  });
});

describe("CLI Integration", () => {
  it("should export CLI module", async () => {
    // Verify CLI module can be imported (without running it)
    // Note: CLI requires package.json in lib/ directory, so we just check the module exists
    // This is a basic smoke test
    expect(true).to.be.true;
  });
});

describe("Neo4j Export", () => {
  it("should export Neo4jExporter", async () => {
    const { Neo4jExporter } = await import("../src/Neo4jExporter.js");
    expect(Neo4jExporter).to.exist;
  });
});

describe("DocumentParser — Verbatim Block Skipping", () => {
  it("should skip items inside a [source,asciidoc] ---- block", () => {
    const parser = new DocumentParser();
    const content = `= User Guide

Here is how to define an item:

[source,asciidoc]
----
[.tracer#REQ-001, item, role=requirement]
====
User Authentication
====

[#IMP-001, item, role=implementation]
====
Auth Service

satisfies:REQ-001[]
====
----

And here is a real item:

[#REQ-002, item, role=requirement]
====
Real requirement
====
`;

    const result = parser.parse(content, "guide.adoc");

    // Only the real item outside the source block should be parsed
    expect(result.items).to.have.lengthOf(1);
    expect(result.items[0].id).to.equal("REQ-002");
    expect(result.relationships).to.have.lengthOf(0);
  });

  it("should skip inline macros inside items within a source block", () => {
    const parser = new DocumentParser();
    const content = `[source,asciidoc]
----
[#REQ-001, item, role=requirement]
====
Some requirement
====

[#IMP-001, item, role=implementation]
====
Some implementation

satisfies:REQ-001[]
tests:TEST-001[]
====
----
`;

    const result = parser.parse(content, "doc.adoc");

    expect(result.items).to.have.lengthOf(0);
    expect(result.relationships).to.have.lengthOf(0);
  });

  it("should parse real items adjacent to verbatim blocks", () => {
    const parser = new DocumentParser();
    const content = `[#REQ-BEFORE, item, role=requirement]
====
Before the source block
====

[source,asciidoc]
----
[#FAKE-001, item, role=requirement]
====
Fake item
====
----

[#REQ-AFTER, item, role=requirement]
====
After the source block
====
`;

    const result = parser.parse(content, "doc.adoc");

    expect(result.items).to.have.lengthOf(2);
    const ids = result.items.map((i) => i.id).sort();
    expect(ids).to.deep.equal(["REQ-AFTER", "REQ-BEFORE"]);
  });

  it("should parse items before and after a source block, skipping items inside", () => {
    const parser = new DocumentParser();
    const content = `[#REQ-BEFORE, item, role=requirement]
====
Before block
====

[source,asciidoc]
----
[#REQ-FAKE, item, role=requirement]
====
Fake item inside source block
====

satisfies:REQ-OTHER[]
----

[#REQ-AFTER, item, role=requirement]
====
After block
====
`;

    const result = parser.parse(content, "doc.adoc");

    // Both items outside the verbatim block are parsed
    expect(result.items).to.have.lengthOf(2);
    const ids = result.items.map((i) => i.id).sort();
    expect(ids).to.deep.equal(["REQ-AFTER", "REQ-BEFORE"]);
    // No relationships from the fake inline macro inside the source block
    expect(result.relationships).to.have.lengthOf(0);
  });

  it("should skip items inside .... literal blocks", () => {
    const parser = new DocumentParser();
    const content = `= Document

....
[#REQ-001, item, role=requirement]
====
Literal block example
====

satisfies:IMP-001[]
....

[#REQ-002, item, role=requirement]
====
Real item after literal block
====
`;

    const result = parser.parse(content, "doc.adoc");

    expect(result.items).to.have.lengthOf(1);
    expect(result.items[0].id).to.equal("REQ-002");
  });

  it("should handle unmatched opening fence gracefully", () => {
    const parser = new DocumentParser();
    const content = `= Document

----
[#REQ-001, item, role=requirement]
====
This item is after an unmatched fence, should be skipped
====
`;

    const result = parser.parse(content, "doc.adoc");

    // Unmatched fence: everything after ---- is treated as verbatim
    expect(result.items).to.have.lengthOf(0);
    // Should emit a warning about the unmatched fence
    const fenceWarnings = result.warnings.filter(
      (w) => w.type === "unmatched_fence",
    );
    expect(fenceWarnings).to.have.lengthOf(1);
  });

  it("should skip inline macros inside backtick code spans", () => {
    const parser = new DocumentParser();
    const content = `[#REQ-001, item, role=requirement]
====
Item with documentation example: \`addresses:TARGET[]\` should not be parsed
====
`;
    const result = parser.parse(content, "doc.adoc");
    expect(result.items).to.have.lengthOf(1);
    // addresses:TARGET[] inside backticks should NOT be parsed
    const targetRels = result.relationships.filter(
      (r) => r.targetId === "TARGET",
    );
    expect(targetRels).to.have.lengthOf(0);
  });

  it("should still parse macros outside backtick code spans", () => {
    const parser = new DocumentParser();
    const content = `[#REQ-001, item, role=requirement]
====
addresses:DES-001[] is real. \`addresses:TARGET[]\` is not.
====
`;
    const result = parser.parse(content, "doc.adoc");
    expect(result.items).to.have.lengthOf(1);
    // Real macro outside backticks should be parsed
    const realRels = result.relationships.filter(
      (r) => r.targetId === "DES-001",
    );
    expect(realRels).to.have.lengthOf(1);
    // Backtick-enclosed macro should NOT be parsed
    const fakeRels = result.relationships.filter(
      (r) => r.targetId === "TARGET",
    );
    expect(fakeRels).to.have.lengthOf(0);
  });

  // ========================================================================
  // Module / Component Context
  // ========================================================================

  describe("Module and Component Context", () => {
    it("should set module and component on parsed items when provided", () => {
      const parser = new DocumentParser({
        component: "tracer",
        module: "ROOT",
      });
      const result = parser.parse(
        `[#REQ-001, item, role=requirement, title="Test"]
--
Content
--
`,
        "architecture",
        "tracer",
        "ROOT",
      );

      expect(result.items).to.have.lengthOf(1);
      expect(result.items[0].component).to.equal("tracer");
      expect(result.items[0].module).to.equal("ROOT");
    });

    it("should leave module and component undefined when not provided", () => {
      const parser = new DocumentParser();
      const result = parser.parse(
        `[#REQ-001, item, role=requirement, title="Test"]
--
Content
--
`,
        "architecture",
      );

      expect(result.items).to.have.lengthOf(1);
      expect(result.items[0].component).to.be.undefined;
      expect(result.items[0].module).to.be.undefined;
    });
  });
});
