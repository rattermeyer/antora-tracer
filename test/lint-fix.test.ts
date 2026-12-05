/**
 * Tests for the mechanical lint fixes (`--fix`).
 *
 * Only two classes are rewritten: ID zero-padding and relation-type casing.
 * Each test pins that the rewrite lands on the authored form and that example
 * text — a listing block, a backtick span — is left exactly as written.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { ConfigLoader } from "../src/config/TraceabilityConfig.js";
import { applyLintFixes, type FixableFile } from "../src/LintFix.js";
import type { Finding } from "../src/LintRules.js";

function paddingFinding(prefix: string, groups: string): Finding {
  return {
    rule: "id-padding-drift",
    severity: "warning",
    message: `ID prefix '${prefix}' is written with inconsistent zero-padding: ${groups}.`,
  };
}

function casingFinding(variants: string[]): Finding {
  return {
    rule: "relation-type-casing",
    severity: "warning",
    message: `Relation type is authored with different casing: ${variants
      .map((v) => `'${v}'`)
      .join(", ")}. Each spelling is a distinct edge.`,
  };
}

function files(content: string): FixableFile[] {
  return [{ path: "doc.adoc", content }];
}

describe("lint fixes", () => {
  describe("ID padding", () => {
    it("rewrites an off-width ID and every reference to it", () => {
      const content = [
        '[#REQ-7, item, role=requirement, title="A"]',
        "--",
        "addresses:REQ-7[]",
        "--",
        "",
        '[#REQ-007, item, role=requirement, title="B"]',
        "--",
        "B.",
        "--",
        "",
      ].join("\n");

      const result = applyLintFixes(
        files(content),
        [paddingFinding("REQ", "1-digit (REQ-7); 3-digit (REQ-007)")],
      );

      expect(result.edits).to.equal(1);
      const out = result.files[0].content;
      expect(out).to.include("[#REQ-007, item");
      expect(out).to.include("addresses:REQ-007[]");
      // The surviving ID is untouched.
      expect(out).to.not.include("REQ-07, item");
    });

    it("refuses to rewrite an ID-like substring inside a longer token", () => {
      // `REQ-7` must not touch `XREQ-7` or `REQ-77`.
      const content = '[#REQ-7, item]\n--\naddresses:XREQ-7[]\nsatisfies:REQ-77[]\n--\n';
      const result = applyLintFixes(
        files(content),
        [paddingFinding("REQ", "1-digit (REQ-7); 3-digit (REQ-007)")],
      );

      expect(result.files[0].content).to.include("addresses:XREQ-7[]");
      expect(result.files[0].content).to.include("satisfies:REQ-77[]");
    });

    it("leaves a listing block's example untouched", () => {
      const content = [
        '[#REQ-7, item, role=requirement, title="A"]',
        "--",
        "Example:",
        "",
        "----",
        "[#REQ-7, item, role=requirement]",
        "----",
        "--",
        "",
      ].join("\n");

      const result = applyLintFixes(
        files(content),
        [paddingFinding("REQ", "1-digit (REQ-7); 3-digit (REQ-007)")],
      );

      const out = result.files[0].content;
      // Header rewritten, example preserved.
      expect(out).to.match(/^\[#REQ-007,/m);
      expect(out).to.include("----\n[#REQ-7, item, role=requirement]\n----");
    });

    it("leaves a backtick span untouched", () => {
      const content = [
        '[#REQ-7, item, role=requirement, title="A"]',
        "--",
        "Use `REQ-7` in prose: REQ-7",
        "--",
        "",
      ].join("\n");

      const result = applyLintFixes(
        files(content),
        [paddingFinding("REQ", "1-digit (REQ-7); 3-digit (REQ-007)")],
      );

      const out = result.files[0].content;
      expect(out).to.include("`REQ-7`");
      expect(out).to.include("prose: REQ-007");
    });
  });

  describe("relation-type casing", () => {
    it("normalizes to the exact-case spelling the configuration declares", () => {
      const directory = mkdtempSync(join(tmpdir(), "fix-"));
      const path = join(directory, "traceability.yml");
      writeFileSync(
        path,
        [
          "roles: [requirement, design]",
          "relations:",
          "  design:",
          "    requirement:",
          "      addresses:",
          "        reverse: addressed_by",
        ].join("\n"),
      );
      const loader = new ConfigLoader();
      loader.load(path);

      try {
        const content = [
          '[#ARC-1, item, role=design, title="D"]',
          "--",
          "Addresses:REQ-1[]",
          "--",
          "",
        ].join("\n");

        const result = applyLintFixes(
          files(content),
          [casingFinding(["Addresses", "addresses"])],
          loader,
        );

        expect(result.files[0].content).to.include("addresses:REQ-1[]");
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    });
  });

  describe("reverse-authored relations", () => {
    it("are left exactly as written", () => {
      // Both a primary and its declared `reverse` are authorable; either stores
      // the same canonical edge (reference/configuration.adoc). A fix that
      // rewrote one to the other would overrule a legal authoring choice.
      const content = [
        '[#REQ-1, item, role=requirement, title="A"]',
        "--",
        "is_derived_from:UC-1[]",
        "--",
        "",
      ].join("\n");

      const result = applyLintFixes(files(content), [
        {
          rule: "relation-type-casing",
          severity: "warning",
          message:
            "Relation type is authored with different casing: 'is_derived_from'.",
        },
      ]);

      expect(result.files[0].content).to.equal(content);
    });
  });

  describe("unfixable findings", () => {
    it("reports findings it cannot act on and writes nothing", () => {
      const finding: Finding = {
        rule: "role-guidance-page-missing",
        severity: "error",
        message: "Role 'requirement' declares guidance page 'x.adoc'.",
      };
      const content = "unchanged\n";

      const result = applyLintFixes(files(content), [finding]);

      expect(result.edits).to.equal(0);
      expect(result.files[0].content).to.equal(content);
      expect(result.unapplied).to.deep.equal([finding]);
    });

    it("claims no edit when the target text never appears", () => {
      const content = '[#REQ-007, item, role=requirement, title="A"]\n--\n--\n';
      const result = applyLintFixes(
        files(content),
        [paddingFinding("REQ", "1-digit (REQ-7); 3-digit (REQ-007)")],
      );

      expect(result.edits).to.equal(0);
      expect(result.unapplied).to.have.lengthOf(1);
    });
  });
});