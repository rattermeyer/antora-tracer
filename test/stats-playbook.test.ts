import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "chai";

const __dirname = resolve(dirname(fileURLToPath(import.meta.url)));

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

/** A git-backed playbook fixture whose components each define one item. */
function makePlaybookFixture(components: Record<string, string>): {
  root: string;
  playbook: string;
} {
  const root = mkdtempSync(join(tmpdir(), "temp-stats-playbook-"));
  for (const [name, item] of Object.entries(components)) {
    const pages = join(root, name, "modules/ROOT/pages");
    mkdirSync(pages, { recursive: true });
    writeFileSync(
      join(root, name, "antora.yml"),
      `name: ${name}\nversion: 1.0\n`,
    );
    writeFileSync(join(pages, "index.adoc"), item);
  }
  const playbook = join(root, "playbook.yml");
  writeFileSync(
    playbook,
    [
      "site:",
      "  title: stats-test",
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
  initializeFixtureRepository(root);
  return { root, playbook };
}

describe("stats command", () => {
  const cliPath = join(__dirname, "..", "src", "cli.js");

  it("lists both inputs in --help", () => {
    const stdout = execFileSync("node", [cliPath, "stats", "--help"], {
      encoding: "utf8",
    });
    expect(stdout).to.include("[playbook]");
    expect(stdout).to.include("-i, --input");
  });

  it("errors when neither input is provided", () => {
    const res = spawnSync("node", [cliPath, "stats"], { encoding: "utf8" });
    expect(res.status).to.equal(2);
    expect(res.stderr).to.include("-i <dir> or a playbook path");
  });

  it("rejects a playbook combined with -i", () => {
    const res = spawnSync(
      "node",
      [cliPath, "stats", "some-playbook.yml", "-i", "docs"],
      { encoding: "utf8" },
    );
    expect(res.status).to.equal(2);
    expect(res.stderr).to.include("not both");
  });

  it("still reports local -i statistics", () => {
    const dir = mkdtempSync(join(tmpdir(), "temp-stats-local-"));
    try {
      writeFileSync(
        join(dir, "p.adoc"),
        '[#REQ-001, item, role=requirement, title="A requirement"]\n--\nBody.\n--\n',
      );
      const stdout = execFileSync(
        "node",
        [cliPath, "stats", "-i", dir, "--preset", "requirements-engineering"],
        { encoding: "utf8" },
      );
      expect(stdout).to.include("requirement: 1");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("summarizes a playbook's complete graph", () => {
    const { root, playbook } = makePlaybookFixture({
      alpha: "[#REQ-001, item, role=requirement]\n--\nAlpha.\n--\n",
      beta: "[#DES-001, item, role=design]\n--\naddresses:REQ-001[]\n--\n",
    });
    try {
      const stdout = execFileSync(
        "node",
        [cliPath, "stats", playbook, "--preset", "requirements-engineering"],
        { encoding: "utf8" },
      );
      expect(stdout).to.include("requirement: 1");
      expect(stdout).to.include("design: 1");
      expect(stdout).to.include("Total: 1");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("counts the same ID in two components as two items", () => {
    const item = (body: string) =>
      `[#REQ-001, item, role=requirement]\n--\n${body}\n--\n`;
    const { root, playbook } = makePlaybookFixture({
      alpha: item("Alpha requirement."),
      beta: item("Beta requirement."),
    });
    try {
      const stdout = execFileSync(
        "node",
        [cliPath, "stats", playbook, "--preset", "requirements-engineering"],
        { encoding: "utf8" },
      );
      expect(stdout).to.include("requirement: 2");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("errors when the playbook path does not exist", () => {
    const res = spawnSync("node", [cliPath, "stats", "no-such-playbook.yml"], {
      encoding: "utf8",
    });
    expect(res.status).to.equal(1);
  });
});
