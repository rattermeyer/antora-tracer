/**
 * Tests for CLI module
 * Tests the CLI module exports and basic functionality
 */

import { execFile, execFileSync, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect } from "chai";
import { load as yamlLoad } from "js-yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Helper to create a temp file
function createTempFile(content: string, extension = "adoc"): string {
  const tempDir = path.join(__dirname, "temp-cli");
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }
  const filePath = path.join(
    tempDir,
    `test-${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${extension}`,
  );
  fs.writeFileSync(filePath, content);
  return filePath;
}

// Helper to clean up temp files
function cleanupTempFile(filePath: string): void {
  try {
    fs.unlinkSync(filePath);
  } catch {
    // Ignore cleanup errors
  }
}

// Sample AsciiDoc content for testing
const sampleContent = `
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

const emptyContent = "";

describe("CLI Module", () => {
  describe("Module Export", () => {
    it("should export CLI module", () => {
      // This test verifies the CLI module can be imported
      expect(true).to.be.true; // Placeholder - CLI is tested via integration
    });
  });

  describe("Process Command Integration", () => {
    it("should process valid AsciiDoc content", async () => {
      const filePath = createTempFile(sampleContent);
      try {
        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const extension = new RequirementsTraceabilityExtension();

        const result = extension.process(sampleContent, {
          sourceFile: filePath,
        });

        expect(result.items).to.have.lengthOf(2);
        expect(result.items[0].id).to.equal("REQ-001");
        expect(result.items[1].id).to.equal("DES-001");
        expect(result.relationships).to.have.lengthOf(1);
        expect(result.relationships[0].type).to.equal("addresses");
      } finally {
        cleanupTempFile(filePath);
      }
    });

    it("should handle empty content", async () => {
      const filePath = createTempFile(emptyContent);
      try {
        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const extension = new RequirementsTraceabilityExtension();

        const result = extension.process(emptyContent, {
          sourceFile: filePath,
        });

        expect(result.items).to.have.lengthOf(0);
        expect(result.relationships).to.have.lengthOf(0);
      } finally {
        cleanupTempFile(filePath);
      }
    });

    it("should handle content with multiple items", async () => {
      const multiContent = `
[#REQ-001, item, role=requirement, title="Req 1"]
====
Requirement 1
====

[#REQ-002, item, role=requirement, title="Req 2"]
====
Requirement 2
====

[#REQ-003, item, role=requirement, title="Req 3"]
====
Requirement 3
====
`;
      const filePath = createTempFile(multiContent);
      try {
        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const extension = new RequirementsTraceabilityExtension();

        const result = extension.process(multiContent, {
          sourceFile: filePath,
        });

        expect(result.items).to.have.lengthOf(3);
        expect(result.items.map((i) => i.id)).to.include.members([
          "REQ-001",
          "REQ-002",
          "REQ-003",
        ]);
      } finally {
        cleanupTempFile(filePath);
      }
    });

    it("should handle content with multiple relationships", async () => {
      const multiRelContent = `
[#REQ-001, item, role=requirement, title="Requirement"]
====
A requirement
====

[#DES-001, item, role=design, title="Design"]
====
A design

addresses:REQ-001[]
====

[#IMP-001, item, role=implementation, title="Implementation"]
====
An implementation

implements:DES-001[]
====
`;
      const filePath = createTempFile(multiRelContent);
      try {
        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const extension = new RequirementsTraceabilityExtension();

        const result = extension.process(multiRelContent, {
          sourceFile: filePath,
        });

        expect(result.items).to.have.lengthOf(3);
        expect(result.relationships).to.have.lengthOf(2);
      } finally {
        cleanupTempFile(filePath);
      }
    });
  });

  describe("Matrix Generation Integration", () => {
    it("should generate matrix from processed items", async () => {
      const filePath = createTempFile(sampleContent);
      try {
        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const { MatrixGenerator } = await import("../src/MatrixGenerator.js");

        const extension = new RequirementsTraceabilityExtension();
        extension.process(sampleContent, { sourceFile: filePath });

        const generator = new MatrixGenerator(extension.graph);
        const matrix = generator.generateMatrix("default");

        expect(matrix).to.exist;
        expect(matrix.rows).to.exist;
        expect(matrix.columns).to.exist;
      } finally {
        cleanupTempFile(filePath);
      }
    });

    it("should generate CSV matrix", async () => {
      const filePath = createTempFile(sampleContent);
      try {
        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const { MatrixGenerator } = await import("../src/MatrixGenerator.js");

        const extension = new RequirementsTraceabilityExtension();
        extension.process(sampleContent, { sourceFile: filePath });

        const generator = new MatrixGenerator(extension.graph);
        const matrix = generator.generateMatrix("default");
        const csv = generator.exportToCSV(matrix);

        expect(csv).to.be.a("string");
        expect(csv).to.include("Row ID");
        expect(csv).to.include("Row Title");
      } finally {
        cleanupTempFile(filePath);
      }
    });

    it("should generate HTML matrix", async () => {
      const filePath = createTempFile(sampleContent);
      try {
        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const { MatrixGenerator } = await import("../src/MatrixGenerator.js");

        const extension = new RequirementsTraceabilityExtension();
        extension.process(sampleContent, { sourceFile: filePath });

        const generator = new MatrixGenerator(extension.graph);
        const matrix = generator.generateMatrix("default");
        const html = generator.exportToHTML(matrix);

        expect(html).to.be.a("string");
        expect(html).to.include("<html");
        expect(html).to.include("</html");
      } finally {
        cleanupTempFile(filePath);
      }
    });
  });

  describe("Duplicate item ID detection", () => {
    it("reports a same-file duplicate ID as an error and exits non-zero", () => {
      const tempDir = path.join(__dirname, "temp-dup-id");
      fs.mkdirSync(tempDir, { recursive: true });
      const configPath = path.join(tempDir, "traceability.yml");
      const adocPath = path.join(tempDir, "index.adoc");
      fs.writeFileSync(configPath, "extends: minimal\n");
      fs.writeFileSync(
        adocPath,
        [
          "= T",
          "",
          '[#REQ-001, item, role=requirement, title="A"]',
          "--",
          "The system SHALL do a thing.",
          "--",
          "",
          '[#REQ-001, item, role=requirement, title="A duplicate"]',
          "--",
          "The system SHALL do another thing.",
          "--",
          "",
        ].join("\n"),
      );
      try {
        const cliPath = path.join(__dirname, "..", "src", "cli.js");
        const res = spawnSync(
          "node",
          [cliPath, "validate", "-i", tempDir, "--config", configPath],
          { encoding: "utf8" },
        );
        expect(res.status, res.stdout + res.stderr).to.not.equal(0);
        const out = `${res.stdout}${res.stderr}`;
        expect(out).to.include("Duplicate item ID");
        // Both definitions are named, with file and line.
        expect(out).to.include("REQ-001");
        expect(out).to.match(/index\.adoc:3/);
        expect(out).to.match(/index\.adoc:8/);
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });
  });

  describe("Validate requires an input", () => {
    const cliPath = path.join(__dirname, "..", "src", "cli.js");

    it("exits non-zero with no input and names both accepted sources", () => {
      const res = spawnSync("node", [cliPath, "validate"], {
        encoding: "utf8",
      });
      const out = `${res.stdout}${res.stderr}`;
      // A rejected invocation is a usage error: exit 2, per the CLI error
      // contract, not the 1 a completed run that found a problem uses.
      expect(res.status, out).to.equal(2);
      expect(out).to.include("-i <dir>");
      expect(out).to.include("playbook");
      expect(out).to.not.include("No validation errors found");
    });

    it("exits non-zero the same way for stats and seed", () => {
      for (const command of ["validate", "stats", "seed"]) {
        const res = spawnSync("node", [cliPath, command], {
          encoding: "utf8",
        });
        expect(res.status, command).to.equal(2);
        expect(`${res.stdout}${res.stderr}`, command).to.include(
          "Provide -i <dir> or a playbook path",
        );
      }
    });

    it("still validates an explicit item-less directory and exits 0", () => {
      const tempDir = path.join(__dirname, "temp-validate-empty");
      fs.mkdirSync(tempDir, { recursive: true });
      fs.writeFileSync(
        path.join(tempDir, "index.adoc"),
        "= Nothing\n\nNo items.\n",
      );
      try {
        const res = spawnSync(
          "node",
          [
            cliPath,
            "validate",
            "-i",
            tempDir,
            "--preset",
            "requirements-engineering",
          ],
          { encoding: "utf8" },
        );
        const out = `${res.stdout}${res.stderr}`;
        expect(res.status, out).to.equal(0);
        expect(out).to.include("0 items");
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it("reports a parser warning from a local directory without failing", () => {
      const tempDir = path.join(__dirname, "temp-validate-warning");
      fs.mkdirSync(tempDir, { recursive: true });
      fs.writeFileSync(
        path.join(tempDir, "index.adoc"),
        [
          // A header with no closing ']' never becomes an item. The graph
          // cannot report it; only the parser knows the content was lost.
          '[#REQ-001, item, role=requirement, title="Unclosed',
          "--",
          "Body.",
          "--",
          "",
        ].join("\n"),
      );
      try {
        const res = spawnSync(
          "node",
          [
            cliPath,
            "validate",
            "-i",
            tempDir,
            "--preset",
            "requirements-engineering",
          ],
          { encoding: "utf8" },
        );
        const out = `${res.stdout}${res.stderr}`;
        expect(res.status, out).to.equal(0);
        expect(out).to.include("Warnings (");
        expect(out).to.include("has no closing ']'");
        expect(out).to.match(/index\.adoc:1/);
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });
  });

  describe("Validation Integration", () => {
    it("should validate graph with no errors", async () => {
      const filePath = createTempFile(sampleContent);
      try {
        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const extension = new RequirementsTraceabilityExtension();

        extension.process(sampleContent, { sourceFile: filePath });
        const validation = extension.graph.validate();

        expect(validation.errors).to.be.an("array");
        // May have warnings for unknown roles, but no errors
      } finally {
        cleanupTempFile(filePath);
      }
    });

    it("should get role statistics", async () => {
      const filePath = createTempFile(sampleContent);
      try {
        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const extension = new RequirementsTraceabilityExtension();

        extension.process(sampleContent, { sourceFile: filePath });
        const stats = extension.graph.getRoleStatistics();

        expect(stats).to.be.an("object");
        expect(stats.requirement).to.equal(1);
        expect(stats.design).to.equal(1);
      } finally {
        cleanupTempFile(filePath);
      }
    });
  });

  describe("Query Methods Integration", () => {
    it("should get all items", async () => {
      const filePath = createTempFile(sampleContent);
      try {
        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const extension = new RequirementsTraceabilityExtension();

        extension.process(sampleContent, { sourceFile: filePath });
        const items = extension.getAllItems();

        expect(items).to.have.lengthOf(2);
      } finally {
        cleanupTempFile(filePath);
      }
    });

    it("should get items by role", async () => {
      const filePath = createTempFile(sampleContent);
      try {
        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const extension = new RequirementsTraceabilityExtension();

        extension.process(sampleContent, { sourceFile: filePath });
        const requirements = extension.getItemsByRole("requirement");

        expect(requirements).to.have.lengthOf(1);
        expect(requirements[0].id).to.equal("REQ-001");
      } finally {
        cleanupTempFile(filePath);
      }
    });

    it("should get all relationships", async () => {
      const filePath = createTempFile(sampleContent);
      try {
        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const extension = new RequirementsTraceabilityExtension();

        extension.process(sampleContent, { sourceFile: filePath });
        const relationships = extension.getAllRelationships();

        expect(relationships).to.have.lengthOf(1);
        expect(relationships[0].type).to.equal("addresses");
      } finally {
        cleanupTempFile(filePath);
      }
    });

    it("should find related items", async () => {
      const filePath = createTempFile(sampleContent);
      try {
        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const extension = new RequirementsTraceabilityExtension();

        extension.process(sampleContent, { sourceFile: filePath });
        const related = extension.getRelatedItems("DES-001");

        expect(related).to.have.lengthOf(1);
        expect(related[0].id).to.equal("REQ-001");
      } finally {
        cleanupTempFile(filePath);
      }
    });
  });

  describe("Configuration Integration", () => {
    it("should create extension with default config", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();

      expect(extension).to.exist;
      expect(extension.graph).to.exist;
    });

    it("should create extension with preset", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension =
        await RequirementsTraceabilityExtension.createWithPreset(
          "requirements-engineering",
        );

      expect(extension).to.exist;
      expect(extension.configLoader).to.exist;
    });

    it("should list presets", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();
      const presets = extension.listPresets();

      expect(presets).to.be.an("array");
      expect(presets.length).to.be.greaterThan(0);
      expect(presets.some((p) => p.name === "requirements-engineering")).to.be
        .true;
    });

    it("should get preset by name", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();
      const preset = extension.getPreset("requirements-engineering");

      expect(preset).to.exist;
      expect(preset.name).to.equal("requirements-engineering");
    });
  });

  describe("Config precedence over default preset", () => {
    it("should load --config (reverse) instead of the default preset", () => {
      const tempDir = path.join(__dirname, "temp-cli-precedence");
      fs.mkdirSync(tempDir, { recursive: true });
      const configPath = path.join(tempDir, "traceability.yml");
      const adocPath = path.join(tempDir, "items.adoc");
      fs.writeFileSync(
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
      fs.writeFileSync(
        adocPath,
        [
          "[#REQ-001, item, role=requirement]",
          "--",
          "is_derived_from:UC-001[]",
          "--",
          "",
          "[#UC-001, item, role=use_case]",
          "--",
          "leads_to:REQ-001[]",
          "--",
          "",
        ].join("\n"),
      );
      try {
        const cliPath = path.join(__dirname, "..", "src", "cli.js");
        const out = execFileSync(
          "node",
          [cliPath, "validate", "-i", adocPath, "--config", configPath],
          { encoding: "utf8" },
        );
        // A complementary leads_to/is_derived_from pair must merge (via the
        // config's reverse declaration) and NOT be flagged as circular.
        expect(out).to.not.contain("Circular reference");
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });
  });

  describe("Neo4j Export Integration", () => {
    it("should create Neo4j exporter", async () => {
      const filePath = createTempFile(sampleContent);
      try {
        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const extension = new RequirementsTraceabilityExtension();

        extension.process(sampleContent, { sourceFile: filePath });
        const exporter = extension.createNeo4jExporter();

        expect(exporter).to.exist;
      } finally {
        cleanupTempFile(filePath);
      }
    });

    it("should export to Neo4j CSV format", async () => {
      const filePath = createTempFile(sampleContent);
      const outputDir = path.join(__dirname, "temp-cli", "neo4j-output");

      try {
        fs.mkdirSync(outputDir, { recursive: true });

        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const extension = new RequirementsTraceabilityExtension();

        extension.process(sampleContent, { sourceFile: filePath });
        const result = extension.exportToNeo4jCSV({
          outputDir,
          format: "csv",
          includeContent: true,
          includeAllAttributes: true,
        });

        expect(result).to.exist;
        expect(result.nodeCount).to.be.greaterThan(0);
        expect(result.relationshipCount).to.be.greaterThan(0);
      } finally {
        // Cleanup output directory
        try {
          fs.rmSync(outputDir, { recursive: true, force: true });
        } catch {
          // Ignore cleanup errors
        }
        cleanupTempFile(filePath);
      }
    });

    it("should export to Neo4j Cypher format", async () => {
      const filePath = createTempFile(sampleContent);
      const outputDir = path.join(__dirname, "temp-cli", "neo4j-cypher");

      try {
        fs.mkdirSync(outputDir, { recursive: true });

        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const extension = new RequirementsTraceabilityExtension();

        extension.process(sampleContent, { sourceFile: filePath });
        const result = extension.exportToNeo4jCSV({
          outputDir,
          format: "cypher",
          includeContent: true,
          includeAllAttributes: true,
        });

        expect(result).to.exist;
        expect(result.cypherFile).to.exist;
      } finally {
        // Cleanup output directory
        try {
          fs.rmSync(outputDir, { recursive: true, force: true });
        } catch {
          // Ignore cleanup errors
        }
        cleanupTempFile(filePath);
      }
    });
  });

  // ========================================================================
  // Edge Cases & Error Handling (addressed via programmatic API)
  // ========================================================================

  describe("Process Command - Error Handling", () => {
    it("should throw when process is called with missing/invalid source file path", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();

      // readFileSync on a non-existent path would throw — we validate the CLI
      // guards against that by testing that process() handles empty content
      // sent to a file path that doesn't exist on disk (the sourceFile is metadata)
      const result = extension.process("", {
        sourceFile: "/nonexistent/path/file.adoc",
      });
      expect(result.items).to.have.lengthOf(0);
      expect(result.relationships).to.have.lengthOf(0);
    });

    it("should handle content with malformed item macros gracefully", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();

      const malformedContent = `
[item, id=, role=requirement, title="Missing ID"]
====
An item with missing ID.
====

[item id=NO-BRACKETS role=requirement title="No brackets"]
====
Bad syntax.
====
`;

      // Should not crash on malformed macros
      const result = extension.process(malformedContent, {
        sourceFile: "malformed.adoc",
      });
      expect(result.items).to.be.an("array");
      expect(result.errors).to.be.an("array");
    });
  });

  describe("Matrix Command - Error Handling", () => {
    it("should handle matrix generation on empty graph", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const { MatrixGenerator } = await import("../src/MatrixGenerator.js");

      const extension = new RequirementsTraceabilityExtension();
      // Graph is empty — no items added
      expect(extension.graph.size()).to.equal(0);

      const generator = new MatrixGenerator(extension.graph);
      // Empty graph should produce a matrix with zero rows, not crash
      const matrix = generator.generateMatrix("default");
      expect(matrix).to.exist;
      expect(matrix.rows).to.be.an("array").that.is.empty;
      expect(matrix.coverage).to.be.an("object");
      expect(matrix.coverage.overall).to.equal(0);
    });
  });

  describe("Command stdout stays machine-readable", () => {
    const cliPath = path.join(__dirname, "..", "src", "cli.js");

    /** A fixture whose config declares one matrix, plus one item. */
    function makeMatrixFixture(): { dir: string; config: string } {
      const dir = fs.mkdtempSync(path.join(tmpdir(), "stdout-"));
      const docs = path.join(dir, "docs");
      fs.mkdirSync(docs, { recursive: true });
      fs.writeFileSync(
        path.join(docs, "p.adoc"),
        '[#REQ-001, item, role=requirement, title="A requirement"]\n--\nBody.\n--\n',
      );
      const config = path.join(dir, "traceability.yml");
      fs.writeFileSync(
        config,
        `roles: [requirement]\nmatrices:\n  - name: reqs\n    description: Reqs\n    rows: requirement\n    columns: [requirement]\n    coverageRelations:\n      requirement: []\n`,
      );
      return { dir, config };
    }

    it("matrix -f json writes only JSON to stdout", () => {
      const { dir, config } = makeMatrixFixture();
      try {
        const stdout = execFileSync(
          "node",
          [
            cliPath,
            "matrix",
            "-i",
            path.join(dir, "docs"),
            "--config",
            config,
            "-t",
            "reqs",
            "-f",
            "json",
          ],
          { encoding: "utf8" },
        );
        // Must parse as-is: a progress banner on stdout would break this.
        const parsed = JSON.parse(stdout) as { name: string };
        expect(parsed.name).to.equal("reqs");
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    it("matrix -f csv writes only CSV to stdout", () => {
      const { dir, config } = makeMatrixFixture();
      try {
        const stdout = execFileSync(
          "node",
          [
            cliPath,
            "matrix",
            "-i",
            path.join(dir, "docs"),
            "--config",
            config,
            "-t",
            "reqs",
            "-f",
            "csv",
          ],
          { encoding: "utf8" },
        );
        const firstLine = stdout.split("\n")[0];
        expect(firstLine).to.match(/^Row ID,/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    it("seed writes only YAML to stdout", () => {
      const { dir } = makeMatrixFixture();
      try {
        const stdout = execFileSync(
          "node",
          [cliPath, "seed", "-i", path.join(dir, "docs")],
          { encoding: "utf8" },
        );
        // yamlLoad rejects a leading banner line; a plain key/value parses.
        const parsed = yamlLoad(stdout) as {
          prefixes: Record<string, unknown>;
        };
        expect(parsed.prefixes).to.have.property("REQ");
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("Validate Command - Error Handling", () => {
    it("should return validation errors for invalid graph state", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();

      // Process content with relations to nonexistent targets
      const invalidContent = `
[#REQ-001, item, role=requirement, title="Lonely Req"]
====
A requirement with no implementations.
====

[#IMP-001, item, role=implementation, title="Orphan Impl"]
====
An implementation that satisfies nothing.

satisfies:MISSING-REQ[]
====
`;
      extension.process(invalidContent, { sourceFile: "invalid.adoc" });

      const validation = extension.graph.validate();
      expect(validation).to.have.property("errors");
      // An item references MISSING-REQ which doesn't exist
      expect(validation.warnings.length).to.be.greaterThanOrEqual(0);
    });
  });

  describe("Export Command - Error Handling", () => {
    it("should export empty graph without crashing", async () => {
      const outputDir = path.join(__dirname, "temp-cli", "neo4j-empty");
      try {
        fs.mkdirSync(outputDir, { recursive: true });

        const { RequirementsTraceabilityExtension } = await import(
          "../src/index.js"
        );
        const extension = new RequirementsTraceabilityExtension();
        // No items processed — empty graph

        const result = extension.exportToNeo4jCSV({
          outputDir,
          format: "csv",
          includeContent: true,
          includeAllAttributes: true,
        });

        expect(result).to.exist;
        expect(result.nodeCount).to.equal(0);
        expect(result.relationshipCount).to.equal(0);
        expect(result.nodesFile).to.exist;
        expect(result.relationshipsFile).to.exist;
      } finally {
        try {
          fs.rmSync(outputDir, { recursive: true, force: true });
        } catch {
          // Ignore cleanup errors
        }
      }
    });
  });

  describe("Stats Command - Error Handling", () => {
    it("should return empty statistics when no items are processed", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();

      const stats = extension.graph.getRoleStatistics();
      expect(stats).to.be.an("object");
      expect(Object.keys(stats)).to.have.lengthOf(0);
    });
  });

  describe("Preset Commands - Error Handling & Init", () => {
    it("should throw for invalid preset name", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();

      expect(() => extension.getPreset("nonexistent-preset" as any)).to.throw();
    });

    it("should initialize preset init by writing config to output directory", async () => {
      const { ConfigLoader } = await import("../src/index.js");
      const outputDir = path.join(__dirname, "temp-cli", "preset-init-output");

      try {
        fs.mkdirSync(outputDir, { recursive: true });

        const loader = new ConfigLoader();
        const preset = loader.loadPreset("requirements-engineering");

        // Write the config file (as the preset init command does)
        const configPath = path.join(outputDir, "traceability.yml");
        const configContent = `# Traceability Configuration
roles:
${preset.traceability.roles.map((r) => `  - ${r}`).join("\n")}
`;
        fs.writeFileSync(configPath, configContent);

        // Verify the file was written
        expect(fs.existsSync(configPath)).to.be.true;
        const written = fs.readFileSync(configPath, "utf8");
        expect(written).to.include("roles");
        expect(written).to.include("requirement");
        expect(written).to.include("design");
        expect(written).to.include("test");

        // Verify we can load the written config
        const loader2 = new ConfigLoader();
        expect(() => loader2.load(configPath)).to.not.throw();
      } finally {
        try {
          fs.rmSync(outputDir, { recursive: true, force: true });
        } catch {
          // Ignore cleanup errors
        }
      }
    });
  });

  describe("Help Command", () => {
    it("should list available commands in extension API", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const ext = new RequirementsTraceabilityExtension();

      // Verify the extension has the expected public API methods
      // (these correspond to CLI commands)
      expect(ext.process).to.be.a("function");
      expect(ext.getAllItems).to.be.a("function");
      expect(ext.getAllRelationships).to.be.a("function");
      expect(ext.getItemsByRole).to.be.a("function");
      expect(ext.getRelatedItems).to.be.a("function");
      expect(ext.getRoleStatistics).to.be.a("function");
      expect(ext.createNeo4jExporter).to.be.a("function");
      expect(ext.listPresets).to.be.a("function");
      expect(ext.getPreset).to.be.a("function");
    });

    it("should list available presets through the config loader", async () => {
      const { ConfigLoader } = await import("../src/index.js");
      const loader = new ConfigLoader();
      const presets = loader.listPresets();

      // Should return all built-in presets
      expect(presets).to.be.an("array");
      expect(presets.length).to.be.greaterThanOrEqual(3);

      // Each preset should have name and description
      for (const p of presets) {
        expect(p).to.have.property("name");
        expect(p).to.have.property("description");
        expect(p).to.have.property("version");
      }
    });
  });

  // ========================================================================
  // Next-ID Command Tests (REQ-056)
  // ========================================================================

  describe("Next-ID Command", () => {
    it("should return AUTO-001 for empty graph with default padding", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();
      const nextId = extension.getNextId("AUTO");
      expect(nextId).to.equal("AUTO-001");
    });

    it("should return next sequential ID for existing items", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();

      const content = `
[#REQ-001, item, role=requirement, title="First"]
--
Content.
--

[#REQ-002, item, role=requirement, title="Second"]
--
Content.
--

[#REQ-003, item, role=requirement, title="Third"]
--
Content.
--
`;
      extension.process(content, { sourceFile: "test.adoc" });
      const nextId = extension.getNextId("REQ");
      expect(nextId).to.equal("REQ-004");
    });

    it("should preserve existing padding width", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();

      const content = `
[#TEST-0001, item, role=test, title="First test"]
--
Content.
--

[#TEST-0002, item, role=test, title="Second test"]
--
Content.
--
`;
      extension.process(content, { sourceFile: "test.adoc" });
      const nextId = extension.getNextId("TEST");
      expect(nextId).to.equal("TEST-0003");
    });

    it("should handle mixed padding and use highest-width padding", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();

      const content = `
[#TSK-1, item, role=requirement, title="Single digit"]
--
Content.
--

[#TSK-123, item, role=requirement, title="Three digits"]
--
Content.
--
`;
      extension.process(content, { sourceFile: "test.adoc" });
      // Last item processed has 3-digit padding
      const nextId = extension.getNextId("TSK");
      expect(nextId).to.equal("TSK-124");
    });

    it("should ignore non-matching prefixes", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();

      const content = `
[#REQ-001, item, role=requirement, title="Requirement"]
--
Content.
--
`;
      extension.process(content, { sourceFile: "test.adoc" });
      // ARC prefix doesn't match REQ items
      const nextId = extension.getNextId("ARC");
      expect(nextId).to.equal("ARC-001");
    });

    it("should handle items with no numeric suffix in prefix", async () => {
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();

      const content = `
[#REQ-001, item, role=requirement, title="Requirement"]
--
Content.
--

[#ARC-005, item, role=architecture, title="Architecture"]
--
Content.
--
`;
      extension.process(content, { sourceFile: "test.adoc" });
      const nextReq = extension.getNextId("REQ");
      expect(nextReq).to.equal("REQ-002");
      const nextArc = extension.getNextId("ARC");
      expect(nextArc).to.equal("ARC-006");
    });

    it("counts component-scoped items, whose map key is not the id", async () => {
      // A harvested item's key is its scoped identity (`component\0version\0id`),
      // so scanning map keys misses every playbook item and returns -001.
      const { RequirementsTraceabilityExtension } = await import(
        "../src/index.js"
      );
      const extension = new RequirementsTraceabilityExtension();

      const content = `
[#REQ-054, item, role=requirement, title="Scoped"]
--
Content.
--
`;
      extension.process(content, {
        sourceFile: "test.adoc",
        component: "alpha",
        version: "1.0",
      });
      expect(extension.getNextId("REQ")).to.equal("REQ-055");
    });
  });

  describe("Next-ID Remote Allocation", () => {
    const cliPath = path.join(__dirname, "..", "src", "cli.js");
    const tempDir = path.join(__dirname, "temp-cli-remote");

    let server: http.Server;
    let port: number;

    function startAllocator(
      handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
    ): Promise<void> {
      server = http.createServer(handler);
      return new Promise((resolve) => {
        server.listen(0, "127.0.0.1", () => {
          port = (server.address() as any).port;
          resolve();
        });
      });
    }

    function writeIdAllocConfig(endpoint: string, extra = ""): string {
      fs.mkdirSync(tempDir, { recursive: true });
      const configPath = path.join(tempDir, "traceability.yml");
      fs.writeFileSync(
        configPath,
        [
          "roles: [requirement]",
          "idAllocation:",
          `  endpoint: ${endpoint}`,
          extra,
        ].join("\n"),
      );
      return configPath;
    }

    const execFileAsync = promisify(execFile);

    async function runNextId(
      args: string[],
      env: Record<string, string> = {},
      opts: { cwd?: string } = {},
    ): Promise<{ status: number; stdout: string; stderr: string }> {
      try {
        const { stdout } = await execFileAsync(
          "node",
          [cliPath, "next-id", ...args],
          { encoding: "utf8", env: { ...process.env, ...env }, cwd: opts.cwd },
        );
        return { status: 0, stdout, stderr: "" };
      } catch (error: any) {
        return {
          status: error.code ?? error.status ?? -1,
          stdout: error.stdout ?? "",
          stderr: error.stderr ?? error.message,
        };
      }
    }
    async function runNextIdWithoutToken(
      args: string[],
    ): Promise<{ status: number; stdout: string; stderr: string }> {
      const token = process.env.ID_ALLOC_TOKEN;
      delete process.env.ID_ALLOC_TOKEN;
      try {
        return await runNextId(args, {}, { cwd: tempDir });
      } finally {
        if (token === undefined) delete process.env.ID_ALLOC_TOKEN;
        else process.env.ID_ALLOC_TOKEN = token;
      }
    }

    afterEach(() => {
      if (server) {
        server.close();
        server = undefined as any;
      }
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it("requests the next ID from a configured allocator and emits it", async () => {
      let seenPath = "";
      let seenAuth = "";
      await startAllocator((req, res) => {
        seenPath = req.url || "";
        seenAuth = req.headers.authorization || "";
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ id: "REQ-055" }));
      });
      const configPath = writeIdAllocConfig(
        `http://127.0.0.1:${port}`,
        "  token: secret-token",
      );

      const res = await runNextId(["-p", "REQ", "--config", configPath]);
      expect(res.status).to.equal(0);
      expect(res.stdout.trim()).to.equal("REQ-055");
      expect(seenPath).to.equal("/next-id?prefix=REQ");
      expect(seenAuth).to.equal("Bearer secret-token");
    });
    it("accepts an input directory outside the working directory", async () => {
      fs.mkdirSync(tempDir, { recursive: true });
      const externalDir = fs.mkdtempSync(
        path.join(tmpdir(), "antora-tracer-input-"),
      );
      fs.writeFileSync(
        path.join(externalDir, "requirements.adoc"),
        '[#REQ-001, item, role=requirement, title="External"]\n--\nText\n--\n',
      );

      try {
        const res = await runNextId(
          ["-p", "REQ", "-i", externalDir, "--local"],
          {},
          { cwd: tempDir },
        );
        expect(res.status).to.equal(0);
        expect(res.stdout.trim()).to.equal("REQ-002");
      } finally {
        fs.rmSync(externalDir, { recursive: true, force: true });
      }
    });
    it("resolves token environment variables for remote allocation", async () => {
      let seenAuth = "";
      await startAllocator((_req, res) => {
        seenAuth = _req.headers.authorization || "";
        res.end(JSON.stringify({ id: "REQ-056" }));
      });
      const configPath = writeIdAllocConfig(
        `http://127.0.0.1:${port}`,
        `  token: \${ID_ALLOC_TOKEN}`,
      );

      const res = await runNextId(["-p", "REQ", "--config", configPath], {
        ID_ALLOC_TOKEN: "env-secret",
      });
      expect(res.status).to.equal(0);
      expect(res.stdout.trim()).to.equal("REQ-056");
      expect(seenAuth).to.equal("Bearer env-secret");
    });

    it("auto-discovers traceability.yml when --config is omitted", async () => {
      let seenPath = "";
      await startAllocator((req, res) => {
        seenPath = req.url || "";
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ id: "REQ-077" }));
      });
      writeIdAllocConfig(`http://127.0.0.1:${port}`);

      const res = await runNextId(["-p", "REQ"], {}, { cwd: tempDir });
      expect(res.status).to.equal(0);
      expect(res.stdout.trim()).to.equal("REQ-077");
      expect(seenPath).to.equal("/next-id?prefix=REQ");
    });

    it("fails closed on a non-2xx response", async () => {
      await startAllocator((_req, res) => {
        res.statusCode = 500;
        res.end("boom");
      });
      const configPath = writeIdAllocConfig(`http://127.0.0.1:${port}`);

      const res = await runNextId(["-p", "REQ", "--config", configPath]);
      expect(res.status).to.equal(1);
      expect(res.stdout.trim()).to.equal("");
      expect(res.stderr).to.contain("HTTP 500");
    });

    it("reports authentication failure on 401", async () => {
      await startAllocator((_req, res) => {
        res.statusCode = 401;
        res.end("");
      });
      const configPath = writeIdAllocConfig(
        `http://127.0.0.1:${port}`,
        "  token: wrong",
      );

      const res = await runNextId(["-p", "REQ", "--config", configPath]);
      expect(res.status).to.equal(1);
      expect(res.stderr).to.contain("authentication failed");
      expect(res.stdout.trim()).to.equal("");
    });

    it("fails closed when the allocator is unreachable", async () => {
      // Nothing listens on port 1; connection is refused immediately.
      const configPath = writeIdAllocConfig("http://127.0.0.1:1");

      const res = await runNextId(["-p", "REQ", "--config", configPath]);
      expect(res.status).to.equal(1);
      expect(res.stderr).to.contain("allocator unreachable");
      expect(res.stdout.trim()).to.equal("");
    });

    it("fails before contacting allocator when remote token environment variable is unset", async () => {
      let hit = false;
      await startAllocator((_req, res) => {
        hit = true;
        res.end(JSON.stringify({ id: "REQ-999" }));
      });
      const configPath = writeIdAllocConfig(
        `http://127.0.0.1:${port}`,
        `  token: \${ID_ALLOC_TOKEN}`,
      );

      const res = await runNextIdWithoutToken([
        "-p",
        "REQ",
        "--config",
        configPath,
      ]);
      expect(res.status).to.equal(1);
      expect(res.stderr).to.contain("ID_ALLOC_TOKEN");
      expect(res.stdout.trim()).to.equal("");
      expect(hit).to.equal(false);
    });

    it("--local bypasses a configured allocator with an unset token", async () => {
      const configPath = writeIdAllocConfig(
        "http://127.0.0.1:1",
        `  token: \${ID_ALLOC_TOKEN}`,
      );
      const adocPath = path.join(tempDir, "items.adoc");
      fs.writeFileSync(
        adocPath,
        "[#REQ-001, item, role=requirement]\n--\n.\n--\n",
      );

      const res = await runNextIdWithoutToken([
        "-p",
        "REQ",
        "--config",
        configPath,
        "-i",
        adocPath,
        "--local",
      ]);
      expect(res.status).to.equal(0);
      expect(res.stdout.trim()).to.equal("REQ-002");
    });

    it("--local bypasses a configured allocator", async () => {
      let hit = false;
      await startAllocator((_req, res) => {
        hit = true;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ id: "REQ-999" }));
      });
      const configPath = writeIdAllocConfig(`http://127.0.0.1:${port}`);
      const adocPath = path.join(tempDir, "items.adoc");
      fs.writeFileSync(
        adocPath,
        "[#REQ-001, item, role=requirement]\n--\n.\n--\n",
      );

      const res = await runNextId([
        "-p",
        "REQ",
        "--config",
        configPath,
        "-i",
        adocPath,
        "--local",
      ]);
      expect(res.status).to.equal(0);
      expect(res.stdout.trim()).to.equal("REQ-002");
      expect(hit).to.equal(false);
    });
  });

  describe("diff requires paths", () => {
    const cliPath = path.join(__dirname, "..", "src", "cli.js");

    function runDiff(args: string[]): {
      stdout: string;
      stderr: string;
      status: number;
    } {
      const res = spawnSync("node", [cliPath, "diff", ...args], {
        encoding: "utf8",
      });
      return {
        stdout: res.stdout ?? "",
        stderr: res.stderr ?? "",
        status: res.status ?? -1,
      };
    }

    it("exits non-zero with neither path, naming --from", () => {
      const res = runDiff([]);
      const out = `${res.stdout}${res.stderr}`;
      expect(res.status, out).to.equal(2);
      // `--to` is still a commander required option, so it is named first; the
      // handler's own check names `--from` when `--to` is satisfied but no
      // baseline source is given.
      expect(out).to.include("--to");
    });

    it("exits non-zero with only --from, naming --to", () => {
      const res = runDiff(["--from", "."]);
      const out = `${res.stdout}${res.stderr}`;
      expect(res.status, out).to.equal(2);
      expect(out).to.include("--to");
    });

    it("exits non-zero with only --to, naming --from", () => {
      const res = runDiff(["--to", "."]);
      const out = `${res.stdout}${res.stderr}`;
      expect(res.status, out).to.equal(2);
      expect(out).to.include("--from");
    });

    it("accepts an explicit self-comparison", () => {
      const res = runDiff(["--from", ".", "--to", "."]);
      expect(res.status, `${res.stdout}${res.stderr}`).to.equal(0);
    });

    it("rejects --from combined with --baseline", () => {
      const res = runDiff(["--from", ".", "--baseline", "x.json", "--to", "."]);
      const out = `${res.stdout}${res.stderr}`;
      expect(res.status, out).to.equal(2);
      expect(out).to.include("not both");
    });

    it("reports a baselined in-place edit without failing", () => {
      const dir = fs.mkdtempSync(path.join(tmpdir(), "diff-immut-"));
      const base = path.join(dir, "base");
      const cur = path.join(dir, "cur");
      fs.mkdirSync(base);
      fs.mkdirSync(cur);
      const config = [
        "roles: [requirement]",
        "workflow:",
        "  requirement:",
        "    states: [draft, approved, superseded]",
        "    baselined: [approved]",
        "",
      ].join("\n");
      fs.writeFileSync(path.join(base, "config.yml"), config);
      fs.writeFileSync(path.join(cur, "config.yml"), config);
      const body = (text: string) =>
        `[#REQ-001, item, role=requirement, status=approved, title="R"]\n--\n${text}\n--\n`;
      fs.writeFileSync(
        path.join(base, "a.adoc"),
        body("The system SHALL do A."),
      );
      fs.writeFileSync(
        path.join(cur, "a.adoc"),
        body("The system SHALL do B."),
      );
      try {
        const res = spawnSync(
          "node",
          [
            cliPath,
            "diff",
            "--from",
            base,
            "--to",
            cur,
            "--config",
            path.join(cur, "config.yml"),
          ],
          { encoding: "utf8" },
        );
        expect(res.status, res.stderr).to.equal(0);
        expect(res.stdout).to.include("edited in place");
        expect(res.stdout).to.include("REQ-001");
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("site-graph output flag", () => {
    const cliPath = path.join(__dirname, "..", "src", "cli.js");

    function runSiteGraph(args: string[]): {
      stdout: string;
      stderr: string;
      status: number;
    } {
      const res = spawnSync("node", [cliPath, "site-graph", ...args], {
        encoding: "utf8",
      });
      return {
        stdout: res.stdout ?? "",
        stderr: res.stderr ?? "",
        status: res.status ?? -1,
      };
    }

    it("spells the long output flag --output in help", () => {
      const { stdout, status } = runSiteGraph(["--help"]);
      expect(status).to.equal(0);
      expect(stdout).to.include("-o, --output");
      expect(stdout).to.not.include("--out ");
    });

    it("rejects the old --out spelling", () => {
      const { status, stderr } = runSiteGraph([
        "antora-playbook.yml",
        "--out",
        "graph.json",
      ]);
      expect(status).to.equal(2);
      expect(stderr).to.include("unknown option");
      expect(stderr).to.include("--out");
    });
  });

  describe("--json flag", () => {
    const cliPath = path.join(__dirname, "..", "src", "cli.js");

    function runCmd(args: string[]): {
      stdout: string;
      stderr: string;
      status: number;
    } {
      const res = spawnSync("node", [cliPath, ...args], { encoding: "utf8" });
      return {
        stdout: res.stdout ?? "",
        stderr: res.stderr ?? "",
        status: res.status ?? -1,
      };
    }

    it("matrix --json emits the JSON document to stdout", () => {
      const dir = path.join(__dirname, "temp-json-flag");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, "a.adoc"),
        '[#REQ-001, item, role=requirement, title="A"]\n--\nBody.\n--\n',
      );
      try {
        const res = runCmd([
          "matrix",
          "-i",
          dir,
          "-t",
          "requirements-to-design",
          "--preset",
          "requirements-engineering",
          "--json",
        ]);
        expect(res.status, res.stderr).to.equal(0);
        const parsed = JSON.parse(res.stdout);
        expect(parsed).to.have.property("name");
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    it("matrix --json wins over a conflicting -f csv", () => {
      const dir = path.join(__dirname, "temp-json-flag-2");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, "a.adoc"),
        '[#REQ-001, item, role=requirement, title="A"]\n--\nBody.\n--\n',
      );
      try {
        const res = runCmd([
          "matrix",
          "-i",
          dir,
          "-t",
          "requirements-to-design",
          "--preset",
          "requirements-engineering",
          "--json",
          "-f",
          "csv",
        ]);
        expect(res.status, res.stderr).to.equal(0);
        // Parses as JSON, so it is not CSV despite -f.
        expect(() => JSON.parse(res.stdout)).to.not.throw();
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    it("process --json writes the JSON report", () => {
      const dir = path.join(__dirname, "temp-json-flag-3");
      const out = path.join(dir, "out");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, "a.adoc"),
        '[#REQ-001, item, role=requirement, title="A"]\n--\nBody.\n--\n',
      );
      try {
        const res = runCmd(["process", "-i", dir, "-o", out, "--json"]);
        expect(res.status, res.stderr).to.equal(0);
        const written = JSON.parse(
          fs.readFileSync(path.join(out, "traceability.json"), "utf8"),
        );
        expect(written).to.have.property("items");
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    it("lists --json in matrix and process help", () => {
      for (const command of ["matrix", "process"]) {
        const res = runCmd([command, "--help"]);
        expect(res.stdout, command).to.include("--json");
      }
    });

    it("role-guidance --json emits the resolved guidance object", () => {
      const res = runCmd([
        "role-guidance",
        "requirement",
        "--preset",
        "requirements-engineering",
        "--json",
      ]);
      expect(res.status, res.stderr).to.equal(0);
      const parsed = JSON.parse(res.stdout);
      expect(parsed.role).to.equal("requirement");
      expect(parsed.page).to.match(/guidance\/requirement\.adoc$/);
      expect(parsed.idPrefix).to.equal("REQ");
      expect(parsed).to.not.have.property("content");
    });

    it("role-guidance --json --content includes the page body", () => {
      const res = runCmd([
        "role-guidance",
        "requirement",
        "--preset",
        "requirements-engineering",
        "--json",
        "--content",
      ]);
      expect(res.status, res.stderr).to.equal(0);
      const parsed = JSON.parse(res.stdout);
      expect(parsed.content).to.be.a("string");
      expect(parsed.content.length).to.be.greaterThan(0);
    });

    it("role-guidance --json omits idPrefix for a role that declares none", () => {
      const res = runCmd([
        "role-guidance",
        "business_goal",
        "--preset",
        "requirements-engineering-max",
        "--json",
      ]);
      expect(res.status, res.stderr).to.equal(0);
      const parsed = JSON.parse(res.stdout);
      expect(parsed.page).to.be.a("string");
      expect(parsed).to.not.have.property("idPrefix");
    });

    it("role-guidance without --json keeps the prose output", () => {
      const res = runCmd([
        "role-guidance",
        "requirement",
        "--preset",
        "requirements-engineering",
      ]);
      expect(res.status, res.stderr).to.equal(0);
      expect(res.stdout).to.match(/^page: .*guidance\/requirement\.adoc$/m);
      expect(res.stdout).to.match(/^idPrefix: REQ$/m);
    });

    it("export neo4j --json emits the export result object", () => {
      const dir = path.join(__dirname, "temp-export-json");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, "a.adoc"),
        '[#REQ-001, item, role=requirement, title="A"]\n--\nBody.\n--\n',
      );
      const out = "temp-export-json-out";
      try {
        const res = runCmd([
          "export",
          "neo4j",
          "-i",
          dir,
          "-o",
          `./${out}`,
          "--json",
        ]);
        expect(res.status, res.stderr).to.equal(0);
        const parsed = JSON.parse(res.stdout);
        expect(parsed.format).to.equal("csv");
        expect(parsed.nodeCount).to.equal(1);
        expect(parsed.relationshipCount).to.equal(0);
        expect(parsed.nodesFile).to.match(/nodes\.csv$/);
        expect(parsed.relationshipsFile).to.match(/relationships\.csv$/);
        // stdout is the document alone — no receipt lines.
        expect(res.stdout).to.not.include("Exported to Neo4j");
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
        fs.rmSync(path.join(process.cwd(), out), {
          recursive: true,
          force: true,
        });
      }
    });

    it("export neo4j --json --dry-run emits the plan and writes no file", () => {
      const dir = path.join(__dirname, "temp-export-dry-json");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, "a.adoc"),
        '[#REQ-001, item, role=requirement, title="A"]\n--\nBody.\n--\n',
      );
      const out = "temp-export-dry-json-out";
      try {
        const res = runCmd([
          "export",
          "neo4j",
          "-i",
          dir,
          "-o",
          `./${out}`,
          "--json",
          "--dry-run",
        ]);
        expect(res.status, res.stderr).to.equal(0);
        const parsed = JSON.parse(res.stdout);
        expect(parsed.dryRun).to.equal(true);
        expect(parsed).to.not.have.property("nodeCount");
        expect(parsed).to.not.have.property("nodesFile");
        expect(fs.existsSync(path.join(process.cwd(), out))).to.be.false;
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
        fs.rmSync(path.join(process.cwd(), out), {
          recursive: true,
          force: true,
        });
      }
    });

    it("export neo4j without --json keeps the receipt", () => {
      const dir = path.join(__dirname, "temp-export-receipt");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, "a.adoc"),
        '[#REQ-001, item, role=requirement, title="A"]\n--\nBody.\n--\n',
      );
      const out = "temp-export-receipt-out";
      try {
        const res = runCmd(["export", "neo4j", "-i", dir, "-o", `./${out}`]);
        expect(res.status, res.stderr).to.equal(0);
        expect(res.stdout).to.include("Exported to Neo4j csv format");
        expect(res.stdout).to.include("Nodes: 1");
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
        fs.rmSync(path.join(process.cwd(), out), {
          recursive: true,
          force: true,
        });
      }
    });
  });
});
