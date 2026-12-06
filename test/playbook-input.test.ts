/**
 * Tests for playbook input on the `matrix`, `validate`, and `query` commands.
 *
 * These spawn the compiled CLI (lib/src/cli.js) against git-backed playbook
 * fixtures, so the positional/option wiring, the harvest branch, the
 * mutual-exclusion errors, and the empty-harvest guard are exercised
 * end-to-end.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "chai";

const __dirname = resolve(dirname(fileURLToPath(import.meta.url)));
const CLI = join(__dirname, "..", "src", "cli.js");

function initializeFixtureRepository(root: string): void {
  execFileSync("git", ["init", "-b", "main"], { cwd: root, stdio: "ignore" });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: root });
  execFileSync("git", ["config", "user.email", "test@example.invalid"], {
    cwd: root,
  });
  execFileSync("git", ["add", "."], { cwd: root });
  execFileSync("git", ["commit", "-m", "test: fixture"], {
    cwd: root,
    stdio: "ignore",
  });
}

/** A git-backed playbook fixture whose components each define one page. */
function makePlaybookFixture(
  components: Record<string, string>,
  opts: { commit?: boolean } = {},
): { root: string; playbook: string } {
  const root = mkdtempSync(join(tmpdir(), "temp-playbook-input-"));
  for (const [name, page] of Object.entries(components)) {
    const pages = join(root, name, "modules/ROOT/pages");
    mkdirSync(pages, { recursive: true });
    writeFileSync(
      join(root, name, "antora.yml"),
      `name: ${name}\nversion: 1.0\n`,
    );
    writeFileSync(join(pages, "index.adoc"), page);
  }
  const playbook = join(root, "playbook.yml");
  writeFileSync(
    playbook,
    [
      "site:",
      "  title: playbook-input-test",
      "content:",
      "  sources:",
      `    - url: ${root}`,
      `      start_paths: [${Object.keys(components).join(", ")}]`,
      "      branches: HEAD",
      "ui:",
      "  bundle:",
      "    url: https://example.com/ui-bundle.zip",
    ].join("\n"),
  );
  execFileSync("git", ["init", "-b", "main"], { cwd: root, stdio: "ignore" });
  if (opts.commit !== false) initializeFixtureRepository(root);
  return { root, playbook };
}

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

const REQ = (id: string, title: string) =>
  `[#${id}, item, role=requirement, title="${title}"]\n====\nBody.\n====\n`;

describe("matrix playbook input", () => {
  it("lists both inputs in --help", () => {
    const { stdout } = run(["matrix", "--help"]);
    expect(stdout).to.include("[playbook]");
    expect(stdout).to.include("-i, --input");
  });

  it("rejects a playbook combined with -i", () => {
    const { status, stderr } = run([
      "matrix",
      "some-playbook.yml",
      "-i",
      "docs",
    ]);
    expect(status).to.equal(2);
    expect(stderr).to.include("not both");
  });

  it("generates a matrix with a cross-component link from a playbook", () => {
    const { root, playbook } = makePlaybookFixture({
      alpha: REQ("REQ-001", "Alpha requirement"),
      beta: `[#DES-001, item, role=design, title="Beta design"]\n====\naddresses:REQ-001[]\n====\n`,
    });
    try {
      const { status, stdout, stderr } = run([
        "matrix",
        playbook,
        "-t",
        "requirements-to-design",
        "-f",
        "csv",
        "--preset",
        "requirements-engineering",
      ]);
      expect(status, stderr).to.equal(0);
      expect(stdout).to.include("REQ-001");
      // The design cell names the cross-component target it links to.
      expect(stdout).to.include("DES-001");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("still generates a matrix from local -i", () => {
    const dir = mkdtempSync(join(tmpdir(), "temp-matrix-local-"));
    try {
      writeFileSync(
        join(dir, "p.adoc"),
        `${REQ("REQ-001", "Local requirement")}[#DES-001, item, role=design, title="Local design"]\n====\naddresses:REQ-001[]\n====\n`,
      );
      const { status, stdout, stderr } = run([
        "matrix",
        "-i",
        dir,
        "-t",
        "requirements-to-design",
        "-f",
        "csv",
        "--preset",
        "requirements-engineering",
      ]);
      expect(status, stderr).to.equal(0);
      expect(stdout).to.include("REQ-001");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("validate playbook input", () => {
  it("lists both inputs in --help", () => {
    const { stdout } = run(["validate", "--help"]);
    expect(stdout).to.include("[playbook]");
    expect(stdout).to.include("-i, --input");
  });

  it("rejects a playbook combined with -i", () => {
    const { status, stderr } = run([
      "validate",
      "some-playbook.yml",
      "-i",
      "docs",
    ]);
    expect(status).to.equal(2);
    expect(stderr).to.include("not both");
  });

  it("validates a clean playbook graph", () => {
    const { root, playbook } = makePlaybookFixture({
      alpha: REQ("REQ-001", "Alpha requirement"),
      beta: `[#DES-001, item, role=design, title="Beta design"]\n====\naddresses:REQ-001[]\n====\n`,
    });
    try {
      const { status, stdout, stderr } = run([
        "validate",
        playbook,
        "--preset",
        "requirements-engineering",
      ]);
      expect(status, stderr).to.equal(0);
      expect(stdout).to.include("No validation errors found");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps the same ID in two components distinct", () => {
    const { root, playbook } = makePlaybookFixture({
      alpha: REQ("REQ-001", "Alpha requirement"),
      beta: REQ("REQ-001", "Beta requirement"),
    });
    try {
      const { status, stdout, stderr } = run([
        "validate",
        playbook,
        "--preset",
        "requirements-engineering",
      ]);
      expect(status, stderr).to.equal(0);
      expect(stdout).to.include("No validation errors found");
      expect(stdout).to.include("2 items");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("fails an empty harvest instead of reporting a pass", () => {
    // A committed repository whose component declares no items: the harvest
    // resolves the source but finds nothing, so the graph is empty — the
    // silent-pass trap. (Before Antora 3.2 this used a commit-less repo; 3.2
    // harvests HEAD's working tree even without commits, so that produced one
    // item rather than an empty harvest.)
    const { root, playbook } = makePlaybookFixture({
      alpha: "= No items\n\nJust prose; no item blocks.\n",
    });
    try {
      const { status, stdout, stderr } = run([
        "validate",
        playbook,
        "--preset",
        "requirements-engineering",
      ]);
      const output = stdout + stderr;
      expect(status).to.equal(1);
      expect(output).to.include("No items harvested");
      expect(output).to.not.include("No validation errors found");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("fails a same-file duplicate ID, matching the local form", () => {
    const { root, playbook } = makePlaybookFixture({
      alpha: `${REQ("REQ-001", "First")}\n${REQ("REQ-001", "Second")}`,
    });
    try {
      const { status, stdout, stderr } = run([
        "validate",
        playbook,
        "--preset",
        "requirements-engineering",
      ]);
      const output = stdout + stderr;
      expect(status, output).to.equal(1);
      expect(output).to.include("Duplicate item ID");
      expect(output).to.include("REQ-001");
      expect(output).to.match(/index\.adoc:1/);
      expect(output).to.match(/index\.adoc:6/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("reports a harvested parser warning with its file and line", () => {
    // No role attribute: the parser defaults it and warns, and the item still
    // enters the graph — a warning, not a failure.
    const { root, playbook } = makePlaybookFixture({
      alpha: `[#REQ-001, item, title="No role"]\n====\nBody.\n====\n`,
    });
    try {
      const { status, stdout, stderr } = run([
        "validate",
        playbook,
        "--preset",
        "requirements-engineering",
      ]);
      const output = stdout + stderr;
      expect(status, output).to.equal(0);
      expect(output).to.include("Warnings (");
      expect(output).to.include("has no role attribute");
      expect(output).to.match(/index\.adoc:1/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("still passes a local directory with no items", () => {
    const dir = mkdtempSync(join(tmpdir(), "temp-validate-empty-"));
    try {
      writeFileSync(join(dir, "empty.adoc"), "= Nothing\n\nNo items here.\n");
      const { status, stdout, stderr } = run([
        "validate",
        "-i",
        dir,
        "--preset",
        "requirements-engineering",
      ]);
      expect(status, stderr).to.equal(0);
      expect(stdout).to.include("0 items");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("query playbook input", () => {
  it("lists the playbook option in --help", () => {
    const { stdout } = run(["query", "--help"]);
    expect(stdout).to.include("--playbook");
  });

  it("resolves a cross-component reference from a playbook", () => {
    const { root, playbook } = makePlaybookFixture({
      alpha: REQ("REQ-001", "Alpha requirement"),
      beta: `[#DES-001, item, role=design, title="Beta design"]\n====\naddresses:REQ-001[]\n====\n`,
    });
    try {
      const { status, stdout, stderr } = run([
        "query",
        "--playbook",
        playbook,
        "reverse",
        "REQ-001",
        "--json",
      ]);
      expect(status, stderr).to.equal(0);
      expect(stdout).to.include("DES-001");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("answers subcommands from the harvested graph", () => {
    const { root, playbook } = makePlaybookFixture({
      alpha: REQ("REQ-001", "Alpha requirement"),
    });
    try {
      const { status, stdout, stderr } = run([
        "query",
        "--playbook",
        playbook,
        "by-role",
        "requirement",
      ]);
      expect(status, stderr).to.equal(0);
      expect(stdout).to.include("REQ-001");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("rejects --playbook combined with --input", () => {
    const { status, stderr } = run([
      "query",
      "--playbook",
      "pb.yml",
      "-i",
      "docs",
      "reverse",
      "REQ-001",
    ]);
    expect(status).to.equal(2);
    expect(stderr).to.include("not both");
  });

  it("rejects --playbook combined with --snapshot", () => {
    // `--snapshot` lives on siblings/by-role/linked; siblings is one of them.
    const { status, stderr } = run([
      "query",
      "--playbook",
      "pb.yml",
      "siblings",
      "REQ-001",
      "--snapshot",
      "graph.json",
    ]);
    expect(status).to.equal(2);
    expect(stderr).to.include("not both");
  });
});
