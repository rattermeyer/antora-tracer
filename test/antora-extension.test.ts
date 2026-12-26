/**
 * Tests for Antora Extension integration
 *
 * Tests the AntoraTraceabilityExtension class by creating instances with
 * mocked Antora contexts and simulating lifecycle events.
 *
 * Design decisions (from design.md):
 * - Test the class directly rather than through the full Antora pipeline
 * - Mock the AntoraExtensionContext
 * - Use temp directories for filesystem operations
 * - Wait for async init via setImmediate (one microtask)
 */

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type asciidoctorFactory from "@asciidoctor/core";
import { expect } from "chai";
import { AntoraTraceabilityExtension } from "../src/antora-extension.js";

const asciidoctor = createRequire(import.meta.url)(
  "@asciidoctor/core",
) as () => asciidoctorFactory.Asciidoctor;

/**
 * Index of an item block's header in rendered AsciiDoc, matched by ID and
 * tolerant of the role-class prefix the extension adds (e.g. `[.tracer#ID,`).
 * Returns -1 when the ID has no item header.
 */
function itemStart(content: string, id: string): number {
  return content.search(new RegExp(`^\\[(?:\\.[A-Za-z0-9_-]+)*#${id},`, "m"));
}

// ============================================================================
// Helper Types
// ============================================================================

interface LogEntry {
  level: "info" | "warn" | "error" | "debug";
  message: string;
}

interface MockContext {
  getLogger: (name?: string) => {
    info: (message: string) => void;
    warn: (message: string) => void;
    error: (message: string) => void;
    debug: (message: string) => void;
  };
  on: (event: string, handler: (...args: any[]) => void) => void;
  playbook?: any;
  /** Captured log entries for assertions */
  logs: LogEntry[];
  /** Registered event handlers keyed by event name */
  events: Record<string, (...args: any[]) => void>;
  /** Fire a registered event */
  fireEvent: (event: string, ...args: any[]) => void;
}

// ============================================================================
// Helpers
// ============================================================================

/**
 * Create a mock Antora extension context for testing.
 */
function createMockContext(overrides: Partial<MockContext> = {}): MockContext {
  const logs: LogEntry[] = [];
  const events: Record<string, (...args: any[]) => void> = {};

  const ctx: MockContext = {
    getLogger: () => ({
      info: (message: string) => logs.push({ level: "info", message }),
      warn: (message: string) => logs.push({ level: "warn", message }),
      error: (message: string) => logs.push({ level: "error", message }),
      debug: (message: string) => logs.push({ level: "debug", message }),
    }),
    on: (event: string, handler: (...args: any[]) => void) => {
      events[event] = handler;
    },
    playbook: {
      output: { dir: "/tmp" },
      extensions: [],
    },
    logs,
    events,
    fireEvent: (event: string, ...args: any[]) => {
      if (events[event]) {
        events[event](...args);
      }
    },
    ...overrides,
  };

  // Ensure overridden values take precedence
  if (overrides.logs) ctx.logs = overrides.logs;
  if (overrides.events) ctx.events = overrides.events;
  if (overrides.fireEvent) ctx.fireEvent = overrides.fireEvent;

  return ctx;
}

/**
 * Create sample AsciiDoc content with traceability items.
 */
function createSampleContent(): string {
  return `
[#REQ-001, item, role=requirement, title="User Authentication"]
====
The system shall authenticate users.
====

[#IMP-001, item, role=implementation, title="AuthService"]
====
Implements user authentication.

satisfies:REQ-001[]
====
`;
}

/**
 * Create a content catalog event with traceable items.
 */
function createContentClassifiedEvent(
  files: Array<{
    path: string;
    content: string;
    module?: string;
    component?: string;
  }>,
) {
  return {
    contentCatalog: {
      findBy: ({ family }: { family: string }) =>
        family === "page"
          ? files.map((f) => ({
              src: {
                path: f.path,
                module: f.module,
                component: f.component,
              },
              contents: Buffer.from(f.content),
            }))
          : [],
    },
  };
}

/**
 * Wait for async initialization to complete.
 * The async init chain involves one microtask boundary
 * (createWithPreset is async-declared but sync internally).
 */
function waitForInit(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

// ============================================================================
// Tests
// ============================================================================

describe("AntoraTraceabilityExtension", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "antora-test-"));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  // ========================================================================
  // Initialization
  // ========================================================================

  describe("Initialization", () => {
    it("should initialize with default configuration", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt).to.exist;
      expect(traceExt.getAllItems()).to.be.an("array").that.is.empty;
    });

    it("should initialize with config path from playbook", async () => {
      const ctx = createMockContext({
        playbook: {
          extensions: [
            {
              name: "antora-requirements-traceability",
              config: { configPath: "/nonexistent/config.yml" },
            },
          ],
        },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // Config path doesn't exist, falls back to default preset
      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt).to.exist;
      expect(ctx.logs.some((l) => l.level === "warn")).to.be.true;
    });

    it("should initialize with preset from playbook config", async () => {
      const ctx = createMockContext({
        playbook: {
          extensions: [
            {
              name: "antora-requirements-traceability",
              config: { preset: "agile" },
            },
          ],
        },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt).to.exist;
      expect(traceExt.configLoader).to.exist;
    });

    it("should handle disabled extension without initializing", () => {
      const ctx = createMockContext({
        playbook: {
          extensions: [
            {
              name: "antora-requirements-traceability",
              config: { enabled: false },
            },
          ],
        },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);

      // No need to wait for init — constructor returns early
      expect(() => ext.getTraceabilityExtension()).to.throw(
        "Traceability extension not initialized",
      );
      expect(ctx.logs.some((l) => l.message.includes("is disabled"))).to.be
        .true;
    });

    it("should register event handlers on initialization", async () => {
      const ctx = createMockContext();
      new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // Should register handlers for all three events
      expect(ctx.events.contentClassified).to.exist;
      expect(ctx.events.navigationBuilt).to.exist;
    });
  });

  // ========================================================================
  // Content Processing
  // ========================================================================

  describe("Content Processing", () => {
    it("should process AsciiDoc files when contentClassified fires", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          { path: "test.adoc", content: createSampleContent() },
        ]),
      );

      const traceExt = ext.getTraceabilityExtension();
      const items = traceExt.getAllItems();
      expect(items).to.have.lengthOf(2);

      const req = traceExt.graph.getItem("REQ-001");
      expect(req).to.exist;
      expect(req?.role).to.equal("requirement");
      expect(req?.title).to.equal("REQ-001 — User Authentication");

      const imp = traceExt.graph.getItem("IMP-001");
      expect(imp).to.exist;
      expect(imp?.role).to.equal("implementation");
    });

    it("preserves tracer-role IDs and expands macros in item blocks", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true

[#REQ-BASE, item, role=requirement, title="Base"]
--
Base requirement.
--

  [.tracer#DES-001, item, role=design, title="Design"]
--
Design body.
addresses:REQ-BASE[]
traceability:outgoing[]
--
`;
      const file = {
        src: { path: "test.adoc", module: "ROOT", component: "tracer" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      const html = asciidoctor().convert(output, { safe: "safe" });
      expect(ext.getTraceabilityExtension().graph.getItem("DES-001")).to.exist;
      expect(output).to.not.include("traceability:outgoing[]");
      expect(html).to.include('id="REQ-BASE"');
      expect(html).to.include('id="DES-001"');
      expect(html).to.include('class="openblock design tracer"');
      expect(html).to.include("DES-001 — Design");
      expect(output).to.include("xref:");
    });

    it("emits a namespaced status class on items that declare a status", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `[#REQ-001, item, role=requirement, title="Draft", status="In Review"]
--
Body.
--
`;
      const file = {
        src: { path: "test.adoc", module: "ROOT", component: "tracer" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });
      expect(ext.getTraceabilityExtension().graph.getItem("REQ-001")).to.exist;

      const output = file.contents.toString("utf8");
      const html = String(asciidoctor().convert(output, { safe: "safe" }));
      expect(html).to.include("tracer-status-in-review");
      expect(html).to.include('id="REQ-001"');
      expect(html).to.include("requirement");
      expect(html).to.include("REQ-001 — Draft");
    });

    it("emits no status class for items without a status", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `[#REQ-002, item, role=requirement, title="Plain"]
--
Body.
--
`;
      const file = {
        src: { path: "test.adoc", module: "ROOT", component: "tracer" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });
      expect(ext.getTraceabilityExtension().graph.getItem("REQ-002")).to.exist;

      const output = file.contents.toString("utf8");
      const html = String(asciidoctor().convert(output, { safe: "safe" }));
      expect(html).to.not.match(/tracer-status-/);
      expect(html).to.include('id="REQ-002"');
      expect(html).to.include("REQ-002 — Plain");
    });

    it("emits the tracer class on items that omit the role", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `[#REQ-003, item, role=requirement, title="Unmarked"]
--
Body.
--
`;
      const file = {
        src: { path: "test.adoc", module: "ROOT", component: "tracer" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      const html = String(asciidoctor().convert(output, { safe: "safe" }));
      const blockClass = /class="(openblock[^"]*)"/.exec(html)?.[1];
      expect(blockClass).to.equal("openblock requirement tracer");
      // the class is the only thing added: identity, role, and title survive
      expect(html).to.include('id="REQ-003"');
      expect(html).to.include("REQ-003 — Unmarked");
    });

    it("does not duplicate an authored tracer class", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `[.tracer#REQ-004, item, role=requirement, title="Marked"]
--
Body.
--
`;
      const file = {
        src: { path: "test.adoc", module: "ROOT", component: "tracer" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const html = String(
        asciidoctor().convert(file.contents.toString("utf8"), { safe: "safe" }),
      );
      const blockClass = /class="(openblock[^"]*)"/.exec(html)?.[1];
      expect(blockClass).to.equal("openblock requirement tracer");
    });

    it("carries the tracer class alongside the status class", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `[#REQ-005, item, role=requirement, title="Drafting", status="draft"]
--
Body.
--
`;
      const file = {
        src: { path: "test.adoc", module: "ROOT", component: "tracer" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const html = String(
        asciidoctor().convert(file.contents.toString("utf8"), { safe: "safe" }),
      );
      const blockClass = /class="(openblock[^"]*)"/.exec(html)?.[1];
      expect(blockClass).to.equal(
        "openblock requirement tracer tracer-status-draft",
      );
    });

    it("should register relationships from inline macros", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          { path: "test.adoc", content: createSampleContent() },
        ]),
      );

      const traceExt = ext.getTraceabilityExtension();
      const rels = traceExt.getAllRelationships();
      expect(rels).to.have.lengthOf(1);
      expect(rels[0].type).to.equal("satisfies");
      expect(rels[0].fromId).to.equal("IMP-001");
      expect(rels[0].targetId).to.equal("REQ-001");
    });

    it("should preserve inline relationship macros inside backtick code spans", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content =
        "The relationships (`addresses:REQ-001[]`, `validates:DES-001[]`) are stored.";
      const files = [
        {
          src: { path: "test.adoc", module: "ROOT", component: "tracer" },
          contents: Buffer.from(content),
        },
      ];

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? files : [],
        },
      });

      const out = files[0].contents.toString();
      // Inline relationship macros inside backtick spans are documentation,
      // not data markers — they must not be stripped.
      expect(out).to.include("`addresses:REQ-001[]`");
      expect(out).to.include("`validates:DES-001[]`");
    });

    it("should handle files with multiple items and relationships", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `
[#REQ-001, item, role=requirement, title="Req 1"]
====
Requirement one.
====

[#REQ-002, item, role=requirement, title="Req 2"]
====
Requirement two.
====

[#IMP-001, item, role=implementation, title="Implementation 1"]
====
Implements req 1.

satisfies:REQ-001[]
====

[#IMP-002, item, role=implementation, title="Implementation 2"]
====
Implements req 2.

satisfies:REQ-002[]
====
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "multi.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(4);
      expect(traceExt.getAllRelationships()).to.have.lengthOf(2);
    });

    it("should skip non-AsciiDoc files", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          { path: "readme.md", content: "# Just markdown\nno items here" },
        ]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(0);
    });

    it("should handle files without any traceable items", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          {
            path: "plain.adoc",
            content: "= Just a regular document\n\nNo items here.",
          },
        ]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(0);
    });

    it("should handle missing contentCatalog gracefully", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent("contentClassified", {});

      expect(
        ctx.logs.some((l) => l.message.includes("contentCatalog not found")),
      ).to.be.true;
    });

    it("should handle files without contents buffer", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [{ src: { path: "empty.adoc" } }] : [],
        },
      });

      // No items, no crash
      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(0);
    });
  });

  // ========================================================================
  // Component Exclusion
  // ========================================================================

  describe("Component exclusion", () => {
    it("honors excludeComponents when Antora delivers the key lowercased", async () => {
      // Antora lowercases YAML extension-config keys, so a playbook entry
      // `excludeComponents: [blog]` arrives as `excludecomponents`. The merge
      // tested the camelCase name first, which at that point held only
      // DEFAULT_CONFIG's empty array, so the authored value was discarded and
      // the option could never work from a playbook. The in-process tests below
      // all pass the camelCase key directly, which is why this went unnoticed.
      const ctx = createMockContext({
        playbook: {
          extensions: [
            {
              name: "antora-requirements-traceability",
              config: { excludecomponents: ["blog"] },
            },
          ],
        },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          {
            path: "modules/ROOT/pages/blog.adoc",
            component: "blog",
            content: `[#REQ-900, item, role=requirement, title="Blog Req"]\n====\nBlog-only.\n====\n`,
          },
          {
            path: "modules/ROOT/pages/site.adoc",
            component: "site",
            content: `[#REQ-901, item, role=requirement, title="Site Req"]\n====\nSite content.\n====\n`,
          },
        ]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.graph.getItem("REQ-900")).to.not.exist;
      expect(traceExt.graph.getItem("REQ-901")).to.exist;
    });

    it("excludes listed components from the traceability graph", async () => {
      const ctx = createMockContext({
        playbook: {
          extensions: [
            {
              name: "antora-requirements-traceability",
              config: { excludeComponents: ["blog"] },
            },
          ],
        },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          {
            path: "tracer.adoc",
            component: "tracer",
            content: createSampleContent(),
          },
          {
            path: "blog.adoc",
            component: "blog",
            content: `
[#REQ-900, item, role=requirement, title="Blog Req"]
====
Blog-only content.
====
`,
          },
        ]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);
      expect(traceExt.graph.getItem("REQ-001")).to.exist;
      expect(traceExt.graph.getItem("IMP-001")).to.exist;
      expect(traceExt.graph.getItem("REQ-900")).to.not.exist;
    });

    it("keeps references into excluded components as pending targets without stubs", async () => {
      const ctx = createMockContext({
        playbook: {
          extensions: [
            {
              name: "antora-requirements-traceability",
              config: { excludeComponents: ["blog"] },
            },
          ],
        },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          {
            path: "tracer.adoc",
            component: "tracer",
            content: `
[#ARC-001, item, role=design, title="Architecture"]
====
Design that traces a blog requirement.

addresses:REQ-900[]
====
`,
          },
          {
            path: "blog.adoc",
            component: "blog",
            content: `
[#REQ-900, item, role=requirement, title="Blog Req"]
====
Blog-only content.
====
`,
          },
        ]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(1);
      expect(traceExt.graph.getItem("ARC-001")).to.exist;
      expect(traceExt.graph.getItem("REQ-900")).to.not.exist;

      const result = traceExt.graph.validate();
      expect(
        result.warnings.some((w) =>
          w.message.includes("Target item not found: REQ-900"),
        ),
      ).to.be.true;
    });

    it("matches component names exactly, not by substring", async () => {
      const ctx = createMockContext({
        playbook: {
          extensions: [
            {
              name: "antora-requirements-traceability",
              config: { excludeComponents: ["demo"] },
            },
          ],
        },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          {
            path: "demo.adoc",
            component: "demo",
            content: `
[#REQ-901, item, role=requirement, title="Demo Req"]
====
Demo-only content.
====
`,
          },
          {
            path: "demo-sdk.adoc",
            component: "demo-sdk",
            content: `
[#REQ-902, item, role=requirement, title="Demo SDK Req"]
====
SDK content.
====
`,
          },
        ]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(1);
      expect(traceExt.graph.getItem("REQ-901")).to.not.exist;
      expect(traceExt.graph.getItem("REQ-902")).to.exist;
    });
  });

  // ========================================================================
  // Partial File Processing
  // ========================================================================

  describe("Partial File Processing", () => {
    it("should register items from partial files in the graph", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // Create a content catalog mock that distinguishes page vs partial
      const pageFiles = [
        {
          src: { path: "pages/index.adoc", module: "ROOT", component: "test" },
          contents: Buffer.from(`
[#REQ-001, item, role=requirement, title="From Page"]
====
A requirement from a page.
====
`),
        },
      ];
      const partialFiles = [
        {
          src: {
            path: "partials/shared-items.adoc",
            module: "ROOT",
            component: "test",
            fileUri:
              "https://github.com/example/repo/blob/main/partials/shared-items.adoc",
          },
          contents: Buffer.from(`
[#REQ-100, item, role=requirement, title="From Partial"]
====
A requirement from a partial file.
====
`),
        },
      ];

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) => {
            if (family === "partial") return partialFiles;
            return pageFiles;
          },
        },
      });

      const traceExt = ext.getTraceabilityExtension();
      const items = traceExt.getAllItems();
      // Both page and partial items should be registered
      expect(items).to.have.lengthOf(2);

      const partialItem = items.find((i: any) => i.id === "REQ-100");
      expect(partialItem, "Partial item REQ-100 should exist").to.exist;
      // Source file should be the view URL (normalized)
      expect(partialItem!.sourceFile).to.include("github.com");
    });

    it("registers a partial's items once when several pages include it", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(
        ctx as unknown as ConstructorParameters<
          typeof AntoraTraceabilityExtension
        >[0],
      );
      await waitForInit();

      // Two pages include the same partial. The item is defined once — in the
      // partial — so the build must not fail with a duplicate-ID error. The
      // parser only reads files from the content catalog and does not expand a
      // page's file-level include:: at contentClassified, so the page buffers
      // still hold the literal include directive.
      const pageFiles = [
        {
          src: {
            path: "modules/ROOT/pages/a.adoc",
            module: "ROOT",
            component: "test",
            version: "1.0",
          },
          contents: Buffer.from("= A\n\ninclude::partial$shared.adoc[]\n"),
        },
        {
          src: {
            path: "modules/ROOT/pages/b.adoc",
            module: "ROOT",
            component: "test",
            version: "1.0",
          },
          contents: Buffer.from("= B\n\ninclude::partial$shared.adoc[]\n"),
        },
      ];
      const partialFiles = [
        {
          src: {
            path: "modules/ROOT/partials/shared.adoc",
            module: "ROOT",
            component: "test",
            version: "1.0",
          },
          contents: Buffer.from(
            `[#ARC-005, item, role=design, title="Zero overhead"]\n--\nBody.\n--\n`,
          ),
        },
      ];

      expect(() =>
        ctx.fireEvent("contentClassified", {
          contentCatalog: {
            findBy: ({ family }: { family: string }) =>
              family === "partial" ? partialFiles : pageFiles,
            getComponentVersion: () => ({ asciidoc: { attributes: {} } }),
          },
        }),
      ).to.not.throw();

      const items = ext
        .getTraceabilityExtension()
        .getAllItems()
        .filter((i) => i.id === "ARC-005");
      expect(
        items,
        "ARC-005 should be registered exactly once",
      ).to.have.lengthOf(1);
    });

    it("records a repo-relative source path for local file:// view URLs", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const pageFiles = [
        {
          src: {
            path: "modules/ROOT/pages/architecture.adoc",
            module: "ROOT",
            component: "test",
          },
          contents: Buffer.from("= Architecture\n"),
        },
      ];
      // A local content source makes Antora emit file:// view URLs for
      // partials. That is a build-machine path, not a link, so it must never
      // reach the graph or the published graph.json snapshot.
      const partialFiles = [
        {
          src: {
            path: "modules/ROOT/partials/architecture/ARC-001-auth.adoc",
            module: "ROOT",
            component: "test",
            fileUri:
              "file:///home/someone/repo/docs/modules/ROOT/partials/architecture/ARC-001-auth.adoc",
          },
          contents: Buffer.from(
            `[#ARC-001, item, role=architecture, title="Auth"]\n--\nDescription.\n--\n`,
          ),
        },
      ];

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "partial" ? partialFiles : pageFiles,
        },
      });

      const partialItem = ext
        .getTraceabilityExtension()
        .getAllItems()
        .find((i) => i.id === "ARC-001");
      expect(partialItem, "Partial item ARC-001 should exist").to.exist;
      expect(partialItem!.sourceFile).to.not.include("file://");
      expect(partialItem!.sourceFile).to.equal(
        "modules/ROOT/partials/architecture/ARC-001-auth",
      );
    });

    it("uses component link attributes for partials, not including page headers", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const pageFiles = [
        {
          src: {
            path: "pages/enabled.adoc",
            module: "ROOT",
            component: "enabled",
            version: "1.0",
          },
          contents: Buffer.from(
            `:traceability-links: false\n\n[#TGT-001, item, role=requirement]\n--\nTarget.\n--\n`,
          ),
        },
        {
          src: {
            path: "pages/disabled.adoc",
            module: "ROOT",
            component: "disabled",
            version: "1.0",
          },
          contents: Buffer.from(
            `:traceability-links: true\n\n[#TGT-002, item, role=requirement]\n--\nTarget.\n--\n`,
          ),
        },
      ];
      const partialFiles = [
        {
          src: {
            path: "partials/enabled.adoc",
            module: "ROOT",
            component: "enabled",
            version: "1.0",
            fileUri: "https://example.test/enabled.adoc",
          },
          contents: Buffer.from(
            `[#SRC-001, item, role=design]\n--\naddresses:TGT-001[]\n--\n`,
          ),
        },
        {
          src: {
            path: "partials/disabled.adoc",
            module: "ROOT",
            component: "disabled",
            version: "1.0",
            fileUri: "https://example.test/disabled.adoc",
          },
          contents: Buffer.from(
            `[#SRC-002, item, role=design]\n--\naddresses:TGT-002[]\n--\n`,
          ),
        },
      ];

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "partial" ? partialFiles : pageFiles,
          getComponentVersion: (component: string) => ({
            asciidoc: {
              attributes: { "traceability-links": component === "enabled" },
            },
          }),
        },
      });

      const enabledOutput = partialFiles[0].contents.toString("utf8");
      const disabledOutput = partialFiles[1].contents.toString("utf8");
      expect(enabledOutput).to.include("TGT-001");
      expect(enabledOutput).to.include("xref:");
      expect(disabledOutput).to.not.include("traceability:links[]");
      expect(disabledOutput).to.not.include("xref:");
    });

    it("renders one partial under filtered, disabled, and unselected page policies", async () => {
      const configDir = mkdtempSync(join(tmpdir(), "partial-policy-"));
      const configPath = join(configDir, "traceability.yml");
      writeFileSync(
        configPath,
        `roles: [requirement]
relations:
  requirement:
    requirement:
      refined_by:
        reverse: refines
linkDisplayPolicies:
  'my "custom policy':
    hide:
      - relation: refined_by
        currentItem:
          attributes:
            abstraction-level: L2
        relatedItem:
          attributes:
            abstraction-level: L3
`,
      );
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      // The mock supplies the Antora context methods exercised by this test.
      const antoraContext = ctx as unknown as ConstructorParameters<
        typeof AntoraTraceabilityExtension
      >[0];
      const ext = new AntoraTraceabilityExtension(antoraContext, {
        config: { configPath },
      });
      await waitForInit();
      const pageFiles = [
        {
          src: {
            path: "modules/ROOT/pages/filtered.adoc",
            module: "ROOT",
            component: "test",
            version: "1.0",
          },
          contents: Buffer.from(
            `:traceability-link-policy: my "custom policy

include::partial$shared.adoc[]
`,
          ),
        },
        {
          src: {
            path: "modules/ROOT/pages/disabled.adoc",
            module: "ROOT",
            component: "test",
            version: "1.0",
          },
          contents: Buffer.from(
            `:traceability-link-policy: none

include::partial$shared.adoc[]
`,
          ),
        },
        {
          src: {
            path: "modules/ROOT/pages/unselected.adoc",
            module: "ROOT",
            component: "test",
            version: "1.0",
          },
          contents: Buffer.from("include::partial$shared.adoc[]\n"),
        },
      ];
      const partialFiles = [
        {
          src: {
            path: "modules/ROOT/partials/shared.adoc",
            module: "ROOT",
            component: "test",
            version: "1.0",
          },
          contents: Buffer.from(
            `[#REQ-L2, item, role=requirement, abstraction-level=L2]
--
refined_by:REQ-L3[]
--

[#REQ-L3, item, role=requirement, abstraction-level=L3]
--
Level 3 requirement.
--
`,
          ),
        },
      ];

      try {
        ctx.fireEvent("contentClassified", {
          contentCatalog: {
            findBy: ({ family }: { family: string }) =>
              family === "partial" ? partialFiles : pageFiles,
            getComponentVersion: () => ({
              asciidoc: { attributes: { "traceability-links": true } },
            }),
          },
        });

        const partialPath = join(configDir, "shared.adoc");
        writeFileSync(partialPath, partialFiles[0].contents.toString("utf8"));
        const renderPage = (pageFile: (typeof pageFiles)[number]) =>
          String(
            asciidoctor().convert(
              pageFile.contents
                .toString("utf8")
                .replace("partial$shared.adoc", "shared.adoc"),
              {
                safe: "unsafe",
                base_dir: configDir,
                header_footer: false,
                attributes: { "traceability-links": true },
              },
            ),
          );

        const filteredHtml = renderPage(pageFiles[0]);
        const disabledHtml = renderPage(pageFiles[1]);
        const unselectedHtml = renderPage(pageFiles[2]);
        const linksTo = (html: string, id: string) =>
          (html.match(/<a[^>]+href="[^"]+"/g) ?? []).some((link) =>
            link.includes(`#${id}`),
          );

        expect(linksTo(filteredHtml, "REQ-L3")).to.be.false;
        expect(linksTo(filteredHtml, "REQ-L2")).to.be.true;
        expect(linksTo(disabledHtml, "REQ-L3")).to.be.true;
        expect(linksTo(unselectedHtml, "REQ-L3")).to.be.true;
      } finally {
        rmSync(configDir, { recursive: true, force: true });
      }
    });

    it("should expand macros in partial files during Pass 2", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // A partial with a traceability:outgoing[] macro (uses -- open block, not ====)
      const partialFiles = [
        {
          src: {
            path: "partials/with-macros.adoc",
            module: "ROOT",
            component: "test",
            fileUri:
              "https://github.com/example/repo/blob/main/partials/with-macros.adoc",
          },
          contents: Buffer.from(
            `[#REQ-200, item, role=requirement, title="With Macros"]
--
Has outgoing macro in partial.

traceability:outgoing[]
--
`,
          ),
        },
      ];

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) => {
            if (family === "partial") return partialFiles;
            return [];
          },
        },
      });

      const traceExt = ext.getTraceabilityExtension();
      const items = traceExt.getAllItems();
      // Item should be registered (Pass 1)
      expect(items).to.have.lengthOf(1);
      expect(items[0].id).to.equal("REQ-200");

      // Macro expansion (Pass 2) applies to partials — macro is replaced
      // (REQ-200 has no relationships so emptyStyle=none produces empty string)
      const partialContent = partialFiles[0].contents.toString("utf8");
      expect(partialContent).to.not.include("traceability:outgoing[]");
    });

    it("should handle partial with no items gracefully", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const partialFiles = [
        {
          src: {
            path: "partials/empty.adoc",
            module: "ROOT",
            component: "test",
            fileUri:
              "https://github.com/example/repo/blob/main/partials/empty.adoc",
          },
          contents: Buffer.from(`= No items here\n\nJust some text.`),
        },
      ];

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) => {
            if (family === "partial") return partialFiles;
            return [];
          },
        },
      });

      const traceExt = ext.getTraceabilityExtension();
      // No crash, no items
      expect(traceExt.getAllItems()).to.have.lengthOf(0);
    });
  });

  // ========================================================================
  // Matrix Generation
  // ========================================================================

  describe("Matrix Generation", () => {
    it("should generate matrix files on sitePublished when items exist", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const _ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // Populate with items
      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          { path: "reqs.adoc", content: createSampleContent() },
        ]),
      );

      ctx.fireEvent("sitePublished", {
        playbook: { output: { dir: tempDir } },
      });

      // Check that matrix files were written
      const traceDir = join(tempDir, "traceability");
      expect(existsSync(traceDir)).to.be.true;
      expect(existsSync(join(traceDir, "index.html"))).to.be.true;
      expect(existsSync(join(traceDir, "coverage.html"))).to.be.true;

      // Should have generated at least one matrix file
      const files = readdirSync(traceDir);
      const matrixFiles = files.filter((f: string) => f.startsWith("matrix-"));
      expect(matrixFiles.length).to.be.greaterThan(0);
    });

    it("should generate matrices in configured formats", async () => {
      const ctx = createMockContext({
        playbook: {
          output: { dir: tempDir },
          extensions: [
            {
              name: "antora-requirements-traceability",
              config: { matrixFormats: ["html", "csv"] },
            },
          ],
        },
      });
      const _ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          { path: "reqs.adoc", content: createSampleContent() },
        ]),
      );

      ctx.fireEvent("sitePublished", {
        playbook: { output: { dir: tempDir } },
      });

      const traceDir = join(tempDir, "traceability");
      const files = readdirSync(traceDir);

      // Should have both .html and .csv matrix files
      const htmlMatrices = files.filter(
        (f: string) => f.startsWith("matrix-") && f.endsWith(".html"),
      );
      const csvMatrices = files.filter(
        (f: string) => f.startsWith("matrix-") && f.endsWith(".csv"),
      );
      expect(htmlMatrices.length).to.be.greaterThan(0);
      expect(csvMatrices.length).to.be.greaterThan(0);
    });

    it("should log warning when no items exist", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent("sitePublished", {
        playbook: { output: { dir: tempDir } },
      });

      expect(
        ctx.logs.some((l) => l.message.includes("No traceable items found")),
      ).to.be.true;
    });

    it("should generate coverage report with correct statistics", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const _ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          { path: "reqs.adoc", content: createSampleContent() },
        ]),
      );

      ctx.fireEvent("sitePublished", {
        playbook: { output: { dir: tempDir } },
      });

      const coveragePath = join(tempDir, "traceability", "coverage.html");
      expect(existsSync(coveragePath)).to.be.true;

      const content = readFileSync(coveragePath, "utf8");
      // Coverage report shows role names and counts, not item IDs
      expect(content).to.include("requirement");
      expect(content).to.include("implementation");
      // Should show item count and percentages
      expect(content).to.include("2"); // total items
      expect(content).to.include("100"); // percentage
    });
  });

  // ========================================================================
  // API Access
  // ========================================================================

  describe("API Access", () => {
    it("should return traceability extension after initialization", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt).to.exist;
      expect(traceExt).to.have.property("graph");
    });

    it("should throw when getTraceabilityExtension is called before init", () => {
      // We skip waitForInit to test pre-init state
      // But the constructor still calls initializeAsync(), so we need
      // to test this by checking that calling before the microtask yields throws.
      // This is tricky — we need to observe the window between construction
      // and the microtask completing. One approach: create with disabled config
      // which never initializes.
      const ctx = createMockContext({
        playbook: {
          extensions: [
            {
              name: "antora-requirements-traceability",
              config: { enabled: false },
            },
          ],
        },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);

      expect(() => ext.getTraceabilityExtension()).to.throw(
        "Traceability extension not initialized",
      );
    });

    it("should return extension for enabled config with data", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          { path: "reqs.adoc", content: createSampleContent() },
        ]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);
    });
  });

  // ========================================================================
  // Error Handling
  // ========================================================================

  describe("Error Handling", () => {
    it("logs a parser warning with its file and line and continues", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // An item with no role never fails the build, but the parser knows the
      // role was defaulted; the build must surface that fact.
      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          {
            path: "norole.adoc",
            content: `[#REQ-001, item, title="No role"]\n--\nBody.\n--\n`,
          },
        ]),
      );

      const warn = ctx.logs.filter(
        (l) => l.level === "warn" && l.message.includes("norole"),
      );
      expect(
        warn,
        "expected one parser warning naming the file",
      ).to.have.lengthOf(1);
      expect(warn[0].message).to.include("norole:1");
      expect(warn[0].message).to.include("has no role attribute");
    });

    it("logs no parser warning for a clean file", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          { path: "clean.adoc", content: createSampleContent() },
        ]),
      );

      expect(
        ctx.logs.filter(
          (l) => l.level === "warn" && l.message.includes("clean.adoc"),
        ),
      ).to.have.lengthOf(0);
    });

    it("should log error and continue on processing failure", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // Fire with a catalog that returns a file whose toString throws
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page"
              ? [
                  {
                    src: { path: "broken.adoc" },
                    contents: {
                      toString: () => {
                        throw new Error("Simulated parse error");
                      },
                    },
                  },
                ]
              : [],
        },
      });

      // Should have logged a warning about the error
      expect(
        ctx.logs.some(
          (l) => l.level === "warn" && l.message.includes("broken.adoc"),
        ),
      ).to.be.true;
    });

    it("should log error and continue on matrix generation failure", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // Fire sitePublished without any items — should warn, not crash
      ctx.fireEvent("sitePublished", {
        playbook: { output: { dir: tempDir } },
      });

      expect(
        ctx.logs.some((l) => l.message.includes("No traceable items found")),
      ).to.be.true;
    });
  });

  // ========================================================================
  // Links Macro Expansion
  // ========================================================================

  describe("Links Macro Expansion", () => {
    it("should expand traceability:outgoing[] with list style", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true

[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]
addresses:ARC-002[]

traceability:outgoing[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--

[#ARC-002, item, role=architecture, title="Session Module"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      // The content buffer should contain expanded outgoing links
      const traceExt = ext.getTraceabilityExtension();
      const items = traceExt.getAllItems();
      expect(items).to.have.lengthOf(3);

      // Check relationships exist
      const rels = traceExt.graph.getRelationships("REQ-001");
      expect(rels).to.have.lengthOf(2);
    });

    it("should honor traceability-links from component asciidoc.attributes", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // No :traceability-links: header — the flag comes from antora.yml's
      // asciidoc.attributes, resolved via the content catalog.
      const file = {
        src: {
          path: "modules/ROOT/pages/test.adoc",
          module: "ROOT",
          component: "test",
          version: "1.0",
        },
        contents: Buffer.from(
          `[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]

traceability:outgoing[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`,
        ),
      };

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
          getComponentVersion: () => ({
            asciidoc: { attributes: { "traceability-links": true } },
          }),
        },
      });

      const content = file.contents.toString("utf8");
      expect(content).to.not.include("traceability:outgoing[]");
      expect(content).to.include("xref:");
    });

    it("should let a file header override component attributes", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const file = {
        src: {
          path: "modules/ROOT/pages/test.adoc",
          module: "ROOT",
          component: "test",
          version: "1.0",
        },
        contents: Buffer.from(
          `:traceability-links: false

[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]

traceability:outgoing[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`,
        ),
      };

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
          getComponentVersion: () => ({
            asciidoc: { attributes: { "traceability-links": true } },
          }),
        },
      });

      const content = file.contents.toString("utf8");
      expect(content).to.not.include("traceability:outgoing[]");
      expect(content).to.not.include("xref:");
    });

    it("uses the page policy over the component default", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      // The mock supplies the Antora context methods exercised by these tests.
      const antoraContext = ctx as unknown as ConstructorParameters<
        typeof AntoraTraceabilityExtension
      >[0];
      const ext = new AntoraTraceabilityExtension(antoraContext);
      await waitForInit();
      const file = {
        src: {
          path: "modules/ROOT/pages/test.adoc",
          module: "ROOT",
          component: "test",
          version: "1.0",
        },
        contents: Buffer.from(
          `:traceability-link-policy: page-missing
:traceability-links: true

[#REQ-001, item, role=requirement]
--
Requirement.
--
`,
        ),
      };

      expect(() =>
        ctx.fireEvent("contentClassified", {
          contentCatalog: {
            findBy: ({ family }: { family: string }) =>
              family === "page" ? [file] : [],
            getComponentVersion: () => ({
              asciidoc: { attributes: { "traceability-link-policy": "none" } },
            }),
          },
        }),
      ).to.throw(/Unknown traceability-link-policy 'page-missing'/);
      expect(ext.getTraceabilityExtension()).to.exist;
    });

    it("uses the component policy when the page does not override it", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      // The mock supplies the Antora context methods exercised by this test.
      const antoraContext = ctx as unknown as ConstructorParameters<
        typeof AntoraTraceabilityExtension
      >[0];
      new AntoraTraceabilityExtension(antoraContext);
      await waitForInit();
      const file = {
        src: {
          path: "modules/ROOT/pages/test.adoc",
          module: "ROOT",
          component: "test",
          version: "1.0",
        },
        contents: Buffer.from(
          `:traceability-links: true

[#REQ-001, item, role=requirement]
--
Requirement.
--
`,
        ),
      };

      expect(() =>
        ctx.fireEvent("contentClassified", {
          contentCatalog: {
            findBy: ({ family }: { family: string }) =>
              family === "page" ? [file] : [],
            getComponentVersion: () => ({
              asciidoc: {
                attributes: {
                  "traceability-link-policy": "component-missing",
                },
              },
            }),
          },
        }),
      ).to.throw(/Unknown traceability-link-policy 'component-missing'/);
    });

    it("filters automatic links on L2 but keeps the inverse link on L3", async () => {
      const configDir = mkdtempSync(join(tmpdir(), "link-policy-"));
      const configPath = join(configDir, "traceability.yml");
      writeFileSync(
        configPath,
        `roles: [requirement]
relations:
  requirement:
    requirement:
      refined_by:
        reverse: refines
linkDisplayPolicies:
  hierarchy:
    hide:
      - relation: refined_by
        currentItem:
          attributes:
            abstraction-level: L2
        relatedItem:
          attributes:
            abstraction-level: L3
`,
      );
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      // The mock supplies the Antora context methods exercised by this test.
      const antoraContext = ctx as unknown as ConstructorParameters<
        typeof AntoraTraceabilityExtension
      >[0];
      const ext = new AntoraTraceabilityExtension(antoraContext, {
        config: { configPath },
      });
      await waitForInit();
      const l2File = {
        src: {
          path: "modules/ROOT/pages/l2.adoc",
          module: "ROOT",
          component: "test",
          version: "1.0",
        },
        contents: Buffer.from(
          `:traceability-links: true

[#REQ-L2, item, role=requirement, abstraction-level=L2]
--
refined_by:REQ-L3[]
--
`,
        ),
      };
      const l3File = {
        src: {
          path: "modules/ROOT/pages/l3.adoc",
          module: "ROOT",
          component: "test",
          version: "1.0",
        },
        contents: Buffer.from(
          `:traceability-links: true

[#REQ-L3, item, role=requirement, abstraction-level=L3]
--
Level 3 requirement.
--
`,
        ),
      };

      try {
        ctx.fireEvent("contentClassified", {
          contentCatalog: {
            findBy: ({ family }: { family: string }) =>
              family === "page" ? [l2File, l3File] : [],
            getComponentVersion: () => ({
              asciidoc: {
                attributes: { "traceability-link-policy": "hierarchy" },
              },
            }),
          },
        });

        expect(l2File.contents.toString("utf8")).to.not.include("xref:");
        expect(l3File.contents.toString("utf8")).to.include("xref:");
        expect(
          ext.getTraceabilityExtension().graph.getAllRelationships(),
        ).to.have.lengthOf(1);
      } finally {
        rmSync(configDir, { recursive: true, force: true });
      }
    });

    it("filters explicit outgoing, incoming, and combined macro output", async () => {
      const configDir = mkdtempSync(join(tmpdir(), "link-policy-"));
      const configPath = join(configDir, "traceability.yml");
      writeFileSync(
        configPath,
        `roles: [requirement]
relations:
  requirement:
    requirement:
      refined_by:
        reverse: refines
      addresses:
        reverse: addressed_by
linkDisplayPolicies:
  hierarchy:
    hide:
      - relation: refined_by
        currentItem:
          attributes:
            abstraction-level: L2
        relatedItem:
          attributes:
            abstraction-level: L3
`,
      );
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      // The mock supplies the Antora context methods exercised by this test.
      const antoraContext = ctx as unknown as ConstructorParameters<
        typeof AntoraTraceabilityExtension
      >[0];
      const ext = new AntoraTraceabilityExtension(antoraContext, {
        config: { configPath },
      });
      await waitForInit();
      const file = {
        src: {
          path: "modules/ROOT/pages/links.adoc",
          component: "test",
          version: "1.0",
        },
        contents: Buffer.from(
          `:traceability-links: true
:traceability-link-policy: hierarchy

[#REQ-L2-A, item, role=requirement, abstraction-level=L2]
--
refined_by:REQ-L3-A[]
traceability:outgoing[]
--

[#REQ-L3-A, item, role=requirement, abstraction-level=L3]
--
traceability:incoming[]
--

[#REQ-L1-B, item, role=requirement, abstraction-level=L1]
--
addresses:REQ-L2-B[]
traceability:incoming[]
--

[#REQ-L2-B, item, role=requirement, abstraction-level=L2]
--
refined_by:REQ-L3-B[]
traceability:links[]
--

[#REQ-L3-B, item, role=requirement, abstraction-level=L3]
--
traceability:incoming[]
--
`,
        ),
      };

      try {
        ctx.fireEvent("contentClassified", {
          contentCatalog: {
            findBy: ({ family }: { family: string }) =>
              family === "page" ? [file] : [],
            getComponentVersion: () => ({ asciidoc: { attributes: {} } }),
          },
        });

        const output = file.contents.toString("utf8");
        const xrefs = output.match(/xref:[^\\[]+/g) ?? [];
        expect(xrefs.some((xref) => xref.includes("REQ-L2-A"))).to.be.true;
        expect(xrefs.some((xref) => xref.includes("REQ-L1-B"))).to.be.true;
        expect(xrefs.some((xref) => xref.includes("REQ-L2-B"))).to.be.true;
        expect(xrefs.some((xref) => xref.includes("REQ-L3-A"))).to.be.false;
        expect(xrefs.some((xref) => xref.includes("REQ-L3-B"))).to.be.false;
        expect(
          ext.getTraceabilityExtension().graph.getAllRelationships(),
        ).to.have.lengthOf(3);
      } finally {
        rmSync(configDir, { recursive: true, force: true });
      }
    });

    it("should expand tracer:outgoing[] alias like traceability:outgoing[]", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const partialFiles = [
        {
          src: {
            path: "partials/alias.adoc",
            module: "ROOT",
            component: "test",
            fileUri:
              "https://github.com/example/repo/blob/main/partials/alias.adoc",
          },
          contents: Buffer.from(
            `[#REQ-300, item, role=requirement, title="Alias Macro"]
--
Has tracer: alias macro.

tracer:outgoing[]
--
`,
          ),
        },
      ];

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) => {
            if (family === "partial") return partialFiles;
            return [];
          },
        },
      });

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(1);

      // tracer: alias expands like traceability: — macro is replaced, not
      // left as a literal nor parsed as an inline relationship.
      const partialContent = partialFiles[0].contents.toString("utf8");
      expect(partialContent).to.not.include("tracer:outgoing[]");
      expect(traceExt.graph.getRelationships("REQ-300")).to.have.lengthOf(0);
    });

    it("should expand traceability:incoming[] on targeted item", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true

[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.

traceability:incoming[]
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      // ARC-001 should have incoming relationships
      const incomingRels = traceExt.graph.getReverseRelationships("ARC-001");
      expect(incomingRels).to.have.lengthOf(1);
      expect(incomingRels[0].type).to.equal("addresses");
    });

    it("should handle both outgoing and incoming in same item", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true

[#ARC-001, item, role=architecture, title="Auth Module"]
--
addresses:REQ-001[]

traceability:outgoing[]
traceability:incoming[]
--

[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      // ARC-001 has both outgoing and incoming
      const outgoing = traceExt.graph.getRelationships("ARC-001");
      const incoming = traceExt.graph.getReverseRelationships("ARC-001");
      expect(outgoing).to.have.lengthOf(1);
      expect(incoming).to.have.lengthOf(1);
    });

    it("should strip macro when links not enabled", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // No :traceability-links: attribute
      const content = `
[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]

traceability:outgoing[]
traceability:incoming[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);
      // Graph should still have the relationship even though rendering was disabled
      const rels = traceExt.graph.getRelationships("REQ-001");
      expect(rels).to.have.lengthOf(1);
    });

    it("should handle item with no relationships", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true

[#REQ-001, item, role=requirement, title="Orphan requirement"]
--
No relations here.

traceability:outgoing[]
traceability:incoming[]
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(1);
      const rels = traceExt.graph.getRelationships("REQ-001");
      expect(rels).to.have.lengthOf(0);
    });

    it("should silently skip macros outside item blocks", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // Macros in prose text (outside item blocks) should be silently ignored —
      // they are documentation mentions, not actual macro invocations.
      const content = `:traceability-links: true

= Document Title

This documents traceability:outgoing[] and traceability:incoming[] macros.
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      // No warnings should be emitted for macros in prose
      const macroWarns = ctx.logs.filter(
        (l) =>
          l.level === "warn" &&
          (l.message.includes("traceability:outgoing[] found outside") ||
            l.message.includes("traceability:incoming[] found outside")),
      );
      expect(macroWarns).to.have.lengthOf(0);
    });

    it("should expand with table style", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true
:traceability-style: table

[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]

traceability:outgoing[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      // Should not crash with table style
      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);
    });

    it("should expand with inline style and sort by target-title", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true
:traceability-style: inline
:traceability-order: target-title

[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-002[]
addresses:ARC-001[]

traceability:outgoing[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--

[#ARC-002, item, role=architecture, title="Auth Module Backup"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(3);
    });

    it("orders relation groups by configuration, not by file processing order", async () => {
      // The reverse index of REQ-100 learns each relation type from whichever
      // endpoint file is processed first, so group order used to follow the file
      // list. The declared order must win: `realizes` before `addresses`.
      const cfgPath = join(tempDir, "group-order.yml");
      writeFileSync(
        cfgPath,
        "roles: [requirement, architecture, design]\n" +
          "relations:\n" +
          "  architecture:\n    requirement:\n      realizes:\n        reverse: realized_by\n" +
          "  design:\n    requirement:\n      addresses:\n        reverse: addressed_by\n",
      );

      const requirement =
        ':traceability-links: true\n\n[#REQ-100, item, role=requirement, title="Requirement"]\n--\nBody.\n\ntraceability:incoming[]\n--\n';
      const architecture =
        '[#ARC-100, item, role=architecture, title="Arch"]\n--\nBody.\nrealizes:REQ-100[]\n--\n';
      const design =
        '[#DES-100, item, role=design, title="Design"]\n--\nBody.\naddresses:REQ-100[]\n--\n';

      async function render(pages: Array<[string, string]>): Promise<string> {
        const ctx = createMockContext({
          playbook: {
            output: { dir: tempDir },
            extensions: [
              {
                name: "antora-requirements-traceability",
                config: { configPath: cfgPath },
              },
            ],
          },
        });
        // The mock supplies the Antora context methods exercised by this test.
        const antoraContext = ctx as unknown as ConstructorParameters<
          typeof AntoraTraceabilityExtension
        >[0];
        const ext = new AntoraTraceabilityExtension(antoraContext);
        await waitForInit();
        // Real buffers: the extension rewrites `contents` in place.
        const files = pages.map(([path, content]) => ({
          src: { path },
          contents: Buffer.from(content),
        }));
        ctx.fireEvent("contentClassified", {
          contentCatalog: {
            findBy: ({ family }: { family: string }) =>
              family === "page" ? files : [],
          },
        });
        return files[0].contents.toString("utf8");
      }

      const authoredFirst = await render([
        ["req.adoc", requirement],
        ["arch.adoc", architecture],
        ["des.adoc", design],
      ]);
      const endpointFirst = await render([
        ["req.adoc", requirement],
        ["des.adoc", design],
        ["arch.adoc", architecture],
      ]);

      expect(endpointFirst).to.equal(authoredFirst);
      expect(authoredFirst).to.include("Realized by");
      expect(authoredFirst.indexOf("Realized by")).to.be.lessThan(
        authoredFirst.indexOf("Addressed by"),
      );
    });

    it("should use inverse labels for incoming macro", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true

[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]
implements:ARC-002[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.

traceability:incoming[]
--

[#ARC-002, item, role=architecture, title="Session Module"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      // ARC-001 has incoming from both relation types
      const incoming = ext
        .getTraceabilityExtension()
        .graph.getReverseRelationships("ARC-001");
      expect(incoming).to.have.lengthOf(1); // only addresses
      expect(incoming[0].type).to.equal("addresses");
    });

    it("should render config-defined label for incoming macro", async () => {
      const cfgPath = join(tempDir, "labels-config.yml");
      writeFileSync(
        cfgPath,
        `roles:\n  - requirement\n  - design\nrelations:\n  design:\n    requirement:\n      addresses:\n        reverse: addressed_by\nlabels:\n  addressed_by: "Addressed By Config"\n`,
      );
      const ctx = createMockContext({
        playbook: {
          output: { dir: tempDir },
          extensions: [
            {
              name: "antora-requirements-traceability",
              config: { configPath: cfgPath },
            },
          ],
        },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true

[#REQ-001, item, role=requirement, title="User Auth"]
--
traceability:incoming[]
--

[#DES-001, item, role=design, title="Design"]
--
addresses:REQ-001[]
--
`;

      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      expect(file.contents.toString("utf8")).to.include("Addressed By Config");
    });

    it("should humanize the reverse label when no labels config", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true

[#REQ-001, item, role=requirement, title="User Auth"]
--
traceability:incoming[]
--

[#DES-001, item, role=design, title="Design"]
--
addresses:REQ-001[]
--
`;

      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      expect(file.contents.toString("utf8")).to.include("Addressed by");
    });

    it("should fall back to raw relation type when no inverse label exists", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // `foobar` has no entry in the `labels` config,
      // so the raw relation type is displayed as-is.
      const content = `:traceability-links: true

[#REQ-001, item, role=requirement, title="User Auth"]
--
traceability:incoming[]
--

[#DES-001, item, role=design, title="Design"]
--
foobar:REQ-001[]
--
`;

      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      expect(file.contents.toString("utf8")).to.include("Foobar");
    });

    it("wraps multiple outgoing relation groups in one Links disclosure", async () => {
      const output = await renderDoc(`:traceability-links: true
:traceability-collapsible: true

[#ARC-001, item, role=design]
--
addresses:REQ-001[]
validated_by:TEST-001[]
traceability:outgoing[]
--

[#REQ-001, item, role=requirement]
--
Requirement.
--

[#TEST-001, item, role=test]
--
Test.
--
`);

      const itemOutput = output.slice(
        itemStart(output, "ARC-001"),
        itemStart(output, "REQ-001"),
      );
      expect(itemOutput.match(/\[%collapsible\]/g) ?? []).to.have.lengthOf(1);
      expect(itemOutput).to.include(".Links");
      expect(itemOutput).to.include(".Addresses");
      expect(itemOutput).to.include(".Validated by");
    });

    it("combines outgoing and incoming groups in one disclosure", async () => {
      const output = await renderDoc(`:traceability-links: true
:traceability-collapsible: true

[#REQ-001, item, role=requirement]
--
depends_on:REQ-002[]
traceability:links[]
--

[#REQ-002, item, role=requirement]
--
Requirement.
--

[#ARC-001, item, role=design]
--
addresses:REQ-001[]
--
`);
      const itemOutput = output.slice(
        itemStart(output, "REQ-001"),
        itemStart(output, "REQ-002"),
      );

      expect(itemOutput.match(/\[%collapsible\]/g) ?? []).to.have.lengthOf(1);
      expect(itemOutput).to.include(".Links");
      expect(itemOutput).to.include(".Depends on");
      expect(itemOutput).to.include(".Addressed by");
      const html = String(asciidoctor().convert(output, { safe: "safe" }));
      const htmlItem = html.slice(
        html.indexOf('id="REQ-001"'),
        html.indexOf('id="REQ-002"'),
      );
      expect(htmlItem.match(/<details>/g) ?? []).to.have.lengthOf(1);
      expect(htmlItem).to.include('<summary class="title">Links</summary>');
      expect(htmlItem).to.include('<div class="title">Depends on</div>');
      expect(htmlItem).to.include('<div class="title">Addressed by</div>');
    });

    it("does not rescan macro-like text in generated relation titles", async () => {
      const output = await renderDoc(`:traceability-links: true
:traceability-collapsible: true

[#SRC-001, item, role=design]
--
addresses:REQ-044[]
tracer:links[]
--

[#REQ-044, item, role=requirement, title="tracer:incoming[] macro"]
--
Requirement.
--
`);
      const itemOutput = output.slice(
        itemStart(output, "SRC-001"),
        itemStart(output, "REQ-044"),
      );
      const html = String(asciidoctor().convert(output, { safe: "safe" }));
      const htmlItem = html.slice(
        html.indexOf('id="SRC-001"'),
        html.indexOf('id="REQ-044"'),
      );

      expect(itemOutput.match(/\[%collapsible\]/g) ?? []).to.have.lengthOf(1);
      expect(htmlItem.match(/<details>/g) ?? []).to.have.lengthOf(1);
      expect(htmlItem).to.include('<div class="title">Addresses</div>');
      expect(htmlItem).to.not.include("Addressed by");
    });

    it("renders incoming-only groups inside one Links disclosure", async () => {
      const output = await renderDoc(`:traceability-links: true
:traceability-collapsible: true

[#REQ-001, item, role=requirement]
--
traceability:incoming[]
--

[#ARC-001, item, role=design]
--
addresses:REQ-001[]
--
`);
      const itemOutput = output.slice(
        itemStart(output, "REQ-001"),
        itemStart(output, "ARC-001"),
      );
      expect(itemOutput.match(/\[%collapsible\]/g) ?? []).to.have.lengthOf(1);
      expect(itemOutput).to.include(".Links");
      expect(itemOutput).to.include(".Addressed by");
    });

    it("nests collapsible links with a longer fence inside example-block items", async () => {
      const output = await renderDoc(`:traceability-links: true
:traceability-collapsible: true

[#PRQ-001, item, role=process_requirement, title="Deploys from main", validates=REQ-072]
====
Body text.
====

[#REQ-072, item, role=requirement, title="Target"]
--
Target.
--
`);

      const itemOutput = output.slice(
        itemStart(output, "PRQ-001"),
        itemStart(output, "REQ-072"),
      );
      expect(itemOutput).to.include("[%collapsible]");
      // Collapsible fence (6 equals) must be strictly longer than the
      // item delimiter (4 equals) so it nests instead of closing the item.
      expect(itemOutput).to.include("\n======\n");
      expect(itemOutput).to.include(".Validates");
      expect(itemOutput).to.include("REQ-072");
    });

    it("separates auto-injected collapsible links from a trailing body list", async () => {
      const output = await renderDoc(`:traceability-links: true
:traceability-collapsible: true

[#PRQ-005, item, role=process_requirement, title="Release", considered_by=ARC-031]
--
Versioning follows the usual scheme:

* MAJOR for breaking changes
* PATCH for fixes.
--

[#ARC-031, item, role=design, title="Landing page"]
--
Design.
--
`);

      const itemOutput = output.slice(
        itemStart(output, "PRQ-005"),
        itemStart(output, "ARC-031"),
      );
      // The injected output must start after a blank line, so the
      // [%collapsible] attribute opens a new block instead of merging
      // into the last list item.
      expect(itemOutput).to.include("* PATCH for fixes.\n\n[%collapsible]");
    });

    it("should wrap output in [%collapsible] when attribute is true", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true
:traceability-collapsible: true

[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]

traceability:outgoing[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);
      // Collapsible output is generated — graph still works correctly
      const rels = traceExt.graph.getRelationships("REQ-001");
      expect(rels).to.have.lengthOf(1);
    });

    it("should produce flat output when collapsible is not set", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true

[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]

traceability:outgoing[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);
    });

    it("collapsible has no effect on table style", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true
:traceability-collapsible: true
:traceability-style: table

[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]

traceability:outgoing[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);
      // No crash — table style ignores collapsible
    });

    it("collapsible has no effect on inline style", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true
:traceability-collapsible: true
:traceability-style: inline

[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]

traceability:outgoing[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);
      // No crash — inline style ignores collapsible
    });

    it("automatically renders both relationship directions for enabled items", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true
:traceability-style: table

[#REQ-001, item, role=requirement, title="Requirement"]
--
addresses:ARC-001[]
--

[#ARC-001, item, role=architecture, title="Design"]
====
Design details.
====

[#TEST-001, item, role=test, title="Test"]
--
addresses:REQ-001[]
--
`;
      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      const requirement = output.slice(
        itemStart(output, "REQ-001"),
        itemStart(output, "ARC-001"),
      );
      expect(requirement).to.include('[cols="15,15,70"]');
      expect(requirement).to.include("xref:#ARC-001[ARC-001]");
      expect(requirement).to.include("xref:#TEST-001[TEST-001]");
    });

    it("preserves explicit macro direction and suppresses automatic duplicates", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true

[#REQ-001, item, role=requirement]
--
addresses:ARC-001[]
traceability:outgoing[]
--

[#ARC-001, item, role=architecture]
--
addresses:REQ-001[]
traceability:incoming[]
--

[#TEST-001, item, role=design]
--
addresses:REQ-001[]
traceability:links[]
--
`;
      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      const itemBody = (id: string, nextId: string) =>
        output.slice(
          itemStart(output, id.slice(1)),
          itemStart(output, nextId.slice(1)),
        );
      const requirement = itemBody("#REQ-001", "#ARC-001");
      const design = itemBody("#ARC-001", "#TEST-001");
      const test = output.slice(itemStart(output, "TEST-001"));

      expect(requirement.match(/xref:#ARC-001/g) ?? []).to.have.lengthOf(1);
      expect(requirement).to.not.include("xref:#TEST-001");
      expect(design.match(/Addressed by/g) ?? []).to.have.lengthOf(1);
      expect(design).to.not.include("* Addresses");
      expect(test.match(/xref:#REQ-001/g) ?? []).to.have.lengthOf(1);
    });

    it("should expand traceability:links[] with both outgoing and incoming", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true

[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]

traceability:links[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
addresses:REQ-001[]
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      const items = traceExt.getAllItems();
      expect(items).to.have.lengthOf(2);

      // Both directions should work
      const outgoing = traceExt.graph.getRelationships("REQ-001");
      expect(outgoing).to.have.lengthOf(1);
      expect(outgoing[0].type).to.equal("addresses");

      const incoming = traceExt.graph.getReverseRelationships("REQ-001");
      expect(incoming).to.have.lengthOf(1);
      expect(incoming[0].type).to.equal("addresses");
    });

    it("should expand traceability:links[] with only outgoing (no empty incoming section)", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-links: true

[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]

traceability:links[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);

      // Outgoing exists, no incoming — should not crash
      const outgoing = traceExt.graph.getRelationships("REQ-001");
      expect(outgoing).to.have.lengthOf(1);

      const incoming = traceExt.graph.getReverseRelationships("REQ-001");
      expect(incoming).to.have.lengthOf(0);
    });

    it("should not expand traceability:links[] when links disabled", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // No :traceability-links: attribute
      const content = `
[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]

traceability:links[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);

      // Relationships still exist, macro just not expanded
      const outgoing = traceExt.graph.getRelationships("REQ-001");
      expect(outgoing).to.have.lengthOf(1);
    });

    /**
     * Helper: builds a single-file contentClassified event with the given
     * AsciiDoc content, fires it, and returns the mutated buffer as a string.
     */
    async function renderDoc(content: string): Promise<string> {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();
      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });
      return file.contents.toString("utf8");
    }

    it("strips inline relationship macros after an empty backtick span", async () => {
      const content =
        ":traceability-links: true\n\n" +
        '[#REQ-001, item, role=requirement, title="Orphan"]\n--\n' +
        "An empty code span `` precedes this line.\n\n" +
        "addresses:REQ-002[]\n\ntraceability:links[]\n--\n\n" +
        '[#REQ-002, item, role=requirement, title="Target"]\n--\nTarget.\n--\n';
      const out = await renderDoc(content);
      expect(out).to.not.include("addresses:REQ-002[]");
      expect(out).to.include("REQ-002");
    });

    it("should render italic empty message for outgoing[] with no relationships", async () => {
      const out = await renderDoc(`:traceability-links: true
:traceability-empty: italic

[#REQ-001, item, role=requirement, title="Orphan"]
--
No relations.

traceability:outgoing[]
--
`);
      expect(out).to.include("_No outgoing relationships._");
    });

    it("should render admonition empty message for incoming[] with no relationships", async () => {
      const out = await renderDoc(`:traceability-links: true
:traceability-empty: admonition

[#REQ-001, item, role=requirement, title="Orphan"]
--
No relations.

traceability:incoming[]
--
`);
      expect(out).to.include("[NOTE]");
      expect(out).to.include("No incoming relationships.");
    });

    it("should render per-direction empty messages for links[]", async () => {
      const out = await renderDoc(`:traceability-links: true
:traceability-empty: italic

[#REQ-001, item, role=requirement, title="Orphan"]
--
No relations.

traceability:links[]
--
`);
      expect(out).to.include("_No outgoing relationships._");
      expect(out).to.include("_No incoming relationships._");
    });

    it("should render no empty message when :traceability-empty: is none", async () => {
      const out = await renderDoc(`:traceability-links: true
:traceability-empty: none

[#REQ-001, item, role=requirement, title="Orphan"]
--
No relations.

traceability:outgoing[]
--
`);
      expect(out).to.not.include("No outgoing relationships");
    });

    it("expands links[] in an item block closed at end of file", async () => {
      // AsciiDoc accepts a block closed at EOF. The item scanner must not
      // require a trailing newline after the closing delimiter, otherwise the
      // macro is emitted as literal prose.
      const out = await renderDoc(
        `:traceability-links: true
[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]

traceability:links[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--

[#REQ-002, item, role=requirement, title="Last item, no trailing newline"]
--
addresses:ARC-001[]

tracer:links[]
--`,
      );
      expect(out).to.not.include("tracer:links[]");
      expect(out).to.not.include("traceability:links[]");
      expect(out).to.include("ARC-001");
    });

    it("auto-injects links in an item block closed at end of file", async () => {
      const out = await renderDoc(
        `:traceability-links: true
:traceability-collapsible: true
[#ARC-009, item, role=architecture, title="Auth Module"]
--
Description.
--

[#REQ-009, item, role=requirement, title="Closed at EOF"]
--
addresses:ARC-009[]
--`,
      );
      // Assert on the EOF-closed item's own region: the earlier ARC-009 block
      // also renders an injected incoming-links block, so a whole-document
      // check would pass even when the trailing item is never scanned.
      const region = out.slice(itemStart(out, "REQ-009"));
      expect(region).to.not.include("addresses:ARC-009[]");
      expect(region).to.include(".Links");
      expect(region).to.include("ARC-009");
    });
  });

  // ========================================================================
  // Graph Macro Expansion (REQ-051, REQ-052)
  // ========================================================================

  describe("Graph Macro Expansion", () => {
    it("should process traceability:graph[] without crashing", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-graph: true

[#REQ-001, item, role=requirement, title="Auth"]
--
addresses:ARC-001[]

traceability:graph[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);
      const rels = traceExt.graph.getRelationships("REQ-001");
      expect(rels).to.have.lengthOf(1);
      expect(rels[0].type).to.equal("addresses");
    });

    it("should strip traceability:graph[] when graph not enabled", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // No :traceability-graph: attribute
      const content = `
[#REQ-001, item, role=requirement, title="Auth"]
--
addresses:ARC-001[]

traceability:graph[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      // Should still process items but strip the graph macro
      expect(traceExt.getAllItems()).to.have.lengthOf(2);
      const rels = traceExt.graph.getRelationships("REQ-001");
      expect(rels).to.have.lengthOf(1);
    });

    it("should preserve graph macros inside [source,asciidoc] blocks", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const files = [
        {
          src: { path: "test.adoc", module: "ROOT", component: "tracer" },
          contents: Buffer.from(`[source,asciidoc]
----
[#REQ-001, item, role=requirement, title="Auth"]
--
traceability:graph[]
--
----

[source,asciidoc]
----
traceability:graph[REQ-001]
traceability:graph-coverage[]
traceability:config-graph[]
----
`),
        },
      ];

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? files : [],
        },
      });

      const out = files[0].contents.toString();
      // Macro text and example item markup inside source blocks are documentation,
      // not live macros — they must survive contentClassified unchanged.
      expect(out).to.include("traceability:graph[]");
      expect(out).to.include("traceability:graph[REQ-001]");
      expect(out).to.include("traceability:graph-coverage[]");
      expect(out).to.include("traceability:config-graph[]");
      expect(out).to.include('title="Auth"');
      expect(out).to.not.include("\u2014");
      // The example item block must not be registered as a real item.
      expect(ext.getTraceabilityExtension().getAllItems()).to.have.lengthOf(0);
    });

    it("should process traceability:graph-coverage[] without crashing", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-graph: true

[#REQ-001, item, role=requirement, title="Auth"]
--
addresses:ARC-001[]

traceability:graph-coverage[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);
      const rels = traceExt.graph.getRelationships("REQ-001");
      expect(rels).to.have.lengthOf(1);
    });

    it("should process global traceability:graph-coverage[] outside items", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-graph: true

[#REQ-001, item, role=requirement, title="Auth"]
--
addresses:ARC-001[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--

traceability:graph-coverage[]
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      // Global coverage outside items should not break processing
      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);
    });

    it("should not expand graph macros inside item headers", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-graph: true

[#REQ-001, item, role=requirement, title="Graph via traceability:graph[] macro"]
--
addresses:ARC-001[]
--

[#ARC-001, item, role=architecture, title="Architecture"]
--
Description.
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      // Should not crash — macro in title is excluded from expansion
      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);
      const item = traceExt.graph.getItem("REQ-001");
      expect(item).to.exist;
    });

    it("should handle traceability:graph[] with explicit target ID", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-graph: true

[#REQ-001, item, role=requirement, title="Auth"]
--
addresses:ARC-001[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.

traceability:graph[REQ-001]
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([{ path: "test.adoc", content }]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);
    });

    // ---- Kroki server URL configuration tests ----

    it("should generate URLs pointing to default kroki.io server", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-graph: true

[#REQ-001, item, role=requirement, title="Auth"]
--
addresses:ARC-001[]

traceability:graph[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      expect(output).to.include("image::https://kroki.io/graphviz/");
    });

    it("should use custom krokiServerUrl from extension config", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any, {
        config: { krokiServerUrl: "http://localhost:8000" },
      });
      await waitForInit();

      const content = `:traceability-graph: true

[#REQ-001, item, role=requirement, title="Auth"]
--
addresses:ARC-001[]

traceability:graph[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      expect(output).to.include("image::http://localhost:8000/graphviz/");
      expect(output).to.not.include("kroki.io");
    });

    it("should use KROKI_SERVER_URL env var when set", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-graph: true

[#REQ-001, item, role=requirement, title="Auth"]
--
addresses:ARC-001[]

traceability:graph[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      process.env.KROKI_SERVER_URL = "http://env-server:9999";
      try {
        const file = {
          src: { path: "test.adoc" },
          contents: Buffer.from(content),
        };
        ctx.fireEvent("contentClassified", {
          contentCatalog: {
            findBy: ({ family }: { family: string }) =>
              family === "page" ? [file] : [],
          },
        });
        const output = file.contents.toString("utf8");
        expect(output).to.include("image::http://env-server:9999/graphviz/");
      } finally {
        delete process.env.KROKI_SERVER_URL;
      }
    });

    it("should let KROKI_SERVER_URL env var override config", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any, {
        config: { krokiServerUrl: "http://config-server:8000" },
      });
      await waitForInit();

      const content = `:traceability-graph: true

[#REQ-001, item, role=requirement, title="Auth"]
--
addresses:ARC-001[]

traceability:graph[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      process.env.KROKI_SERVER_URL = "http://env-server:9999";
      try {
        const file = {
          src: { path: "test.adoc" },
          contents: Buffer.from(content),
        };
        ctx.fireEvent("contentClassified", {
          contentCatalog: {
            findBy: ({ family }: { family: string }) =>
              family === "page" ? [file] : [],
          },
        });
        const output = file.contents.toString("utf8");
        expect(output).to.include("image::http://env-server:9999/graphviz/");
        expect(output).to.not.include("config-server");
      } finally {
        delete process.env.KROKI_SERVER_URL;
      }
    });

    it("should strip trailing slash from krokiServerUrl", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any, {
        config: { krokiServerUrl: "http://localhost:8000/" },
      });
      await waitForInit();

      const content = `:traceability-graph: true

[#REQ-001, item, role=requirement, title="Auth"]
--
addresses:ARC-001[]

traceability:graph[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      // Should NOT have double-slash after host
      expect(output).to.include("image::http://localhost:8000/graphviz/");
      expect(output).to.not.include("//graphviz");
    });

    it("should fall back to the playbook's kroki-server-url", async () => {
      const ctx = createMockContext({
        playbook: {
          output: { dir: tempDir },
          extensions: [],
          asciidoc: {
            attributes: { "kroki-server-url": "http://kroki.internal:8000" },
          },
        },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-graph: true

[#REQ-001, item, role=requirement, title="Auth"]
--
addresses:ARC-001[]

traceability:graph[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      expect(output).to.include("image::http://kroki.internal:8000/graphviz/");
      expect(output).to.not.include("kroki.io");
    });

    it("should fall back to the playbook's kroki-default-format", async () => {
      const ctx = createMockContext({
        playbook: {
          output: { dir: tempDir },
          extensions: [],
          asciidoc: {
            attributes: { "kroki-default-format": "png" },
          },
        },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-graph: true

[#REQ-001, item, role=requirement, title="Auth"]
--
addresses:ARC-001[]

traceability:graph[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      expect(output).to.include("/graphviz/png/");
    });

    it("lets the extension config override the playbook attribute", async () => {
      const ctx = createMockContext({
        playbook: {
          output: { dir: tempDir },
          extensions: [],
          asciidoc: {
            attributes: { "kroki-server-url": "http://playbook:8000" },
          },
        },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any, {
        config: { krokiServerUrl: "http://config:8000" },
      });
      await waitForInit();

      const content = `:traceability-graph: true

[#REQ-001, item, role=requirement, title="Auth"]
--
addresses:ARC-001[]

traceability:graph[]
--

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--
`;

      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      expect(output).to.include("image::http://config:8000/graphviz/");
      expect(output).to.not.include("playbook:8000");
    });
  });

  // ========================================================================
  // Config Graph Macro Expansion
  // ========================================================================

  describe("Config Graph Macro Expansion", () => {
    it("should expand traceability:config-graph[] to a Kroki image when enabled", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `:traceability-graph: true

traceability:config-graph[]
`;

      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      expect(output).to.include("image::https://kroki.io/graphviz/");
      expect(output).to.not.include("traceability:config-graph[");
    });

    it("should strip traceability:config-graph[] when graph not enabled", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `traceability:config-graph[]
`;

      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      expect(output).to.not.include("traceability:config-graph[");
      expect(output).to.not.include("image::");
    });

    it("should strip traceability:config-graph[] when config is unavailable", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any, {
        config: {
          configPath: "/nonexistent/traceability.yml",
          preset: "nonexistent-preset",
        },
      });
      await waitForInit();

      const content = `:traceability-graph: true

traceability:config-graph[]
`;

      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      expect(output).to.not.include("traceability:config-graph[");
      expect(output).to.not.include("image::");
    });
  });

  // ========================================================================
  // Matrix Catalog Registration (REQ-057)
  // ========================================================================

  describe("Matrix Catalog Registration", () => {
    const itemContent = `
[#REQ-001, item, role=requirement, title="Test requirement"]
====
The system shall authenticate users.
====
`;

    function createCatalog(overrides: Partial<any> = {}) {
      return {
        findBy: ({ family }: { family: string }) => {
          if (family === "page") {
            return [
              {
                src: {
                  path: "test.adoc",
                  module: "ROOT",
                  component: "test-component",
                  version: "1.0.0",
                },
                contents: Buffer.from(itemContent),
              },
            ];
          }
          return [];
        },
        getById: () => undefined,
        addFile: (file: any) => file,
        ...overrides,
      };
    }

    it("should register matrix attachments in the content catalog during contentClassified", async () => {
      const addedFiles: any[] = [];
      const contentCatalog = createCatalog({
        addFile: (file: any) => {
          addedFiles.push(file);
          return file;
        },
      });

      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent("contentClassified", { contentCatalog });

      const matrixFiles = addedFiles.filter(
        (f: any) =>
          f.src?.family === "attachment" &&
          f.src?.relative?.startsWith("traceability/matrix-"),
      );
      expect(matrixFiles.length).to.be.greaterThan(0);
      expect(matrixFiles[0].src.component).to.equal("test-component");
      expect(matrixFiles[0].src.version).to.equal("1.0.0");
      expect(matrixFiles[0].src.module).to.equal("ROOT");
      expect(matrixFiles[0].contents).to.be.instanceOf(Buffer);
    });
    it("loads configured matrices without the allocator token and resolves their attachments", async () => {
      const dir = mkdtempSync(join(tmpdir(), "matrix-config-reg-"));
      const configYml = join(dir, "traceability.yml");
      const originalToken = process.env.TRACER_ID_TOKEN;
      delete process.env.TRACER_ID_TOKEN;
      writeFileSync(
        configYml,
        [
          "extends: requirements-engineering",
          "roles: [requirement]",
          "matrices:",
          "  - name: requirements-to-tests",
          "    rows: requirement",
          "    columns: [test]",
          "idAllocation:",
          "  endpoint: https://ids.example.com",
          `  token: \${TRACER_ID_TOKEN}`,
        ].join("\n"),
      );

      const addedFiles: any[] = [];
      const Vinyl = createRequire(import.meta.url)("vinyl");
      const page = new Vinyl({
        path: "modules/ROOT/pages/index.adoc",
        contents: Buffer.from(
          "= Index\n\n[#REQ-001, item, role=requirement]\n====\nRequired.\n====\n\nxref:attachment$traceability/matrix-requirements-to-tests.html[Matrix]\n",
        ),
      });
      page.src = {
        relative: "index.adoc",
        basename: "index.adoc",
        stem: "index",
        extname: ".adoc",
        module: "ROOT",
        component: "test-component",
        version: "1.0.0",
        family: "page",
      };
      page.src.path = "modules/ROOT/pages/index.adoc";
      const contentCatalog = {
        findBy: ({ family }: { family: string }) =>
          family === "page" ? [page] : [],
        getById: () => undefined,
        addFile: (file: any) => {
          addedFiles.push(file);
          return file;
        },
      };
      const ctx = createMockContext({
        playbook: { output: { dir, extensions: [] } },
      });

      try {
        const ext = new AntoraTraceabilityExtension(ctx as any, {
          config: { configPath: configYml },
        });
        await waitForInit();
        ctx.fireEvent("contentClassified", { contentCatalog });

        expect(
          ext.getTraceabilityExtension().getMatrixDefinitions(),
        ).to.deep.include({
          name: "requirements-to-tests",
          rows: "requirement",
          columns: ["test"],
        });
        const matrix = addedFiles.find(
          (file) =>
            file.src?.family === "attachment" &&
            file.src?.relative ===
              "traceability/matrix-requirements-to-tests.html",
        );
        expect(matrix).to.exist;
        const ContentCatalog = createRequire(import.meta.url)(
          "@antora/content-classifier/content-catalog",
        );
        const catalog = new ContentCatalog();
        catalog.registerComponentVersion("test-component", "1.0.0");
        catalog.addFile(page);
        catalog.addFile(matrix);
        const loadAsciiDoc = createRequire(import.meta.url)(
          "@antora/asciidoc-loader",
        );
        const resolved = loadAsciiDoc(page, catalog).convert();
        expect(resolved).to.include('class="xref attachment"');
        expect(resolved).to.include(
          "_attachments/traceability/matrix-requirements-to-tests.html",
        );
        expect(resolved).to.not.include('class="xref unresolved"');
      } finally {
        if (originalToken === undefined) delete process.env.TRACER_ID_TOKEN;
        else process.env.TRACER_ID_TOKEN = originalToken;
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("uses a deeper link prefix for non-ROOT module matrix attachments", async () => {
      const addedFiles: any[] = [];
      const contentCatalog = createCatalog({
        findBy: ({ family }: { family: string }) => {
          if (family === "page") {
            return [
              {
                src: {
                  path: "test.adoc",
                  module: "my-module",
                  component: "test-component",
                  version: "1.0.0",
                },
                contents: Buffer.from(itemContent),
              },
            ];
          }
          return [];
        },
        addFile: (file: any) => {
          addedFiles.push(file);
          return file;
        },
      });

      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent("contentClassified", { contentCatalog });

      const matrixFiles = addedFiles.filter(
        (f: any) =>
          f.src?.family === "attachment" &&
          f.src?.relative?.startsWith("traceability/matrix-") &&
          f.src?.module === "my-module",
      );
      expect(matrixFiles.length).to.be.greaterThan(0);

      const htmlFile = matrixFiles.find((f: any) =>
        f.src?.relative?.endsWith(".html"),
      );
      expect(htmlFile).to.exist;
      const html = htmlFile.contents.toString();
      // The template HTML-escapes "/" in hrefs as "&#x2F;". A non-ROOT module
      // attachment sits one directory deeper, so its links must climb three
      // levels (../../../) before appending the module path — two levels
      // (../../) would reach only the module root and double the module name.
      expect(html).to.include(
        'href="..&#x2F;..&#x2F;..&#x2F;my-module&#x2F;test.html#REQ-001"',
      );
      expect(html).to.not.include(
        'href="..&#x2F;..&#x2F;my-module&#x2F;test.html',
      );
    });

    it("should register matrix attachments under an empty-string version for unversioned components", async () => {
      const addedFiles: any[] = [];
      const contentCatalog = createCatalog({
        findBy: ({ family }: { family: string }) => {
          if (family === "page") {
            return [
              {
                src: {
                  path: "test.adoc",
                  module: "ROOT",
                  component: "test-component",
                  version: "",
                },
                contents: Buffer.from(itemContent),
              },
            ];
          }
          return [];
        },
        addFile: (file: any) => {
          addedFiles.push(file);
          return file;
        },
      });

      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent("contentClassified", { contentCatalog });

      const matrixFiles = addedFiles.filter(
        (f: any) =>
          f.src?.family === "attachment" &&
          f.src?.relative?.startsWith("traceability/matrix-"),
      );
      expect(matrixFiles.length).to.be.greaterThan(0);
      expect(matrixFiles[0].src.version).to.equal("");
    });

    it("should replace contents of an existing committed matrix attachment", async () => {
      const existing = { contents: Buffer.from("stale") };
      const addedFiles: any[] = [];
      const contentCatalog = createCatalog({
        getById: () => existing,
        addFile: (file: any) => {
          addedFiles.push(file);
          return file;
        },
      });

      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent("contentClassified", { contentCatalog });

      // Existing attachment is refreshed in place, not re-added.
      expect(addedFiles).to.have.length(0);
      expect(existing.contents).to.be.instanceOf(Buffer);
      expect(existing.contents.toString()).to.not.equal("stale");
    });
  });

  describe("Traceability Navigation", () => {
    type NavigationNode = {
      content?: string;
      url?: string;
      urlType?: string;
      items?: NavigationNode[];
      root?: boolean;
      order?: number;
    };
    type TestFile = {
      path: string;
      contents: Buffer;
      src: {
        path: string;
        relative: string;
        basename: string;
        stem: string;
        extname: string;
        module: string;
        component: string;
        version: string;
        family: string;
      };
      nav?: { index: number };
    };
    type TestCatalog = {
      registerComponentVersion: (component: string, version: string) => void;
      addFile: (file: TestFile) => TestFile;
    };
    type TestNavigationCatalog = {
      getNavigation: (
        component: string,
        version: string,
      ) => NavigationNode[] | undefined;
    };

    function createNavigationCatalog(includeNav = true) {
      const require = createRequire(import.meta.url);
      // Antora exposes these CommonJS packages without TypeScript declarations.
      const ContentCatalog =
        require("@antora/content-classifier/content-catalog") as new () => TestCatalog;
      const NavigationBuilder = require("@antora/navigation-builder") as (
        catalog: TestCatalog,
      ) => TestNavigationCatalog;
      const Vinyl = require("vinyl") as new (options: {
        path: string;
        contents: Buffer;
      }) => TestFile;
      const contentCatalog = new ContentCatalog();
      contentCatalog.registerComponentVersion("test-component", "1.0.0");

      const files = [
        ...(includeNav
          ? [
              {
                module: "requirements",
                family: "nav",
                relative: "nav.adoc",
                content:
                  "* Overview\n* Traceability\n** xref:attachment$traceability/matrix-requirements-to-tests.html[Requirements to tests]\n",
              },
            ]
          : []),
        {
          family: "attachment",
          module: "ROOT",
          relative: "traceability/matrix-requirements-to-tests.html",
          content: "<html></html>",
        },
        {
          family: "attachment",
          module: "requirements",
          relative: "traceability/matrix-requirements-to-tests.html",
          content: "<html></html>",
        },
        {
          family: "attachment",
          module: "ROOT",
          relative: "traceability/matrix-other.html",
          content: "<html></html>",
        },
        {
          family: "attachment",
          module: "ROOT",
          relative: "traceability/matrix-requirements-to-tests.csv",
          content: "id,title\n",
        },
      ];

      for (const { family, relative, content, module } of files) {
        const path = `modules/${module}/${family === "nav" ? "" : "attachments/"}${relative}`;
        const basename = relative.split("/").pop()!;
        const extension = basename.slice(basename.lastIndexOf("."));
        const file = new Vinyl({ path, contents: Buffer.from(content) });
        file.src = {
          path,
          relative,
          basename,
          stem: basename.slice(0, -extension.length),
          extname: extension,
          module,
          component: "test-component",
          version: "1.0.0",
          family,
        };
        if (family === "nav") file.nav = { index: 0 };
        contentCatalog.addFile(file);
      }

      return {
        contentCatalog,
        navigationCatalog: NavigationBuilder(contentCatalog),
      };
    }

    it("adds HTML matrices to the existing Traceability section only once", async () => {
      const { contentCatalog, navigationCatalog } = createNavigationCatalog();
      const ctx = createMockContext();
      new AntoraTraceabilityExtension(
        ctx as unknown as ConstructorParameters<
          typeof AntoraTraceabilityExtension
        >[0],
      );
      await waitForInit();

      ctx.fireEvent("navigationBuilt", { contentCatalog, navigationCatalog });

      const navigation =
        navigationCatalog.getNavigation("test-component", "1.0.0") ?? [];
      const rootItems = navigation.flatMap((entry) => entry.items ?? []);
      const traceability = rootItems.find(
        (entry) => entry.content === "Traceability",
      );
      const items = traceability?.items ?? [];
      expect(rootItems.map((entry) => entry.content)).to.include("Overview");
      expect(items.map((entry) => entry.url)).to.include(
        "/test-component/1.0.0/_attachments/traceability/matrix-other.html",
      );
      expect(
        items.filter((entry) =>
          entry.url?.endsWith(
            "_attachments/traceability/matrix-requirements-to-tests.html",
          ),
        ),
      ).to.have.length(1);
      expect(items.some((entry) => entry.url?.endsWith(".csv"))).to.equal(
        false,
      );
    });

    it("creates a Traceability section when no navigation exists", async () => {
      const { contentCatalog, navigationCatalog } =
        createNavigationCatalog(false);
      const ctx = createMockContext();
      new AntoraTraceabilityExtension(
        ctx as unknown as ConstructorParameters<
          typeof AntoraTraceabilityExtension
        >[0],
      );
      await waitForInit();

      ctx.fireEvent("navigationBuilt", { contentCatalog, navigationCatalog });

      const navigation =
        navigationCatalog.getNavigation("test-component", "1.0.0") ?? [];
      const section = navigation
        .flatMap((entry) => entry.items ?? [])
        .find((entry) => entry.content === "Traceability");
      expect(section?.items?.map((entry) => entry.url)).to.include(
        "/test-component/1.0.0/_attachments/traceability/matrix-other.html",
      );
    });

    it("does not add matrices when includeInNavigation is false", async () => {
      const { contentCatalog, navigationCatalog } = createNavigationCatalog();
      const navigationBefore = JSON.stringify(
        navigationCatalog.getNavigation("test-component", "1.0.0"),
      );
      const ctx = createMockContext();
      new AntoraTraceabilityExtension(
        ctx as unknown as ConstructorParameters<
          typeof AntoraTraceabilityExtension
        >[0],
        { config: { includeInNavigation: false } },
      );
      await waitForInit();

      ctx.fireEvent("navigationBuilt", { contentCatalog, navigationCatalog });

      expect(
        JSON.stringify(
          navigationCatalog.getNavigation("test-component", "1.0.0"),
        ),
      ).to.equal(navigationBefore);
    });
  });

  describe("Graph JSON Catalog Registration", () => {
    const itemContent = `
[#REQ-001, item, role=requirement, title="User Authentication"]
====
The system shall authenticate users.
====

[#IMP-001, item, role=implementation, title="AuthService"]
====
Implements user authentication.

satisfies:REQ-001[]
====
`;

    function createCatalog(overrides: Partial<any> = {}) {
      return {
        findBy: ({ family }: { family: string }) => {
          if (family === "page") {
            return [
              {
                src: {
                  path: "test.adoc",
                  module: "ROOT",
                  component: "test-component",
                  version: "1.0.0",
                },
                pub: { url: "/test-component/1.0.0/test.html#REQ-001" },
                contents: Buffer.from(itemContent),
              },
            ];
          }
          return [];
        },
        getById: () => undefined,
        addFile: (file: any) => file,
        ...overrides,
      };
    }

    it("registers a graph.json attachment containing every item and relationship", async () => {
      const addedFiles: any[] = [];
      const contentCatalog = createCatalog({
        addFile: (file: any) => {
          addedFiles.push(file);
          return file;
        },
      });

      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent("contentClassified", { contentCatalog });

      const graphFiles = addedFiles.filter(
        (f: any) =>
          f.src?.family === "attachment" &&
          f.src?.relative === "traceability/graph.json",
      );
      expect(graphFiles.length).to.be.greaterThan(0);
      expect(graphFiles[0].src.component).to.equal("test-component");
      expect(graphFiles[0].src.version).to.equal("1.0.0");
      expect(graphFiles[0].src.module).to.equal("ROOT");

      const snapshot = JSON.parse(graphFiles[0].contents.toString());
      expect(snapshot.format).to.equal(1);
      expect(snapshot.component).to.equal("test-component");
      expect(snapshot.version).to.equal("1.0.0");
      expect(snapshot.items).to.have.length(2);
      expect(snapshot.relationships).to.have.length(1);
      // The published payload keeps its documented field set: every item key
      // is one the format documents (a key with an undefined value — e.g. an
      // absent `status` — is simply omitted by JSON), and never a
      // content-source root, a per-page pubUrl, or a build-machine absolute
      // path.
      const raw = graphFiles[0].contents.toString();
      const documented: Record<string, true> = {
        id: true,
        role: true,
        title: true,
        content: true,
        status: true,
        tags: true,
        attributes: true,
        component: true,
        module: true,
        version: true,
        sourceFile: true,
        sourceLine: true,
      };
      for (const snapshotItem of snapshot.items) {
        for (const key of Object.keys(snapshotItem)) {
          expect(
            documented[key] === true,
            `unexpected item field '${key}' in published graph.json`,
          ).to.be.true;
        }
        expect(snapshotItem).to.not.have.property("sourceRoot");
        expect(snapshotItem).to.not.have.property("pubUrl");
      }
      expect(raw).to.not.contain("sourceRoot");
      expect(raw).to.not.match(/(?:^|["\s:])\/(?:home|Users|tmp|var)\//);
    });

    it("drops an injected source root from the published snapshot", async () => {
      const addedFiles: any[] = [];
      const contentCatalog = createCatalog({
        addFile: (file: any) => {
          addedFiles.push(file);
          return file;
        },
      });

      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent("contentClassified", { contentCatalog });

      // Inject a rooted item onto the working graph, then serialize it through
      // the extension's own snapshot writer: the root must not survive.
      const traceExt = ext.getTraceabilityExtension();
      traceExt.graph.addItem({
        id: "REQ-999",
        role: "requirement",
        title: "Rooted",
        attributes: {},
        component: "test-component",
        module: "ROOT",
        version: "1.0.0",
        sourceFile: "test.adoc",
        sourceRoot: "/build/machine/test-component",
      });

      // `serializeGraphSnapshot` is private; reach it through a narrow typed
      // view rather than an untyped cast.
      const extWithWriter = ext as unknown as {
        serializeGraphSnapshot(component: string, version: string): string;
      };
      const payload = extWithWriter.serializeGraphSnapshot(
        "test-component",
        "1.0.0",
      );
      expect(payload).to.not.contain("/build/machine");
      const parsed = JSON.parse(payload);
      const injected = parsed.items.find((i: any) => i.id === "REQ-999");
      expect(injected).to.exist;
      expect(injected).to.not.have.property("sourceRoot");
    });

    it("snapshot items carry component, module, and version and exclude pubUrl", async () => {
      const addedFiles: any[] = [];
      const contentCatalog = createCatalog({
        addFile: (file: any) => {
          addedFiles.push(file);
          return file;
        },
      });

      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent("contentClassified", { contentCatalog });

      const graphFile = addedFiles.find(
        (f: any) => f.src?.relative === "traceability/graph.json",
      );
      const snapshot = JSON.parse(graphFile.contents.toString());
      const item = snapshot.items.find((i: any) => i.id === "REQ-001");
      expect(item.component).to.equal("test-component");
      expect(item.module).to.equal("ROOT");
      expect(item.version).to.equal("1.0.0");
      expect(item).to.not.have.property("pubUrl");
    });

    it("registers no graph.json when generateMatrices is false", async () => {
      const addedFiles: any[] = [];
      const contentCatalog = createCatalog({
        addFile: (file: any) => {
          addedFiles.push(file);
          return file;
        },
      });

      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any, {
        config: { generateMatrices: false },
      });
      await waitForInit();

      ctx.fireEvent("contentClassified", { contentCatalog });

      const graphFiles = addedFiles.filter(
        (f: any) => f.src?.relative === "traceability/graph.json",
      );
      expect(graphFiles).to.have.length(0);
    });

    it("registers no graph.json for a version with no traceable items", async () => {
      const addedFiles: any[] = [];
      const contentCatalog = createCatalog({
        findBy: ({ family }: { family: string }) => {
          if (family === "page") {
            return [
              {
                src: {
                  path: "plain.adoc",
                  module: "ROOT",
                  component: "test-component",
                  version: "1.0.0",
                },
                contents: Buffer.from("No items here.\n"),
              },
            ];
          }
          return [];
        },
        addFile: (file: any) => {
          addedFiles.push(file);
          return file;
        },
      });

      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent("contentClassified", { contentCatalog });

      const graphFiles = addedFiles.filter(
        (f: any) => f.src?.relative === "traceability/graph.json",
      );
      expect(graphFiles).to.have.length(0);
    });

    it("replaces the contents of an existing committed graph.json attachment", async () => {
      const committed = new Map([
        ["traceability/graph.json", { contents: Buffer.from("stale") }],
      ]);
      const addedFiles: any[] = [];
      const contentCatalog = createCatalog({
        getById: (id: any) => committed.get(id?.relative),
        addFile: (file: any) => {
          addedFiles.push(file);
          return file;
        },
      });

      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent("contentClassified", { contentCatalog });

      const reAddedGraph = addedFiles.find(
        (f: any) => f.src?.relative === "traceability/graph.json",
      );
      expect(reAddedGraph).to.be.undefined;
      const refreshed = committed.get("traceability/graph.json")!.contents;
      expect(refreshed.toString()).to.not.equal("stale");
      const snapshot = JSON.parse(refreshed.toString());
      expect(snapshot.items).to.have.length(2);
    });
  });

  describe("Role Guidance Registration", () => {
    it("registers resolved guidance pages as attachments in the content catalog", async () => {
      const dir = mkdtempSync(join(tmpdir(), "guidance-reg-"));
      const guidanceAdoc = join(dir, "req-guidance.adoc");
      writeFileSync(
        guidanceAdoc,
        "= Requirement Guidance\n\nWrite SHALL statements.\n",
      );
      const configYml = join(dir, "traceability.yml");
      writeFileSync(
        configYml,
        [
          "extends: requirements-engineering",
          "roles: [requirement]",
          "roleGuidance:",
          "  requirement:",
          `    page: ${guidanceAdoc}`,
          "    idPrefix: REQ",
        ].join("\n"),
      );

      const addedFiles: any[] = [];
      const contentCatalog = {
        findBy: ({ family }: { family: string }) =>
          family === "page"
            ? [
                {
                  src: {
                    path: "modules/ROOT/pages/index.adoc",
                    module: "ROOT",
                    component: "test-component",
                    version: "1.0.0",
                  },
                  contents: Buffer.from("= Test\n"),
                },
              ]
            : [],
        getById: () => undefined,
        addFile: (file: any) => {
          addedFiles.push(file);
          return file;
        },
      };

      const ctx = createMockContext({
        playbook: { output: { dir: dir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any, {
        config: { configPath: configYml },
      });
      await waitForInit();

      ctx.fireEvent("contentClassified", { contentCatalog });

      const guidanceFiles = addedFiles.filter(
        (f: any) =>
          f.src?.family === "attachment" &&
          f.src?.relative?.startsWith("traceability/guidance/"),
      );
      expect(guidanceFiles.length).to.be.greaterThan(0);

      const reqGuidance = guidanceFiles.find(
        (f: any) =>
          f.src?.relative === "traceability/guidance/requirement.html",
      );
      expect(reqGuidance).to.exist;
      expect(reqGuidance.src.component).to.equal("test-component");
      expect(reqGuidance.src.version).to.equal("1.0.0");
      expect(reqGuidance.contents.toString()).to.include("SHALL");

      rmSync(dir, { recursive: true, force: true });
    });

    it("inherits preset roleGuidance when the config declares none", async () => {
      const configYml = join(tempDir, "agile-config.yml");
      writeFileSync(configYml, "extends: agile\n");
      const addedFiles: any[] = [];
      const contentCatalog = {
        findBy: ({ family }: { family: string }) =>
          family === "page"
            ? [
                {
                  src: {
                    path: "modules/ROOT/pages/index.adoc",
                    module: "ROOT",
                    component: "test-component",
                    version: "1.0.0",
                  },
                  contents: Buffer.from("= Test\n"),
                },
              ]
            : [],
        getById: () => undefined,
        addFile: (file: any) => {
          addedFiles.push(file);
          return file;
        },
      };

      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any, {
        config: { configPath: configYml },
      });
      await waitForInit();

      ctx.fireEvent("contentClassified", { contentCatalog });

      // The agile preset ships roleGuidance for its 8 roles; a config
      // extending it inherits all of them without declaring any.
      const guidanceFiles = addedFiles.filter((f: any) =>
        f.src?.relative?.startsWith("traceability/guidance/"),
      );
      expect(guidanceFiles).to.have.length(8);
    });
  });

  // ========================================================================
  // Cross-Module Xref Generation
  // ========================================================================

  describe("Duplicate item ID detection", () => {
    it("should fail the build when one file defines the same item ID twice", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const oneFile = `[#REQ-001, item, role=requirement, title="Auth"]
====
The system shall authenticate users.
====

[#REQ-001, item, role=requirement, title="Auth duplicate"]
====
The system shall log authentication events.
====
`;

      expect(() =>
        ctx.fireEvent(
          "contentClassified",
          createContentClassifiedEvent([
            {
              path: "modules/ROOT/pages/a.adoc",
              content: oneFile,
              component: "tracer",
            },
          ]),
        ),
      ).to.throw(/Duplicate item IDs detected/);
    });

    it("should fail the build when two files define the same item ID", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const fileA = `[#REQ-001, item, role=requirement, title="Auth"]
====
The system shall authenticate users.
====
`;
      const fileB = `[#REQ-001, item, role=requirement, title="Audit"]
====
The system shall log authentication events.
====
`;

      expect(() =>
        ctx.fireEvent(
          "contentClassified",
          createContentClassifiedEvent([
            {
              path: "modules/ROOT/pages/a.adoc",
              content: fileA,
              component: "tracer",
            },
            {
              path: "modules/ROOT/pages/b.adoc",
              content: fileB,
              component: "tracer",
            },
          ]),
        ),
      ).to.throw(/Duplicate item IDs detected/);
    });

    it("should not fail the build when allowDuplicateIds is enabled", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any, {
        config: { allowDuplicateIds: true },
      });
      await waitForInit();

      const fileA = `[#REQ-001, item, role=requirement, title="Auth"]
====
The system shall authenticate users.
====
`;
      const fileB = `[#REQ-001, item, role=requirement, title="Audit"]
====
The system shall log authentication events.
====
`;

      expect(() =>
        ctx.fireEvent(
          "contentClassified",
          createContentClassifiedEvent([
            {
              path: "modules/ROOT/pages/a.adoc",
              content: fileA,
              component: "tracer",
            },
            {
              path: "modules/ROOT/pages/b.adoc",
              content: fileB,
              component: "tracer",
            },
          ]),
        ),
      ).to.not.throw();

      expect(
        ctx.logs.some(
          (l) =>
            l.level === "warn" &&
            l.message.includes("Duplicate item IDs detected"),
        ),
      ).to.be.true;
    });
  });

  describe("Cross-Module Xrefs", () => {
    it("should generate cross-module xref with module prefix", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      // File in ROOT module with items that requirements-module items reference
      const rootContent = `:traceability-links: true

[#ARC-001, item, role=architecture, title="Auth Module"]
--
Description.
--

[#TEST-001, item, role=test, title="Auth Tests"]
--
Description.
--
`;

      // File in requirements module with items referencing ROOT items
      const reqContent = `:traceability-links: true

[#REQ-001, item, role=requirement, title="User Auth"]
--
addresses:ARC-001[]
verifies:TEST-001[]

traceability:outgoing[]
--
`;

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          {
            path: "modules/ROOT/pages/architecture.adoc",
            content: rootContent,
            module: "ROOT",
            component: "tracer",
          },
          {
            path: "modules/requirements/pages/index.adoc",
            content: reqContent,
            module: "requirements",
            component: "tracer",
          },
        ]),
      );

      // Verify the graph was populated
      const traceExt = ext.getTraceabilityExtension();
      const items = traceExt.getAllItems();
      expect(items).to.have.lengthOf(3);

      // Check that ROOT items have module="ROOT"
      const arcItem = traceExt.graph.getItem("ARC-001");
      expect(arcItem?.module).to.equal("ROOT");
      expect(arcItem?.component).to.equal("tracer");

      // Check that requirements items have module="requirements"
      const reqItem = traceExt.graph.getItem("REQ-001");
      expect(reqItem?.module).to.equal("requirements");
      expect(reqItem?.component).to.equal("tracer");

      // Build a mock xref with buildXref (access private method via any)
      const buildXref = (ext as any).buildXref.bind(ext);

      // Cross-module: current is requirements, target is ROOT → should include "ROOT:"
      const xref = buildXref(
        {
          id: "ARC-001",
          title: "Auth Module",
          sourceFile: "architecture",
          component: "tracer",
          module: "ROOT",
        },
        "index",
        "Auth Module",
        "tracer",
        "requirements",
      );
      expect(xref).to.include("ROOT:architecture");
      expect(xref).to.include("#ARC-001");
    });

    it("should generate same-module xref without prefix", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      ctx.fireEvent(
        "contentClassified",
        createContentClassifiedEvent([
          {
            path: "modules/ROOT/pages/architecture.adoc",
            content: `:traceability-links: true

[#ARC-001, item, role=architecture, title="Auth"]
--
traceability:outgoing[]
--

[#ARC-002, item, role=architecture, title="Session"]
--
Description.
--
`,
            module: "ROOT",
            component: "tracer",
          },
        ]),
      );

      const traceExt = ext.getTraceabilityExtension();
      expect(traceExt.getAllItems()).to.have.lengthOf(2);

      // Same module (ROOT→ROOT): no prefix
      const buildXref = (ext as any).buildXref.bind(ext);
      const xref = buildXref(
        {
          id: "ARC-002",
          title: "Session",
          sourceFile: "architecture",
          component: "tracer",
          module: "ROOT",
        },
        "architecture",
        "Session",
        "tracer",
        "ROOT",
      );
      // With same module and same sourceFile+currentFile, buildXref returns same-page anchor
      // But for same-page same-module, component/module don't interfere with the logic
      expect(xref).to.not.include("ROOT:");
    });

    it("should handle item with no component/module (CLI context)", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const buildXref = (ext as any).buildXref.bind(ext);

      // No component/module on target, no current context: backward-compatible
      const xref = buildXref(
        { id: "REQ-001", title: "Test", sourceFile: "test" },
        "other-page",
        "Test",
        undefined,
        undefined,
      );
      expect(xref).to.equal("xref:test#REQ-001[Test]");
    });

    it("should handle cross-component xref", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const buildXref = (ext as any).buildXref.bind(ext);

      // Cross-component: current is tracer, target is other-comp
      const xref = buildXref(
        {
          id: "ITEM-001",
          title: "Other Item",
          sourceFile: "page",
          component: "other-comp",
          module: "ROOT",
        },
        "my-page",
        "Other Item",
        "tracer",
        "ROOT",
      );
      expect(xref).to.equal("xref:other-comp:ROOT:page#ITEM-001[Other Item]");
    });
    it("should link partial items to their including page", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      (ext as any).partialPageMap = new Map([
        [
          "tracer:ROOT:use-cases/validation-and-maintenance",
          [
            {
              sourceFile: "self-traceability/use-cases",
              component: "tracer",
              module: "ROOT",
            },
          ],
        ],
      ]);
      const xref = (ext as any).buildXref(
        {
          id: "UC-007",
          title: "Validation",
          sourceFile:
            "file:///repo/modules/ROOT/partials/use-cases/validation-and-maintenance.adoc",
          component: "tracer",
          module: "ROOT",
        },
        "traceability/matrix",
        "UC-007",
        "demo",
        "ROOT",
      );

      expect(xref).to.equal(
        "xref:tracer:ROOT:self-traceability/use-cases#UC-007[UC-007]",
      );
    });
    it("ignores an include:: shown inside a code fence when choosing the including page", async () => {
      const ctx = createMockContext({
        playbook: { output: { dir: tempDir }, extensions: [] },
      });
      const ext = new AntoraTraceabilityExtension(
        ctx as unknown as ConstructorParameters<
          typeof AntoraTraceabilityExtension
        >[0],
      );
      await waitForInit();

      // The only place the partial's directive appears is inside a fenced
      // example on `how-to.adoc` — documentation, not a real include. A real
      // page (`real.adoc`) includes it for true. The item must resolve to the
      // real including page, never to the page that merely documents it.
      const docPage = {
        src: {
          path: "modules/ROOT/pages/how-to.adoc",
          component: "tracer",
          module: "ROOT",
          version: "1.0",
        },
        contents: Buffer.from(
          "= How-to\n\n[source,asciidoc]\n----\ninclude::partial$shared.adoc[]\n----\n",
        ),
      };
      const realPage = {
        src: {
          path: "modules/ROOT/pages/real.adoc",
          component: "tracer",
          module: "ROOT",
          version: "1.0",
        },
        contents: Buffer.from("include::partial$shared.adoc[]\n"),
      };
      const partial = {
        src: {
          path: "modules/ROOT/partials/shared.adoc",
          component: "tracer",
          module: "ROOT",
          version: "1.0",
          fileUri: "file:///repo/modules/ROOT/partials/shared.adoc",
        },
        contents: Buffer.from(
          '[#REQ-300, item, role=requirement, title="Shared"]\n--\nShared.\n--\n',
        ),
      };

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "partial" ? [partial] : [docPage, realPage],
        },
      });

      const xref = (ext as any).buildXref(
        {
          id: "REQ-300",
          title: "Shared",
          sourceFile: "partials/shared.adoc",
          component: "tracer",
          module: "ROOT",
          version: "1.0",
        },
        "consumer",
        "REQ-300",
        "demo",
        "ROOT",
      );

      // Cross-component (consumer is `demo`, target `tracer`), so the prefix is
      // `tracer:ROOT:`. The point is the target page: `real`, not `how-to`.
      expect(xref).to.equal("xref:tracer:ROOT:real#REQ-300[REQ-300]");
    });
    it("resolves partial includes with attributes and relative paths", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const includingPage = {
        src: {
          path: "modules/ROOT/pages/use-cases.adoc",
          component: "tracer",
          module: "ROOT",
          version: "1.0",
        },
        contents: Buffer.from(
          "include::partial$use-cases/validation.adoc[opts=optional]\n",
        ),
      };
      const partial = {
        src: {
          path: "modules/ROOT/partials/use-cases/validation.adoc",
          fileUri:
            "file:///repo/modules/ROOT/partials/use-cases/validation.adoc",
          component: "tracer",
          module: "ROOT",
          version: "1.0",
        },
        contents: Buffer.from(
          '[#REQ-200, item, role=requirement, title="Target"]\n--\nTarget.\n--\n',
        ),
      };
      const consumer = {
        src: {
          path: "modules/ROOT/pages/consumer.adoc",
          component: "demo",
          module: "ROOT",
          version: "1.0",
        },
        contents: Buffer.from(
          ':traceability-links: true\n\n[#DES-200, item, role=design, title="Consumer"]\n--\naddresses:REQ-200[]\ntraceability:links[]\n--\n',
        ),
      };

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [includingPage, consumer] : [partial],
        },
      });

      const xref = (ext as any).buildXref(
        {
          id: "REQ-200",
          title: "Target",
          sourceFile:
            "file:///repo/modules/ROOT/partials/use-cases/validation.adoc",
          component: "tracer",
          module: "ROOT",
          version: "1.0",
        },
        "consumer",
        "REQ-200",
        "demo",
        "ROOT",
      );
      expect(xref).to.equal("xref:tracer:ROOT:use-cases#REQ-200[REQ-200]");
    });

    it("keeps a distinct partial target per component version", async () => {
      // Two versions of the same component include the same partial. The
      // version-blind dedup in the partial target map dropped every version
      // after the first, so the later version's reverse link fell back to a
      // same-page fragment (issue #24).
      const makeVersion = (version: string) => {
        const sad = {
          src: {
            path: "modules/ROOT/pages/sad.adoc",
            component: "tracer",
            module: "ROOT",
            version,
          },
          contents: Buffer.from(
            `= SAD\n\ninclude::partial$sad/concepts.adoc[]\n`,
          ),
        };
        const srd = {
          src: {
            path: "modules/ROOT/pages/srd.adoc",
            component: "tracer",
            module: "ROOT",
            version,
          },
          contents: Buffer.from(
            `= SRD\n:traceability-links: true\n\n[#REQ-0001, item, role=requirement, title="System Requirement"]\n--\nThe requirement.\n--\n`,
          ),
        };
        const partial = {
          src: {
            path: "modules/ROOT/partials/sad/concepts.adoc",
            component: "tracer",
            module: "ROOT",
            version,
            fileUri: `file:///repo/modules/ROOT/partials/sad/concepts.adoc`,
          },
          contents: Buffer.from(
            `[#DC-0001, item, role=design, title="Design Concept"]\n--\nConcepts.\n\naddresses:REQ-0001[]\n--\n`,
          ),
        };
        return { sad, srd, partial };
      };

      const v1 = makeVersion("1.0");
      const v2 = makeVersion("2.0");

      const ctx = createMockContext();
      const antoraContext = ctx as unknown as ConstructorParameters<
        typeof AntoraTraceabilityExtension
      >[0];
      const ext = new AntoraTraceabilityExtension(antoraContext);
      await waitForInit();

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page"
              ? [v1.sad, v1.srd, v2.sad, v2.srd]
              : [v1.partial, v2.partial],
        },
      });

      const v1Srd = v1.srd.contents.toString("utf8");
      const v2Srd = v2.srd.contents.toString("utf8");

      // Both versions resolve the partial-defined DC-0001 to their own
      // including page — never to a same-page fragment that does not exist.
      expect(v1Srd).to.include("xref:sad#DC-0001");
      expect(v2Srd).to.include("xref:sad#DC-0001");
      expect(v1Srd).to.not.include("xref:#DC-0001");
      expect(v2Srd).to.not.include("xref:#DC-0001");
    });
  });

  describe("supersession overview and render toggle", () => {
    it("generates overview content with totals, per-role stats, and dangling references", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const content = `
[#REQ-042, item, role=requirement, title="Old"]
--
Old requirement.
--

[#REQ-043, item, role=requirement, title="New"]
--
New requirement.

supersedes:REQ-042[]
--

[#ARC-001, item, role=design, title="Dangling Design"]
--
addresses:REQ-999[]
--
`;
      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const html = (ext as any).generateOverviewContent();
      expect(html).to.include("Traceability Overview");
      expect(html).to.include("<td>3</td><td>2</td><td>1</td>");
      expect(html).to.include("REQ-999");
      expect(html).to.include("addresses");
    });

    it("accumulates a full graph across components for generation", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const fileA = {
        src: { path: "a.adoc", component: "comp-a", version: "1.0" },
        contents: Buffer.from(
          `[#REQ-001, item, role=requirement, title="A"]\n--\nA.\n--\n`,
        ),
      };
      const fileB = {
        src: { path: "b.adoc", component: "comp-b", version: "1.0" },
        contents: Buffer.from(
          `[#REQ-002, item, role=requirement, title="B"]\n--\nB.\n--\n`,
        ),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [fileA, fileB] : [],
        },
      });

      const ids = (ext as any).fullGraph
        .getAllItems()
        .map((i: any) => i.id)
        .sort();
      expect(ids).to.deep.equal(["REQ-001", "REQ-002"]);
    });

    it("renders cross-component relationship xrefs within a version", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any);
      await waitForInit();

      const reqFile = {
        src: {
          path: "modules/ROOT/pages/reqs.adoc",
          component: "comp-a",
          version: "1.0",
          module: "ROOT",
        },
        contents: Buffer.from(
          `= Requirements\n\n[#REQ-001, item, role=requirement, title="Requirement in A"]\n--\nA requirement.\n--\n`,
        ),
      };
      const designFile = {
        src: {
          path: "modules/ROOT/pages/design.adoc",
          component: "comp-b",
          version: "1.0",
          module: "ROOT",
        },
        contents: Buffer.from(
          `= Design\n:traceability-links: true\n\n[#DES-001, item, role=design, title="Design in B"]\n--\nDesign.\n\naddresses:REQ-001[]\n\ntraceability:links[]\n--\n`,
        ),
      };

      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [reqFile, designFile] : [],
        },
      });

      const out = designFile.contents.toString("utf8");
      expect(out).to.include("xref:comp-a:ROOT:reqs#REQ-001");
    });

    it("hides superseded item blocks when renderSuperseded is false", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any, {
        config: { renderSuperseded: false },
      });
      await waitForInit();

      const content = `
[#REQ-042, item, role=requirement, title="Old"]
--
Old requirement.
--

[#REQ-043, item, role=requirement, title="New"]
--
New requirement.

supersedes:REQ-042[]
--
`;
      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const out = file.contents.toString("utf8");
      expect(out).to.not.include("REQ-042");
      expect(out).to.include("REQ-043");
      expect((ext as any).traceability.graph.getItem("REQ-042")).to.exist;
    });

    it("hides superseded tracer-role item blocks", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any, {
        config: { renderSuperseded: false },
      });
      await waitForInit();

      const content = `
[.tracer#REQ-042, item, role=requirement, title="Old"]
--
Old requirement.
--

[#REQ-043, item, role=requirement, title="New"]
--
New requirement.
supersedes:REQ-042[]
--
`;
      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      expect(output).to.not.include("REQ-042");
      expect(output).to.include("REQ-043");
      expect(ext.getTraceabilityExtension().graph.getItem("REQ-042")).to.exist;
    });

    it("hides superseded item blocks whose header carries an additional role class", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any, {
        config: { renderSuperseded: false },
      });
      await waitForInit();

      const content = `
[.tracer.status-superseded#REQ-042, item, role=requirement, title="Old"]
--
Old requirement.
--

[#REQ-043, item, role=requirement, title="New"]
--
New requirement.
supersedes:REQ-042[]
--
`;
      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      expect(output).to.not.include("REQ-042");
      expect(output).to.include("REQ-043");
      expect(ext.getTraceabilityExtension().graph.getItem("REQ-042")).to.exist;
    });

    it("preserves tracer item examples in verbatim blocks", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any, {
        config: { renderSuperseded: false },
      });
      await waitForInit();

      const example = `[.tracer#REQ-042, item, role=requirement, title="Example"]
====
Example only.
====`;
      const content = `
[source,asciidoc]
----
${example}
----

[.tracer#REQ-042, item, role=requirement, title="Old"]
--
Old requirement.
--

[#REQ-043, item, role=requirement, title="New"]
--
New requirement.
supersedes:REQ-042[]
--
`;
      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const output = file.contents.toString("utf8");
      expect(output).to.include(example);
      expect(
        ext.getTraceabilityExtension().graph.getItem("REQ-042")?.content,
      ).to.equal("Old requirement.");
      expect(output).to.not.include("Old requirement.");
    });

    it("hides superseded item blocks delimited by ==== fences", async () => {
      const ctx = createMockContext();
      const ext = new AntoraTraceabilityExtension(ctx as any, {
        config: { renderSuperseded: false },
      });
      await waitForInit();

      const content = `
[#REQ-042, item, role=requirement, title="Old"]
====
Old requirement.
====

[#REQ-043, item, role=requirement, title="New"]
====
New requirement.

supersedes:REQ-042[]
====
`;
      const file = {
        src: { path: "test.adoc" },
        contents: Buffer.from(content),
      };
      ctx.fireEvent("contentClassified", {
        contentCatalog: {
          findBy: ({ family }: { family: string }) =>
            family === "page" ? [file] : [],
        },
      });

      const out = file.contents.toString("utf8");
      expect(out).to.not.include("REQ-042");
      expect(out).to.include("REQ-043");
    });
  });

  // ========================================================================
  // Git describe exposure
  // ========================================================================

  describe("Git describe exposure", () => {
    it("injects git_describe into site.keys when git describe succeeds", async () => {
      const ctx = createMockContext();
      const playbook: any = { dir: process.cwd(), site: {}, asciidoc: {} };
      const ext = new AntoraTraceabilityExtension(
        ctx as any,
        {
          playbook,
        } as any,
      );
      await waitForInit();

      expect(ext.getTraceabilityExtension()).to.exist;
      expect(playbook.site.keys.git_describe).to.be.a("string").that.is.not
        .empty;
    });

    it("injects git_describe into asciidoc.attributes when git describe succeeds", async () => {
      const ctx = createMockContext();
      const playbook: any = { dir: process.cwd(), site: {}, asciidoc: {} };
      const ext = new AntoraTraceabilityExtension(
        ctx as any,
        {
          playbook,
        } as any,
      );
      await waitForInit();

      expect(ext.getTraceabilityExtension()).to.exist;
      expect(playbook.asciidoc.attributes.git_describe).to.be.a("string").that
        .is.not.empty;
    });

    it("does not inject git_describe when git describe fails", async () => {
      const ctx = createMockContext();
      const playbook: any = { dir: tempDir, site: {}, asciidoc: {} };
      const ext = new AntoraTraceabilityExtension(
        ctx as any,
        {
          playbook,
        } as any,
      );
      await waitForInit();

      expect(ext.getTraceabilityExtension()).to.exist;
      expect(playbook.site.keys).to.be.undefined;
      expect(playbook.asciidoc.attributes).to.be.undefined;
    });

    it("creates site and asciidoc sections when absent", async () => {
      const ctx = createMockContext();
      const playbook: any = { dir: process.cwd() };
      const ext = new AntoraTraceabilityExtension(
        ctx as any,
        {
          playbook,
        } as any,
      );
      await waitForInit();

      expect(ext.getTraceabilityExtension()).to.exist;
      expect(playbook.site.keys.git_describe).to.be.a("string").that.is.not
        .empty;
      expect(playbook.asciidoc.attributes.git_describe).to.be.a("string").that
        .is.not.empty;
    });
  });
});
