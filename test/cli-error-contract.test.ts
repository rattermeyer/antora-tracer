/**
 * Tests for the CLI error contract: the exit-code vocabulary and the
 * structured error envelope on the machine-readable (`--json`) path.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "chai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI = join(__dirname, "..", "src", "cli.js");

function run(args: string[], cwd?: string) {
  const res = spawnSync("node", [CLI, ...args], {
    encoding: "utf8",
    cwd,
  });
  return {
    stdout: res.stdout ?? "",
    stderr: res.stderr ?? "",
    status: res.status ?? -1,
  };
}

/** A directory with one requirement item, for a graph the CLI can read. */
function fixtureDir(): string {
  const dir = join(
    tmpdir(),
    `antora-tracer-errcontract-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "a.adoc"),
    '[#REQ-001, item, role=requirement, title="A"]\n--\nBody.\n--\n',
  );
  return dir;
}

describe("CLI error contract", () => {
  describe("exit code vocabulary", () => {
    it("exits 0 on success, including an empty result", () => {
      const dir = fixtureDir();
      try {
        const res = run(["query", "isolated", "-i", dir]);
        expect(res.status, res.stderr).to.equal(0);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("exits 1 when a completed run finds a problem", () => {
      const dir = fixtureDir();
      try {
        const res = run(["query", "reverse", "NOPE", "-i", dir]);
        expect(res.status).to.equal(1);
        expect(res.stderr).to.include("Item not found: NOPE");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("exits 2 for a rejected invocation: unknown option", () => {
      const res = run(["query", "reverse", "REQ-001", "--bogus"]);
      expect(res.status).to.equal(2);
    });

    it("exits 2 for a rejected invocation: missing required option", () => {
      const res = run(["next-id"]);
      expect(res.status).to.equal(2);
    });

    it("exits 2 for mutually exclusive graph sources", () => {
      const res = run(["lint", "--snapshot", "s.json", "-i", "docs"]);
      expect(res.status).to.equal(2);
      expect(res.stderr).to.match(/only one graph source/i);
    });

    it("exits 0 for --help and --version", () => {
      for (const args of [["--help"], ["--version"]]) {
        const res = run(args);
        expect(res.status, res.stderr).to.equal(0);
      }
    });
  });

  describe("structured error envelope", () => {
    it("emits one JSON object on stderr under --json, nothing on stdout", () => {
      const dir = fixtureDir();
      try {
        const res = run(["query", "reverse", "NOPE", "--json", "-i", dir]);
        expect(res.status).to.equal(1);
        expect(res.stdout).to.equal("");
        const envelope = JSON.parse(res.stderr.trim().split("\n").pop() ?? "");
        expect(envelope.code).to.equal("item-not-found");
        expect(envelope.message).to.include("NOPE");
        expect(envelope.context.id).to.equal("NOPE");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("writes no JSON to either stream without --json", () => {
      const dir = fixtureDir();
      try {
        const res = run(["query", "reverse", "NOPE", "-i", dir]);
        expect(res.status).to.equal(1);
        expect(res.stdout).to.equal("");
        expect(() => JSON.parse(res.stderr.trim())).to.throw();
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("reaches the envelope for a usage error under --json", () => {
      const res = run(["next-id", "--json"]);
      expect(res.status).to.equal(2);
      expect(res.stdout).to.equal("");
      const envelope = JSON.parse(res.stderr.trim().split("\n").pop() ?? "");
      expect(envelope.code).to.be.a("string");
      expect(envelope.message).to.be.a("string");
    });

    it("carries the same code for the same failure class", () => {
      const dir = fixtureDir();
      try {
        const a = run(["query", "reverse", "X", "--json", "-i", dir]);
        const b = run(["query", "outgoing", "Y", "--json", "-i", dir]);
        expect(
          JSON.parse(a.stderr.trim().split("\n").pop() ?? "").code,
        ).to.equal(JSON.parse(b.stderr.trim().split("\n").pop() ?? "").code);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("findings are results, not envelopes", () => {
    it("validate --json prints findings to stdout with no envelope", () => {
      const dir = fixtureDir();
      writeFileSync(
        join(dir, "dangling.adoc"),
        '[#REQ-002, item, role=requirement, title="B"]\n--\naddresses:REQ-999[]\n--\n',
      );
      try {
        const res = run(["validate", "-i", dir, "--json"]);
        expect(res.status).to.equal(1);
        const doc = JSON.parse(res.stdout);
        expect(doc.errors.length).to.be.greaterThan(0);
        expect(res.stderr).to.not.match(/^\s*\{\s*"code"/m);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("validate --json on a clean graph exits 0 with an empty findings doc", () => {
      const dir = fixtureDir();
      try {
        const res = run(["validate", "-i", dir, "--json"]);
        expect(res.status).to.equal(0);
        const doc = JSON.parse(res.stdout);
        expect(doc.errors).to.deep.equal([]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("--json success output for new commands", () => {
    it("stats --json emits the statistics object", () => {
      const dir = fixtureDir();
      try {
        const res = run(["stats", "-i", dir, "--json"]);
        expect(res.status, res.stderr).to.equal(0);
        expect(JSON.parse(res.stdout)).to.have.property("byRole");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("seed --json emits the prefixes object", () => {
      const dir = fixtureDir();
      try {
        const res = run(["seed", "-i", dir, "--json"]);
        expect(res.status, res.stderr).to.equal(0);
        expect(JSON.parse(res.stdout).prefixes).to.have.property("REQ");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("next-id --json emits the allocated ID", () => {
      const dir = fixtureDir();
      try {
        const res = run([
          "next-id",
          "-p",
          "REQ",
          "-i",
          dir,
          "--local",
          "--json",
        ]);
        expect(res.status, res.stderr).to.equal(0);
        expect(JSON.parse(res.stdout).id).to.equal("REQ-002");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("leaves prose output unchanged without the flag", () => {
      const dir = fixtureDir();
      try {
        const res = run(["next-id", "-p", "REQ", "-i", dir, "--local"]);
        expect(res.status, res.stderr).to.equal(0);
        expect(res.stdout.trim()).to.equal("REQ-002");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });
});
