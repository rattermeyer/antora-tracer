/**
 * `tracer:embed[ID]` — render an item defined elsewhere as a read-only block
 * (openspec change `embed-item-macro`).
 *
 * The load-bearing property is the anchor: the definition keeps `id="ID"`, the
 * copy carries none, so a page never renders the same ID twice. Tests assert on
 * the rendered HTML, because that is where "zero or one `id`" is observable.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type asciidoctorFactory from "@asciidoctor/core";
import { expect } from "chai";
import { AntoraTraceabilityExtension } from "../src/antora-extension.js";

const asciidoctor = createRequire(import.meta.url)(
  "@asciidoctor/core",
) as () => asciidoctorFactory.Asciidoctor;

interface MockFile {
  src: {
    path: string;
    module: string;
    component: string;
    version: string;
  };
  contents: Buffer;
}

interface LogEntry {
  level: string;
  message: string;
}

function file(path: string, content: string, version = "1.0"): MockFile {
  return {
    src: {
      path: `modules/ROOT/pages/${path}`,
      module: "ROOT",
      component: "test",
      version,
    },
    contents: Buffer.from(content),
  };
}

/** Run the extension's contentClassified over a page set; return logs + pages. */
async function process(
  pages: MockFile[],
  tmp: string,
): Promise<{ logs: LogEntry[] }> {
  const logs: LogEntry[] = [];
  const events: Record<string, (...args: unknown[]) => void> = {};
  const ctx = {
    getLogger: () => ({
      info: (m: string) => logs.push({ level: "info", message: m }),
      warn: (m: string) => logs.push({ level: "warn", message: m }),
      error: (m: string) => logs.push({ level: "error", message: m }),
      debug: (m: string) => logs.push({ level: "debug", message: m }),
    }),
    on: (e: string, h: (...args: unknown[]) => void) => {
      events[e] = h;
    },
    playbook: { output: { dir: tmp }, extensions: [] },
  };

  const ext = new AntoraTraceabilityExtension(
    ctx as unknown as ConstructorParameters<
      typeof AntoraTraceabilityExtension
    >[0],
  );
  await new Promise((r) => setImmediate(r));

  events.contentClassified({
    contentCatalog: {
      findBy: ({ family }: { family: string }) =>
        family === "page" ? pages : [],
      getComponentVersion: () => ({ asciidoc: { attributes: {} } }),
    },
    playbook: { output: { dir: tmp }, urls: {} },
  });
  return { logs };
}

const render = (f: MockFile) =>
  String(
    asciidoctor().convert(f.contents.toString("utf8"), { header_footer: false }),
  );

const countId = (html: string, id: string) =>
  (html.match(new RegExp(`id="${id}"`, "g")) ?? []).length;

const DEF = `[#ARC-005, item, role=design, status="draft", title="Zero overhead"]\n--\nReused body.\n--\n`;

describe("tracer:embed[]", () => {
  let tmp: string;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "embed-"));
  });
  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true });
  });

  it("renders the item's title and body on the embedding page", async () => {
    const pages = [
      file("def.adoc", `= Def\n\n${DEF}`),
      file("use.adoc", "= Use\n\ntracer:embed[ARC-005]\n"),
    ];
    await process(pages, tmp);

    const html = render(pages[1]);
    expect(html).to.include("Zero overhead");
    expect(html).to.include("Reused body.");
  });

  it("carries the status class on the copy", async () => {
    const pages = [
      file("def.adoc", `= Def\n\n${DEF}`),
      file("use.adoc", "= Use\n\ntracer:embed[ARC-005]\n"),
    ];
    await process(pages, tmp);

    expect(render(pages[1])).to.include("tracer-status-draft");
  });

  it("carries the tracer class on the copy", async () => {
    const pages = [
      file("def.adoc", `= Def\n\n${DEF}`),
      file("use.adoc", "= Use\n\ntracer:embed[ARC-005]\n"),
    ];
    await process(pages, tmp);

    const blockClass = /class="(openblock[^"]*)"/.exec(render(pages[1]))?.[1];
    expect(blockClass).to.equal("openblock design tracer tracer-status-draft");
  });

  it("emits id=ID only on the definition, never on the copy", async () => {
    const defOnly = [file("def.adoc", `= Def\n\n${DEF}`)];
    await process(defOnly, tmp);
    expect(countId(render(defOnly[0]), "ARC-005")).to.equal(1);

    const embedOnly = [
      file("def.adoc", `= Def\n\n${DEF}`),
      file("use.adoc", "= Use\n\ntracer:embed[ARC-005]\n"),
    ];
    await process(embedOnly, tmp);
    expect(countId(render(embedOnly[1]), "ARC-005")).to.equal(0);
  });

  it("resolves the traceability: alias identically", async () => {
    const pages = [
      file("def.adoc", `= Def\n\n${DEF}`),
      file("use.adoc", "= Use\n\ntraceability:embed[ARC-005]\n"),
    ];
    await process(pages, tmp);
    expect(render(pages[1])).to.include("Reused body.");
    expect(countId(render(pages[1]), "ARC-005")).to.equal(0);
  });

  it("leaves an unknown ID literal and warns", async () => {
    const pages = [file("use.adoc", "= Use\n\ntracer:embed[NO-SUCH-ID]\n")];
    const { logs } = await process(pages, tmp);

    expect(pages[0].contents.toString("utf8")).to.include(
      "tracer:embed[NO-SUCH-ID]",
    );
    expect(
      logs.some((l) => l.level === "warn" && l.message.includes("NO-SUCH-ID")),
    ).to.be.true;
  });

  it("does not expand a macro shown inside a code fence", async () => {
    const pages = [
      file("def.adoc", `= Def\n\n${DEF}`),
      file(
        "doc.adoc",
        "= D\n\n[source,asciidoc]\n----\ntracer:embed[ARC-005]\n----\n",
      ),
    ];
    await process(pages, tmp);
    expect(pages[1].contents.toString("utf8")).to.include(
      "tracer:embed[ARC-005]",
    );
  });

  it("terminates on a self-embed without looping", async () => {
    const pages = [
      file(
        "self.adoc",
        '= S\n\n[#SELF-1, item, role=design, title="Self"]\n--\nbody\ntracer:embed[SELF-1]\n--\n',
      ),
    ];
    const { logs } = await process(pages, tmp);
    expect(pages[0].contents.toString("utf8")).to.include(
      "tracer:embed[SELF-1]",
    );
    expect(logs.some((l) => /recurse|repeats/i.test(l.message))).to.be.true;
  });

  it("does not embed an item from another component version", async () => {
    const pages = [
      file("def.adoc", `= Def\n\n${DEF}`, "1.0"),
      file("use.adoc", "= Use\n\ntracer:embed[ARC-005]\n", "2.0"),
    ];
    const { logs } = await process(pages, tmp);
    expect(pages[1].contents.toString("utf8")).to.include(
      "tracer:embed[ARC-005]",
    );
    expect(logs.some((l) => l.message.includes("not found"))).to.be.true;
  });

  it("expands the item's relationship macro on the copy, once", async () => {
    const pages = [
      file(
        "def.adoc",
        '= Def\n\n[#ARC-005, item, role=design, title="T"]\n--\nBody.\ntraceability:links[]\n--\n',
      ),
      file("use.adoc", "= Use\n\ntracer:embed[ARC-005]\n"),
    ];
    await process(pages, tmp);
    expect(pages[1].contents.toString("utf8")).to.not.include(
      "traceability:links[]",
    );
  });

  it("strips inline relationship macros from the copy exactly once", async () => {
    const pages = [
      file(
        "def.adoc",
        '= Def\n\n[#ARC-005, item, role=design, title="T"]\n--\nBody.\naddresses:REQ-1[]\n--\n',
      ),
      file("use.adoc", "= Use\n\ntracer:embed[ARC-005]\n"),
    ];
    await process(pages, tmp);
    expect(pages[1].contents.toString("utf8")).to.not.include(
      "addresses:REQ-1[]",
    );
  });
});
