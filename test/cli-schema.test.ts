/**
 * Tests for the `schema` capability dump: it describes the registered command
 * tree, and it cannot drift from the CLI because it is built from that tree.
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "chai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(__dirname, "..", "src", "cli.js");

interface OptionDescription {
  flags: string;
  long: string | null;
  short: string | null;
  description: string;
  takesValue: boolean;
  required: boolean;
  choices: string[] | null;
  default: unknown;
}

interface CommandDescription {
  name: string;
  path: string[];
  description: string;
  arguments: { name: string; required: boolean; variadic: boolean }[];
  options: OptionDescription[];
  acceptsJson: boolean;
  commands: CommandDescription[];
}

interface SchemaDocument {
  name: string;
  version: string;
  description: string;
  exitCodes: Record<string, string>;
  commands: CommandDescription[];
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

function schema(): SchemaDocument {
  const res = run(["schema"]);
  expect(res.status, res.stderr).to.equal(0);
  return JSON.parse(res.stdout) as SchemaDocument;
}

/** Flatten the nested command tree into every node. */
function flatten(commands: CommandDescription[]): CommandDescription[] {
  return commands.flatMap((command) => [command, ...flatten(command.commands)]);
}

describe("schema command", () => {
  it("emits one JSON document carrying the version and exit-code vocabulary", () => {
    const doc = schema();
    expect(doc.name).to.equal("antora-tracer");
    expect(doc.version).to.match(/^\d+\.\d+\.\d+/);
    expect(doc.exitCodes).to.have.keys(["0", "1", "2"]);
    expect(doc.exitCodes["0"]).to.equal("success");
  });

  it("--json output is identical to the default", () => {
    const plain = run(["schema"]);
    const withFlag = run(["schema", "--json"]);
    expect(withFlag.status, withFlag.stderr).to.equal(0);
    expect(withFlag.stdout).to.equal(plain.stdout);
  });

  it("lists every registered command, including nested ones", () => {
    const doc = schema();
    const names = flatten(doc.commands).map((c) => c.path.join(" "));
    // Spot-check a top-level, a nested pair, and a compound path.
    for (const expected of [
      "process",
      "validate",
      "schema",
      "preset show",
      "preset init",
      "query reverse",
      "query by-role",
      "export neo4j",
    ]) {
      expect(names, expected).to.include(expected);
    }
  });

  it("excludes the synthetic help command", () => {
    const names = flatten(schema().commands).map((c) => c.name);
    expect(names).to.not.include("help");
  });

  it("records positional arguments with their required-ness", () => {
    const doc = schema();
    const roleGuidance = flatten(doc.commands).find(
      (c) => c.path.join(" ") === "role-guidance",
    );
    expect(roleGuidance, "role-guidance present").to.exist;
    expect(roleGuidance?.arguments).to.deep.include({
      name: "role",
      required: true,
      variadic: false,
    });
  });

  it("distinguishes a value-taking option from a boolean flag", () => {
    const doc = schema();
    const process = flatten(doc.commands).find((c) => c.name === "process");
    const input = process?.options.find((o) => o.long === "--input");
    const json = process?.options.find((o) => o.long === "--json");
    expect(input?.takesValue, "--input takes a value").to.equal(true);
    expect(json?.takesValue, "--json is a flag").to.equal(false);
  });

  it("lists the fixed choices of a constrained option", () => {
    const doc = schema();
    const matrix = flatten(doc.commands).find((c) => c.name === "matrix");
    const format = matrix?.options.find((o) => o.long === "--format");
    expect(format?.choices).to.deep.equal(["csv", "html", "json"]);
  });

  it("records which commands accept --json", () => {
    const doc = schema();
    const accepts = flatten(doc.commands).filter((c) => c.acceptsJson);
    const names = accepts.map((c) => c.name);
    for (const expected of [
      "query",
      "lint",
      "validate",
      "role-guidance",
      "schema",
    ]) {
      expect(names, expected).to.include(expected);
    }
    // A command without a --json option is not marked.
    const siteGraph = flatten(doc.commands).find(
      (c) => c.name === "site-graph",
    );
    expect(siteGraph?.acceptsJson).to.equal(false);
  });

  it("acceptsJson matches the command's own --help", function () {
    // One CLI spawn per command; the default 2s is too tight for the whole tree.
    this.timeout(30_000);
    const doc = schema();
    for (const command of flatten(doc.commands)) {
      // Nested commands are reachable through their parent path.
      const res = run([...command.path, "--help"]);
      if (res.status !== 0) continue;
      const helpMentionsJson = res.stdout.includes("--json");
      expect(
        command.acceptsJson,
        `${command.path.join(" ")}: acceptsJson vs help`,
      ).to.equal(helpMentionsJson);
    }
  });
});
