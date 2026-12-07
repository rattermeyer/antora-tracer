/**
 * CLI `lint` command tests (openspec change `authoring-lint-command`).
 *
 * Spawns the compiled CLI so option wiring, the graph-source exclusivity, the
 * exit-code rule, and `--fix` are exercised end to end.
 */

import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "chai";

const CLI = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "src",
  "cli.js",
);

function run(args: string[]): {
  stdout: string;
  stderr: string;
  status: number;
} {
  const res = spawnSync("node", [CLI, ...args], { encoding: "utf8" });
  return {
    stdout: res.stdout ?? "",
    stderr: res.stderr ?? "",
    status: res.status ?? -1,
  };
}

/** A fixture with one padding-drift pair and a typo'd relation, all warnings. */
function makeFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "lint-cli-"));
  writeFileSync(
    join(dir, "traceability.yml"),
    [
      "roles: [requirement, design]",
      "relations:",
      "  design:",
      "    requirement:",
      "      addresses:",
      "        reverse: addressed_by",
      "",
    ].join("\n"),
  );
  writeFileSync(
    join(dir, "doc.adoc"),
    [
      '[#REQ-7, item, role=requirement, title="Off width"]',
      "--",
      "Body.",
      "--",
      "",
      '[#REQ-007, item, role=requirement, title="In width"]',
      "--",
      "Body.",
      "--",
      "",
    ].join("\n"),
  );
  return dir;
}

describe("lint command", () => {
  it("lists the graph sources and fix flag in --help", () => {
    const { stdout } = run(["lint", "--help"]);
    expect(stdout).to.include("playbook");
    expect(stdout).to.include("-i, --input");
    expect(stdout).to.include("--snapshot");
    expect(stdout).to.include("--max-warnings");
    expect(stdout).to.include("--fix");
  });

  it("rejects more than one graph source", () => {
    const { status, stderr } = run(["lint", "p.yml", "-i", "docs"]);
    expect(status).to.equal(2);
    expect(stderr).to.match(/only one graph source/i);
  });

  it("requires a graph source", () => {
    const { status, stderr } = run(["lint"]);
    expect(status).to.equal(2);
    expect(stderr).to.include("Provide a playbook, -i <dir>, or --snapshot");
  });

  it("exits 0 when only warnings are reported", () => {
    const dir = makeFixture();
    try {
      const { status, stdout } = run([
        "lint",
        "-i",
        dir,
        "--config",
        join(dir, "traceability.yml"),
      ]);
      expect(status).to.equal(0);
      expect(stdout).to.include("id-padding-drift");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails when warnings exceed --max-warnings", () => {
    const dir = makeFixture();
    try {
      const { status } = run([
        "lint",
        "-i",
        dir,
        "--config",
        join(dir, "traceability.yml"),
        "--max-warnings",
        "0",
      ]);
      expect(status).to.equal(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails on an error even with no threshold", () => {
    const dir = mkdtempSync(join(tmpdir(), "lint-cli-err-"));
    // A matrix counting coverage by a relation the config never declares.
    writeFileSync(
      join(dir, "traceability.yml"),
      [
        "roles: [requirement, design]",
        "relations: {}",
        "matrices:",
        "  - name: m",
        "    rows: requirement",
        "    columns: [design]",
        "    coverageRelations:",
        "      design: [addressess]",
        "",
      ].join("\n"),
    );
    writeFileSync(
      join(dir, "doc.adoc"),
      '[#REQ-001, item, role=requirement, title="A"]\n--\nB.\n--\n',
    );
    try {
      const { status, stdout } = run([
        "lint",
        "-i",
        dir,
        "--config",
        join(dir, "traceability.yml"),
      ]);
      expect(status).to.equal(1);
      expect(stdout).to.include("coverage-relation-undeclared");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("emits one JSON object per finding", () => {
    const dir = makeFixture();
    try {
      const { stdout } = run([
        "lint",
        "-i",
        dir,
        "--config",
        join(dir, "traceability.yml"),
        "--json",
      ]);
      const findings = JSON.parse(stdout);
      expect(findings).to.be.an("array").with.length.greaterThan(0);
      for (const finding of findings) {
        expect(finding).to.have.keys(
          "rule",
          "severity",
          "message",
          ...(finding.file ? ["file"] : []),
          ...(finding.line !== undefined ? ["line"] : []),
        );
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rewrites the source with --fix and reports what remains", () => {
    const dir = makeFixture();
    try {
      const { status, stdout } = run([
        "lint",
        "-i",
        dir,
        "--config",
        join(dir, "traceability.yml"),
        "--fix",
      ]);
      expect(status).to.equal(0);
      expect(stdout).to.include("Rewrote");
      expect(readFileSync(join(dir, "doc.adoc"), "utf8")).to.include(
        '[#REQ-007, item, role=requirement, title="Off width"]',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("writes nothing with --fix --dry-run", () => {
    const dir = makeFixture();
    try {
      const before = readFileSync(join(dir, "doc.adoc"), "utf8");
      const { stdout } = run([
        "lint",
        "-i",
        dir,
        "--config",
        join(dir, "traceability.yml"),
        "--fix",
        "--dry-run",
      ]);
      expect(stdout).to.include("DRY RUN");
      expect(readFileSync(join(dir, "doc.adoc"), "utf8")).to.equal(before);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects --fix with a snapshot, which has no local files", () => {
    const dir = mkdtempSync(join(tmpdir(), "lint-cli-snap-"));
    try {
      writeFileSync(join(dir, "graph.json"), '{"items":[],"relationships":[]}');
      const { status, stderr } = run([
        "lint",
        "--snapshot",
        join(dir, "graph.json"),
        "--fix",
      ]);
      expect(status).to.equal(2);
      expect(stderr).to.include("needs -i");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not report a dangling reference (that is validate's job)", () => {
    const dir = mkdtempSync(join(tmpdir(), "lint-cli-scope-"));
    writeFileSync(
      join(dir, "traceability.yml"),
      [
        "roles: [requirement, design]",
        "relations:",
        "  design:",
        "    requirement:",
        "      addresses:",
        "        reverse: addressed_by",
        "",
      ].join("\n"),
    );
    writeFileSync(
      join(dir, "doc.adoc"),
      '[#ARC-1, item, role=design, title="D"]\n--\naddresses:REQ-404[]\n--\n',
    );
    try {
      const { stdout, status } = run([
        "lint",
        "-i",
        dir,
        "--config",
        join(dir, "traceability.yml"),
      ]);
      expect(status).to.equal(0);
      expect(stdout).to.not.match(/dangling/i);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reports a partial included by two pages, and skips it for a snapshot", () => {
    const dir = mkdtempSync(join(tmpdir(), "lint-cli-incl-"));
    const write = (rel: string, content: string) => {
      const full = join(dir, rel);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, content);
    };
    try {
      write("traceability.yml", "roles: [requirement, design]\n");
      write(
        "partials/shared.adoc",
        '[#ARC-005, item, role=design, title="Shared"]\n--\nBody.\n--\n',
      );
      write("a.adoc", "include::partial$shared.adoc[]\n");
      write("b.adoc", "include::partial$shared.adoc[]\n");

      const config = join(dir, "traceability.yml");
      const { stdout, status } = run([
        "lint",
        "-i",
        dir,
        "--config",
        config,
      ]);
      expect(status).to.equal(0, "a warning does not fail the run");
      expect(stdout).to.include("multiple-partial-includers");
      expect(stdout).to.include("ARC-005");

      // A snapshot carries no files, so the rule cannot run and must not
      // report the partial as wrongly included.
      write("graph.json", '{"items":[],"relationships":[]}');
      const snap = run(["lint", "--snapshot", join(dir, "graph.json")]);
      expect(snap.stdout).to.not.include("multiple-partial-includers");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
