/**
 * Tests for the `archive` and `remove` CLI commands — the item lifecycle.
 *
 * These spawn the compiled CLI binary against a temporary fixture directory,
 * exercising end-to-end block relocation/deletion and the confirmation prompts.
 */

import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "chai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.join(__dirname, "..", "..");
const CLI = path.join(__dirname, "..", "src", "cli.js");
const TEST_DIR = path.join(__dirname, "temp-lifecycle");

// REQ-042 is superseded by REQ-043 (and has no other incoming links → orphaned).
// REQ-100 has no relationships at all → isolated.
const SAMPLE = `= Test

[.tracer#REQ-042, item, role=requirement, title="Old"]
--
Old requirement.
--

[#REQ-043, item, role=requirement, title="New"]
--
New requirement.

supersedes:REQ-042[]
--

[#REQ-100, item, role=requirement, title="Isolated"]
--
Isolated requirement.
--
`;

function runCli(args: string[], input?: string) {
  return spawnSync("node", [CLI, ...args], {
    encoding: "utf8",
    cwd: PROJECT_ROOT,
    input,
  });
}

function resetFixture(): void {
  fs.mkdirSync(TEST_DIR, { recursive: true });
  fs.rmSync(path.join(TEST_DIR, "superseded.adoc"), { force: true });
  fs.writeFileSync(path.join(TEST_DIR, "index.adoc"), SAMPLE);
}

function readIndex(): string {
  return fs.readFileSync(path.join(TEST_DIR, "index.adoc"), "utf8");
}

describe("Item lifecycle (archive/remove)", () => {
  before(() => fs.mkdirSync(TEST_DIR, { recursive: true }));
  after(() => fs.rmSync(TEST_DIR, { recursive: true, force: true }));
  beforeEach(() => resetFixture());

  describe("archive", () => {
    it("moves a superseded block to superseded.adoc and preserves content", () => {
      const res = runCli(["archive", "REQ-042", "-i", TEST_DIR]);
      expect(res.status, res.stderr).to.equal(0);
      expect(readIndex()).to.not.include("[#REQ-042, item");
      expect(readIndex()).to.include("REQ-043");

      const superseded = fs.readFileSync(
        path.join(TEST_DIR, "superseded.adoc"),
        "utf8",
      );
      expect(superseded).to.include(
        '[.tracer#REQ-042, item, role=requirement, title="Old"]',
      );
      expect(superseded).to.include("Old requirement.");
    });

    it("removes the source file when the archived block was its only content", () => {
      // The item lives alone in its own partial; the successor lives elsewhere.
      const partialDir = path.join(TEST_DIR, "partials", "requirements");
      fs.mkdirSync(partialDir, { recursive: true });
      const loneSource = path.join(partialDir, "REQ-042-old.adoc");
      fs.writeFileSync(
        loneSource,
        `[#REQ-042, item, role=requirement, title="Old"]
--
Old requirement.
--
`,
      );
      fs.writeFileSync(
        path.join(TEST_DIR, "index.adoc"),
        `= Test

[#REQ-043, item, role=requirement, title="New"]
--
New requirement.

supersedes:REQ-042[]
--
`,
      );

      const res = runCli(["archive", "REQ-042", "-i", TEST_DIR]);
      expect(res.status, res.stderr).to.equal(0);

      // The block is moved, not copied: the emptied source file is gone.
      expect(
        fs.existsSync(loneSource),
        "the emptied source file must be removed",
      ).to.be.false;
      const superseded = fs.readFileSync(
        path.join(partialDir, "superseded.adoc"),
        "utf8",
      );
      expect(superseded).to.include("[#REQ-042, item");
      expect(superseded).to.include("Old requirement.");
    });

    it("keeps a source file that still holds other content", () => {
      // index.adoc also holds REQ-043, so it must survive the archive.
      const res = runCli(["archive", "REQ-042", "-i", TEST_DIR]);
      expect(res.status, res.stderr).to.equal(0);

      expect(fs.existsSync(path.join(TEST_DIR, "index.adoc"))).to.be.true;
      expect(readIndex()).to.not.include("[#REQ-042, item");
      expect(readIndex()).to.include("REQ-043");
    });

    it("rejects a non-superseded item with no file change", () => {
      const res = runCli(["archive", "REQ-100", "-i", TEST_DIR]);
      expect(res.status).to.equal(1);
      expect(res.stderr).to.include("not superseded");
      expect(fs.existsSync(path.join(TEST_DIR, "superseded.adoc"))).to.be.false;
    });

    it("rejects an unknown item", () => {
      const res = runCli(["archive", "UNKNOWN-001", "-i", TEST_DIR]);
      expect(res.status).to.equal(1);
      expect(res.stderr).to.include("not found");
    });

    it("archives a superseded item whose header carries an additional role class", () => {
      fs.writeFileSync(
        path.join(TEST_DIR, "index.adoc"),
        `= Test

[.tracer.status-superseded#REQ-042, item, role=requirement, title="Old"]
--
Old requirement.
--

[#REQ-043, item, role=requirement, title="New"]
--
New requirement.

supersedes:REQ-042[]
--
`,
      );

      const res = runCli(["archive", "REQ-042", "-i", TEST_DIR]);
      expect(res.status, res.stderr).to.equal(0);

      const archived = fs.readFileSync(
        path.join(TEST_DIR, "superseded.adoc"),
        "utf8",
      );
      expect(archived).to.include("[.tracer.status-superseded#REQ-042, item");
      expect(archived).to.include("Old requirement.");
      expect(readIndex()).to.not.include(
        "[.tracer.status-superseded#REQ-042, item",
      );
      expect(readIndex()).to.include("REQ-043");
    });

    it("writes a level-2 header when the item lives in a partial", () => {
      // An item under partials/ is included mid-document, where a level-0
      // title is illegal ("level 0 sections can only be used when doctype is
      // book"). The generated companion must use a section heading instead.
      const partialDir = path.join(TEST_DIR, "partials", "decisions");
      fs.mkdirSync(partialDir, { recursive: true });
      fs.writeFileSync(
        path.join(partialDir, "DEC-900-old.adoc"),
        `[#DEC-900, item, role=decision, status=superseded, title="Old decision"]
--
Decided long ago.
--
`,
      );
      // Supersession is relation-based: DEC-901 must supersede DEC-900.
      fs.writeFileSync(
        path.join(partialDir, "DEC-901-new.adoc"),
        `[#DEC-901, item, role=decision, status=accepted, title="New decision"]
--
Replaces the old one.

supersedes:DEC-900[]
--
`,
      );

      const res = runCli(["archive", "DEC-900", "-i", TEST_DIR]);
      expect(res.status, res.stderr).to.equal(0);

      const supersededPath = path.join(partialDir, "superseded.adoc");
      expect(
        fs.existsSync(supersededPath),
        `expected ${supersededPath} to be created`,
      ).to.be.true;
      const superseded = fs.readFileSync(supersededPath, "utf8");

      expect(superseded).to.not.match(/^= Superseded Items/m);
      expect(superseded).to.match(/^== Superseded items\s*$/m);
      expect(superseded).to.include("[#DEC-900, item");
      expect(superseded).to.include("Decided long ago.");
    });

    it("reports the planned move under --dry-run without changing files", () => {
      const before = readIndex();
      const res = runCli(["archive", "REQ-042", "-i", TEST_DIR, "--dry-run"]);
      expect(res.status, res.stderr).to.equal(0);
      expect(res.stdout).to.include("DRY RUN");
      expect(res.stdout).to.include("Would archive REQ-042");
      expect(res.stdout).to.include("superseded.adoc");
      // Byte-identical: nothing written, nothing created.
      expect(readIndex()).to.equal(before);
      expect(fs.existsSync(path.join(TEST_DIR, "superseded.adoc"))).to.be.false;
    });

    it("reports the source-file removal under --dry-run without deleting it", () => {
      const partialDir = path.join(TEST_DIR, "partials", "requirements");
      fs.mkdirSync(partialDir, { recursive: true });
      const loneSource = path.join(partialDir, "REQ-042-old.adoc");
      const loneBlock = `[#REQ-042, item, role=requirement, title="Old"]
--
Old requirement.
--
`;
      fs.writeFileSync(loneSource, loneBlock);
      fs.writeFileSync(
        path.join(TEST_DIR, "index.adoc"),
        `= Test

[#REQ-043, item, role=requirement, title="New"]
--
New requirement.

supersedes:REQ-042[]
--
`,
      );

      const res = runCli(["archive", "REQ-042", "-i", TEST_DIR, "--dry-run"]);
      expect(res.status, res.stderr).to.equal(0);
      expect(res.stdout).to.include("Would remove the now-empty source file");
      expect(fs.existsSync(loneSource)).to.be.true;
      expect(fs.readFileSync(loneSource, "utf8")).to.equal(loneBlock);
    });
  });

  describe("remove", () => {
    it("removes an orphaned item after confirmation", () => {
      const res = runCli(["remove", "REQ-042", "-i", TEST_DIR], "y\n");
      expect(res.status, res.stderr).to.equal(0);
      expect(res.stdout).to.include("Remove REQ-042?");
      expect(readIndex()).to.not.include("[#REQ-042, item");
    });

    it("declines orphaned removal on a non-y answer", () => {
      const res = runCli(["remove", "REQ-042", "-i", TEST_DIR], "n\n");
      expect(res.stdout).to.include("No change made");
      expect(readIndex()).to.include("REQ-042");
    });

    it("removes an isolated item only after typing the ID", () => {
      const res = runCli(["remove", "REQ-100", "-i", TEST_DIR], "REQ-100\n");
      expect(res.status, res.stderr).to.equal(0);
      expect(res.stdout).to.include("Type the ID to confirm");
      expect(readIndex()).to.not.include("[#REQ-100, item");
    });

    it("declines isolated removal on an ID mismatch", () => {
      const res = runCli(["remove", "REQ-100", "-i", TEST_DIR], "WRONG\n");
      expect(res.stdout).to.include("did not match");
      expect(readIndex()).to.include("REQ-100");
    });

    it("rejects a non-orphaned, non-isolated item", () => {
      const res = runCli(["remove", "REQ-043", "-i", TEST_DIR]);
      expect(res.status).to.equal(1);
      expect(res.stderr).to.include("neither orphaned nor isolated");
    });

    it("reports the planned removal under --dry-run without prompting or changing files", () => {
      const before = readIndex();
      // No stdin: a real run would block on the prompt, a dry run must not.
      const res = runCli(["remove", "REQ-042", "-i", TEST_DIR, "--dry-run"]);
      expect(res.status, res.stderr).to.equal(0);
      expect(res.stdout).to.include("DRY RUN");
      expect(res.stdout).to.include("Would remove REQ-042");
      expect(res.stdout).to.not.include("Remove REQ-042?");
      expect(readIndex()).to.equal(before);
    });

    it("does not prompt for an isolated item under --dry-run", () => {
      const before = readIndex();
      const res = runCli(["remove", "REQ-100", "-i", TEST_DIR, "--dry-run"]);
      expect(res.status, res.stderr).to.equal(0);
      expect(res.stdout).to.include("Would remove REQ-100");
      expect(res.stdout).to.not.include("Type the ID to confirm");
      expect(readIndex()).to.equal(before);
    });
  });
});
