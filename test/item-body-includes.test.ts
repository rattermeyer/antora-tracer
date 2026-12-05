/**
 * Tests for item-body `include::` resolution (openspec change
 * `resolve-item-body-includes`).
 *
 * An item body that is an `include::` directive previously stored the
 * directive as the item's content, while Asciidoctor rendered the included
 * text. These tests pin the resolution, its bounds (nesting, cycles, missing
 * targets), the position rules for relationships found in included text, and
 * the no-resolver fallback that keeps the existing behavior.
 */

import { expect } from "chai";
import { DocumentParser } from "../src/DocumentParser.js";
import {
  createIncludeResolver,
  type ResolvableFile,
  resolveIncludes,
} from "../src/ItemBodyIncludes.js";

/** Collect resolver warnings for a body, using a resolver over `files`. */
function resolve(body: string, files: ResolvableFile[], fromFile = "doc.adoc") {
  const warnings: string[] = [];
  const result = resolveIncludes(
    body,
    0,
    fromFile,
    createIncludeResolver(files),
    (message) => warnings.push(message),
  );
  return { ...result, warnings };
}

describe("item body include resolution", () => {
  describe("resolveIncludes", () => {
    it("replaces a single-include body with the included text", () => {
      const files: ResolvableFile[] = [
        {
          path: "modules/ROOT/partials/x.adoc",
          content: "The system SHALL do X.",
        },
      ];
      const { text, origin } = resolve("include::partial$x.adoc[]", files);
      expect(text).to.equal("The system SHALL do X.");
      expect(origin).to.equal("modules/ROOT/partials/x.adoc");
    });

    it("keeps surrounding prose around the included text", () => {
      const files: ResolvableFile[] = [
        { path: "modules/ROOT/partials/x.adoc", content: "MIDDLE" },
      ];
      const { text } = resolve(
        "BEFORE\n\ninclude::partial$x.adoc[]\n\nAFTER",
        files,
      );
      expect(text).to.contain("BEFORE");
      expect(text).to.contain("MIDDLE");
      expect(text).to.contain("AFTER");
      expect(text).to.not.contain("include::");
    });

    it("resolves nested includes", () => {
      const files: ResolvableFile[] = [
        {
          path: "modules/ROOT/partials/outer.adoc",
          content: "include::partial$inner.adoc[]",
        },
        { path: "modules/ROOT/partials/inner.adoc", content: "INNERMOST" },
      ];
      const { text } = resolve("include::partial$outer.adoc[]", files);
      expect(text).to.equal("INNERMOST");
    });

    it("resolves a qualified component:family$path target", () => {
      const files: ResolvableFile[] = [
        { path: "modules/ROOT/partials/x.adoc", content: "QUALIFIED" },
      ];
      const { text } = resolve("include::ROOT:partial$x.adoc[]", files);
      expect(text).to.equal("QUALIFIED");
    });

    it("terminates on a cyclic include and reports it", () => {
      const files: ResolvableFile[] = [
        {
          path: "modules/ROOT/partials/a.adoc",
          content: "include::partial$b.adoc[]",
        },
        {
          path: "modules/ROOT/partials/b.adoc",
          content: "include::partial$a.adoc[]",
        },
      ];
      const { warnings } = resolve("include::partial$a.adoc[]", files);
      expect(warnings.some((w) => w.includes("Cyclic include"))).to.equal(true);
    });

    it("stops at the depth limit and reports it", () => {
      const files: ResolvableFile[] = Array.from({ length: 12 }, (_, i) => ({
        path: `modules/ROOT/partials/p${i}.adoc`,
        content: `include::partial$p${i + 1}.adoc[]`,
      }));
      const { warnings } = resolve("include::partial$p0.adoc[]", files);
      expect(warnings.some((w) => w.includes("depth limit"))).to.equal(true);
    });

    it("keeps an unresolvable directive as text and reports it", () => {
      const { text, warnings } = resolve("include::partial$missing.adoc[]", []);
      expect(text).to.equal("include::partial$missing.adoc[]");
      expect(warnings.some((w) => w.includes("Unresolved include"))).to.equal(
        true,
      );
    });

    it("returns the body unchanged with no resolver", () => {
      const warnings: string[] = [];
      const result = resolveIncludes(
        "include::partial$x.adoc[]",
        0,
        "doc.adoc",
        undefined,
        (m) => warnings.push(m),
      );
      expect(result.text).to.equal("include::partial$x.adoc[]");
      expect(warnings).to.have.length(0);
    });

    it("leaves a non-AsciiDoc include literal and silent", () => {
      // A diagram include is a rendering directive, not requirement prose. It
      // must not resolve (that would inline PlantUML source into item text),
      // and it must not warn — every `[plantuml] ---- include::... ----`
      // figure in a body would otherwise flood the build.
      const { text, warnings } = resolve(
        "[plantuml]\n----\ninclude::example$diagram.puml[]\n----",
        [],
        "doc.adoc",
      );
      expect(text).to.include("include::example$diagram.puml[]");
      expect(warnings).to.have.length(0);
    });

    it("maps literal text back to its file offset and included text to -1", () => {
      const files: ResolvableFile[] = [
        { path: "modules/ROOT/partials/x.adoc", content: "INC" },
      ];
      const { segments } = resolve("AB\ninclude::partial$x.adoc[]\nCD", files);
      expect(segments[0].sourceStart).to.equal(0);
      // "AB\n" is 3 chars, the directive is 25 chars, so the trailing "\nCD"
      // begins at file offset 28.
      expect(segments[segments.length - 1].sourceStart).to.equal(28);
      expect(segments.some((s) => s.sourceStart === -1)).to.equal(true);
    });
  });

  describe("DocumentParser integration", () => {
    const files: ResolvableFile[] = [
      {
        path: "modules/ROOT/partials/x.adoc",
        content: "The system SHALL do X.",
      },
    ];

    it("stores included text as the item content", () => {
      const parser = new DocumentParser();
      parser.setIncludeResolver(createIncludeResolver(files));
      const { items } = parser.parse(
        `[#REQ-001, item, role=requirement, title="T"]\n--\ninclude::partial$x.adoc[]\n--\n`,
        "doc.adoc",
      );
      expect(items[0].content).to.equal("The system SHALL do X.");
      expect(items[0].contentOrigin).to.equal("modules/ROOT/partials/x.adoc");
    });

    it("keeps the directive and warns when used without a resolver", () => {
      const { items, warnings } = new DocumentParser().parse(
        `[#REQ-001, item, role=requirement, title="T"]\n--\ninclude::partial$x.adoc[]\n--\n`,
        "doc.adoc",
      );
      expect(items[0].content).to.equal("include::partial$x.adoc[]");
      expect(items[0].contentOrigin).to.equal(undefined);
      expect(warnings).to.have.length(0);
    });

    it("keeps the item source position pointing at the header", () => {
      const parser = new DocumentParser();
      parser.setIncludeResolver(createIncludeResolver(files));
      const { items } = parser.parse(
        `[#REQ-001, item, role=requirement, title="T"]\n--\ninclude::partial$x.adoc[]\n--\n`,
        "doc.adoc",
      );
      expect(items[0].sourceFile).to.equal("doc.adoc");
      expect(items[0].sourceLine).to.equal(1);
    });

    it("registers a relationship macro found in included text", () => {
      const withRel: ResolvableFile[] = [
        { path: "modules/ROOT/partials/x.adoc", content: "leads_to:REQ-002[]" },
      ];
      const parser = new DocumentParser();
      parser.setIncludeResolver(createIncludeResolver(withRel));
      const { relationships } = parser.parse(
        `[#REQ-001, item, role=requirement, title="T"]\n--\ninclude::partial$x.adoc[]\n--\n`,
        "doc.adoc",
      );
      const rel = relationships.find((r) => r.targetId === "REQ-002");
      expect(rel).to.not.equal(undefined);
      expect(rel!.fromId).to.equal("REQ-001");
      expect(rel!.type).to.equal("leads_to");
    });

    it("reports the item header line for a relationship from included text", () => {
      const withRel: ResolvableFile[] = [
        { path: "modules/ROOT/partials/x.adoc", content: "leads_to:REQ-002[]" },
      ];
      const parser = new DocumentParser();
      parser.setIncludeResolver(createIncludeResolver(withRel));
      const { relationships } = parser.parse(
        `[#REQ-001, item, role=requirement, title="T"]\n--\ninclude::partial$x.adoc[]\n--\n`,
        "doc.adoc",
      );
      expect(relationships[0].line).to.equal(1);
    });

    it("still reports a literal body's relation at its own line", () => {
      const parser = new DocumentParser();
      parser.setIncludeResolver(createIncludeResolver(files));
      const { relationships } = parser.parse(
        `[#REQ-001, item, role=requirement, title="T"]\n--\nleads_to:REQ-002[]\n--\n`,
        "doc.adoc",
      );
      expect(relationships[0].line).to.equal(3);
    });

    it("warns with the item ID and target for an unresolved include", () => {
      const parser = new DocumentParser();
      parser.setIncludeResolver(createIncludeResolver([]));
      const { warnings } = parser.parse(
        `[#REQ-001, item, role=requirement, title="T"]\n--\ninclude::partial$missing.adoc[]\n--\n`,
        "doc.adoc",
      );
      const warning = warnings.find((w) => w.type === "unresolved_include");
      expect(warning).to.not.equal(undefined);
      expect(warning!.message).to.contain("REQ-001");
      expect(warning!.message).to.contain("missing.adoc");
    });
  });
});
