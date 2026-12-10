/**
 * Tests for implicit same-role supersession: every role may author
 * `supersedes` / `superseded_by` to itself unless its declared workflow
 * excludes the `superseded` state.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { ConfigLoader } from "../src/config/TraceabilityConfig.js";

function loader(config: string): ConfigLoader {
  const dir = mkdtempSync(join(tmpdir(), "implicit-supersession-"));
  const path = join(dir, "config.yml");
  writeFileSync(path, config);
  const instance = new ConfigLoader();
  instance.load(path);
  rmSync(dir, { recursive: true, force: true });
  return instance;
}

const base = "roles: [requirement, architecture, change]\n";

describe("implicit supersession", () => {
  it("allows a role with no workflow to supersede itself", () => {
    const l = loader(base);
    expect(l.maySupersede("requirement")).to.be.true;
    expect(l.isRelationAllowed("requirement", "requirement", "supersedes")).to
      .be.true;
    expect(l.isRelationAllowed("requirement", "requirement", "superseded_by"))
      .to.be.true;
  });

  it("allows a role whose workflow declares the superseded state", () => {
    const l = loader(
      `${base}workflow:\n  architecture:\n    states: [accepted, superseded]\n`,
    );
    expect(l.maySupersede("architecture")).to.be.true;
    expect(l.isRelationAllowed("architecture", "architecture", "supersedes")).to
      .be.true;
  });

  it("forbids a role whose workflow omits the superseded state", () => {
    const l = loader(
      `${base}workflow:\n  change:\n    states: [proposed, closed]\n`,
    );
    expect(l.maySupersede("change")).to.be.false;
    expect(l.isRelationAllowed("change", "change", "supersedes")).to.be.false;
  });

  it("stays same-role: supersedes is not allowed across roles", () => {
    const l = loader(base);
    expect(l.isRelationAllowed("requirement", "architecture", "supersedes")).to
      .be.false;
    expect(l.isRelationAllowed("architecture", "requirement", "supersedes")).to
      .be.false;
  });

  it("lists the implicit types from getAllowedRelations", () => {
    const l = loader(base);
    expect(l.getAllowedRelations("requirement", "requirement")).to.include(
      "supersedes",
    );
    expect(l.getAllowedRelations("requirement", "architecture")).to.not.include(
      "supersedes",
    );
  });

  it("canonicalizes superseded_by to supersedes and flips the endpoints", () => {
    const l = loader(base);
    const canonical = l.canonicalizeRelation(
      "architecture",
      "architecture",
      "superseded_by",
    );
    expect(canonical).to.deep.equal({
      primary: "supersedes",
      sourceRole: "architecture",
      targetRole: "architecture",
    });
  });

  it("does not canonicalize when the role opted out", () => {
    const l = loader(
      `${base}workflow:\n  change:\n    states: [proposed, closed]\n`,
    );
    expect(l.canonicalizeRelation("change", "change", "superseded_by")).to.be
      .null;
  });

  it("keeps an explicit declaration working alongside the implicit one", () => {
    const l = loader(
      `${base}relations:\n  requirement:\n    requirement:\n      supersedes:\n        reverse: superseded_by\n`,
    );
    expect(l.isRelationAllowed("requirement", "requirement", "supersedes")).to
      .be.true;
    expect(l.isRelationType("supersedes")).to.be.true;
  });
});
