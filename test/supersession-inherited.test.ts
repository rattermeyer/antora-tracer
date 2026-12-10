/**
 * Tests for `supersession check --inherited`: classifying a superseded item's
 * functional links as inherited by a successor or requiring a decision.
 */

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "chai";

const __dirname = join(fileURLToPath(import.meta.url), "..");
const CLI = join(__dirname, "..", "src", "cli.js");

const CONFIG = [
  "roles: [requirement, design, test]",
  "relations:",
  "  requirement:",
  "    requirement:",
  "      refines:",
  "        reverse: refined_by",
  "      supersedes:",
  "        reverse: superseded_by",
  "    test:",
  "      verified_by:",
  "        reverse: verifies",
].join("\n");

/**
 * Build a temp docs dir. REQ-001 is superseded by REQ-002; REQ-002 carries the
 * `refines REQ-100` edge (inherited) while REQ-100 is not refined by REQ-002
 * elsewhere. TST-001 verifies the superseded REQ-001 with no successor test
 * (a decision). REQ-003 refines the superseded REQ-001 (a live->dead link,
 * also a decision).
 */
function fixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "supersession-inherited-"));
  writeFileSync(join(dir, "config.yml"), CONFIG);
  writeFileSync(
    join(dir, "docs.adoc"),
    [
      '[#REQ-001, item, role=requirement, title="Old"]',
      "--",
      "The system SHALL do the old thing.",
      "refines:REQ-100[]",
      "--",
      "",
      '[#REQ-002, item, role=requirement, title="New"]',
      "--",
      "The system SHALL do the new thing.",
      "supersedes:REQ-001[]",
      "refines:REQ-100[]",
      "--",
      "",
      '[#REQ-100, item, role=requirement, title="Parent"]',
      "--",
      "The system SHALL provide the parent behaviour.",
      "--",
      "",
      '[#REQ-003, item, role=requirement, title="Dependent"]',
      "--",
      "The system SHALL depend on the old thing.",
      "refines:REQ-001[]",
      "--",
      "",
      '[#TST-001, item, role=test, title="Old test"]',
      "--",
      "Test body.",
      "verifies:REQ-001[]",
      "--",
      "",
    ].join("\n"),
  );
  return dir;
}

function run(dir: string, args: string[]): string {
  return execFileSync(
    "node",
    [
      CLI,
      "supersession",
      "check",
      ...args,
      "-i",
      dir,
      "--config",
      join(dir, "config.yml"),
    ],
    { encoding: "utf8" },
  );
}

describe("supersession check --inherited", () => {
  it("marks an edge a successor carries as inherited", () => {
    const dir = fixture();
    try {
      const out = run(dir, ["REQ-001", "--inherited"]);
      const row = out.split("\n").find((l) => l.startsWith("REQ-100"));
      expect(row, out).to.contain("inherited");
      expect(row).to.contain("REQ-002");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("flags a link no successor carries as requiring a decision", () => {
    const dir = fixture();
    try {
      const out = run(dir, ["REQ-001", "--inherited"]);
      const tst = out.split("\n").find((l) => l.startsWith("TST-001"));
      expect(tst, out).to.contain("verified_by");
      expect(tst).to.contain("action");
      expect(out).to.contain("2 require a decision, 1 inherited");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("classifies a live item pointing at the superseded one as a decision", () => {
    const dir = fixture();
    try {
      const out = run(dir, ["REQ-001", "--inherited"]);
      const row = out.split("\n").find((l) => l.startsWith("REQ-003"));
      expect(row, out).to.contain("refines");
      expect(row).to.contain("action");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("emits the verdict and carriers in --json", () => {
    const dir = fixture();
    try {
      const out = run(dir, ["REQ-001", "--inherited", "--json"]);
      const parsed = JSON.parse(out);
      const inherited = parsed.inherited.find(
        (l: { from: string }) => l.from === "REQ-100",
      );
      expect(inherited.verdict).to.equal("inherited");
      expect(inherited.carriers).to.deep.equal(["REQ-002"]);
      const action = parsed.inherited.find(
        (l: { from: string }) => l.from === "TST-001",
      );
      expect(action.verdict).to.equal("action");
      expect(action.carriers).to.deep.equal([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps the unclassified output when --inherited is absent", () => {
    const dir = fixture();
    try {
      const out = run(dir, ["REQ-001"]);
      expect(out).to.contain("Functional links requiring review:");
      expect(out).to.not.contain("classified by inheritance");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
