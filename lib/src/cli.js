#!/usr/bin/env node
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync, } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import chalk from "chalk";
import { CommanderError, Option, program } from "commander";
import { config } from "dotenv";
import { dump as yamlDump } from "js-yaml";
import { asCliError, CliError, EXIT_CODE_MEANINGS, fail, wantsJson, } from "./CliError.js";
import { describeCommandTree } from "./CliSchema.js";
import { completionShells, generateCompletionScript, } from "./Completion.js";
import { resolveIdAllocationToken } from "./config/TraceabilityConfig.js";
import { itemBlockBoundsAtLine } from "./ItemBlockBounds.js";
import { BUILT_IN_PRESETS, ConfigLoader, deserializeSnapshot, diffGraphs, diffGraphLike, diffSnapshots, harvestFilesIntoGraph, harvestIntoGraph, harvestSiteFiles, immutabilityViolations, playbookConfigPath, RequirementsTraceabilityExtension, serializeSnapshot, } from "./index.js";
import { applyLintFixes } from "./LintFix.js";
import { lintGraph } from "./LintRules.js";
import { bundledSkillNames, harnessDestination, installSkills, parseHarnessNames, selectHarnesses, } from "./SkillsInstaller.js";
import { resolveSourceFilePath } from "./SourcePath.js";
// Load a `.env` file from the working directory so `${VAR}` interpolation in
// configuration resolves without manual shell setup.
config({ quiet: true });
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const packageJsonPath = resolve(__dirname, "../../package.json");
const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"));
// Global options
program
    .name("antora-tracer")
    .description("Antora Requirements Traceability Extension - Trace requirements, designs, implementations, and tests using role-based traceability")
    .version(packageJson.version)
    .option("--config <path>", "Path to traceability configuration YAML file")
    .option("--preset <name>", "Use a built-in preset configuration: " +
    BUILT_IN_PRESETS.join(", ") +
    "\n  (default: requirements-engineering)", "requirements-engineering")
    .option("--dry-run", "Preview actions without writing files or making changes");
// Commander throws instead of exiting, so a usage error reaches the top-level
// handler and gets the same envelope as a command failure.
program.exitOverride();
// Under --json the envelope is the only thing a caller should have to parse,
// so Commander's own `error: …` line is suppressed; without the flag it keeps
// printing as before. Only Commander's stderr goes through here — command
// progress and results are unaffected.
program.configureOutput({
    writeErr: (str) => {
        if (wantsJson(process.argv))
            return;
        process.stderr.write(str);
    },
});
/** Wrap an unexpected exception as an `internal` failure (a bug, not bad input). */
function internalError(error) {
    return new CliError({
        cls: "internal",
        code: "internal-error",
        message: error instanceof Error ? error.message : String(error),
    });
}
// Helper to create the extension. `playbookPath` names the playbook the
// command is about to harvest, so the configPath its tracer extension declares
// is honoured — the same file the extension itself would load.
async function createExtension(options, playbookPath) {
    const globalOpts = program.opts();
    const mergedOptions = { ...options, ...globalOpts };
    try {
        // Precedence: an explicit --config wins; then the configPath the named
        // playbook declares (resolved against the playbook's directory, exactly as
        // the extension resolves it); then auto-discovery; then the preset.
        if (mergedOptions.config) {
            const configLoader = new ConfigLoader();
            configLoader.load(mergedOptions.config);
            return new RequirementsTraceabilityExtension(configLoader);
        }
        if (playbookPath) {
            // A playbook that cannot be built — the Antora modules are not installed
            // — falls through here; the harvest reports that failure with its own
            // message rather than a config-load error.
            const declared = await playbookConfigPath(playbookPath).catch(() => undefined);
            if (declared) {
                const configLoader = new ConfigLoader();
                configLoader.load(declared);
                return new RequirementsTraceabilityExtension(configLoader);
            }
        }
        const configLoader = new ConfigLoader();
        if (configLoader.findConfigFile()) {
            configLoader.load();
            return new RequirementsTraceabilityExtension(configLoader);
        }
        if (mergedOptions.preset) {
            return RequirementsTraceabilityExtension.createWithPreset(mergedOptions.preset);
        }
        return new RequirementsTraceabilityExtension();
    }
    catch (error) {
        throw new CliError({
            cls: "expected",
            code: "config-load-failed",
            message: `Error creating extension: ${error.message}`,
        });
    }
}
// Helper to check if dry-run mode is enabled
function isDryRun(options) {
    const globalOpts = program.opts();
    return options.dryRun || globalOpts.dryRun || false;
}
/**
 * Write a progress/status line to stderr.
 *
 * Commands whose stdout carries structured data (`matrix -f json|csv`, `seed`,
 * `site-graph`, `diff-graphs --json`, `query`) must keep stdout parseable, so
 * every human-facing progress or confirmation line goes to stderr instead.
 * stderr is not suppressed, so an interactive user still sees it.
 */
function status(message) {
    console.error(message);
}
/**
 * Request the next ID from a remote allocator.
 * Fails closed: non-2xx, network error, timeout, or malformed body throws.
 */
async function fetchNextId(endpoint, token, prefix, timeoutMs = 10_000) {
    const base = endpoint.endsWith("/") ? endpoint : `${endpoint}/`;
    const url = new URL("next-id", base);
    url.searchParams.set("prefix", prefix);
    const headers = {};
    if (token)
        headers.Authorization = `Bearer ${token}`;
    let response;
    try {
        response = await fetch(url, {
            headers,
            signal: AbortSignal.timeout(timeoutMs),
        });
    }
    catch (error) {
        throw new Error(`allocator unreachable: ${error.message}`);
    }
    if (response.status === 401 || response.status === 403) {
        throw new Error("authentication failed (check idAllocation.token)");
    }
    if (!response.ok) {
        throw new Error(`allocator returned HTTP ${response.status}`);
    }
    let body;
    try {
        body = await response.json();
    }
    catch {
        throw new Error("allocator returned invalid response (missing id)");
    }
    const id = body?.id;
    if (typeof id !== "string" || id.trim() === "") {
        throw new Error("allocator returned invalid response (missing id)");
    }
    return id;
}
function ensureDirectory(dir) {
    const fullPath = resolve(process.cwd(), dir);
    // Validate path is within project directory
    const projectRoot = process.cwd();
    const normalizedPath = resolve(fullPath);
    const normalizedProjectRoot = resolve(projectRoot);
    if (!normalizedPath.startsWith(normalizedProjectRoot + sep) &&
        normalizedPath !== normalizedProjectRoot) {
        throw new CliError({
            cls: "usage",
            code: "output-path-escapes-project",
            message: `Error: Output path escapes project directory: ${dir}`,
            context: { path: dir },
        });
    }
    if (!existsSync(fullPath)) {
        mkdirSync(fullPath, { recursive: true });
    }
}
/**
 * Collect AsciiDoc files from a path (file or directory).
 * Returns array of { path, content } for use with processFiles().
 */
function collectAdocFiles(inputPath) {
    const resolvedPath = resolve(process.cwd(), inputPath);
    // Input paths are explicit read targets and may be outside the working
    // directory. Output paths remain restricted by ensureDirectory().
    if (!existsSync(resolvedPath)) {
        throw new CliError({
            cls: "expected",
            code: "input-not-found",
            message: `Error: Input not found: ${inputPath}`,
            context: { path: inputPath },
        });
    }
    const stat = statSync(resolvedPath);
    if (stat.isDirectory()) {
        // Prune generated/vendored trees during traversal: enumerating first
        // and filtering after still walks them (a default-directory scan of
        // this repo takes >30s in readdirSync-recursion vs ~15ms pruned).
        // Whole-name segment match, so a file like build-tools.adoc is never
        // skipped; scanning one of these directories directly is unaffected.
        const SKIP_DIRS = new Set([
            "node_modules",
            "build",
            "public",
            ".git",
            ".pnpm-store",
        ]);
        const files = [];
        const walk = (dir, rel) => {
            for (const entry of readdirSync(dir, { withFileTypes: true })) {
                if (entry.isDirectory()) {
                    if (SKIP_DIRS.has(entry.name))
                        continue;
                    walk(join(dir, entry.name), join(rel, entry.name));
                }
                else if (entry.isFile() && entry.name.endsWith(".adoc")) {
                    files.push({
                        path: join(rel, entry.name),
                        content: readFileSync(join(dir, entry.name), "utf8"),
                    });
                }
            }
        };
        walk(resolvedPath, "");
        return files;
    }
    // Single file
    return [
        {
            path: inputPath,
            content: readFileSync(resolvedPath, "utf8"),
        },
    ];
}
/**
 * Extract an item's full block (header line through the closing delimiter)
 * given the file content and the item's 1-indexed source line.
 *
 * Delegates to the shared `ItemBlockBounds` accessor, so the CLI locates blocks
 * by the same grammar as the parser and the extension.
 */
function extractItemBlock(content, sourceLine) {
    if (sourceLine === undefined)
        return null;
    const bounds = itemBlockBoundsAtLine(content, sourceLine);
    if (!bounds)
        return null;
    return {
        block: bounds.blockText,
        startLine: bounds.startLine,
        endLine: bounds.endLine,
    };
}
/**
 * Prompt the user for a single line of input.
 */
function promptLine(question) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    return new Promise((resolveAnswer) => {
        rl.question(question, (answer) => {
            rl.close();
            resolveAnswer(answer.trim());
        });
    });
}
/**
 * Format an array of rows as an aligned plain-text table.
 * An empty rows array renders the header only.
 */
function formatTable(header, rows) {
    const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)));
    const render = (cells) => cells
        .map((c, i) => (c ?? "").padEnd(widths[i] ?? 0))
        .join("  ")
        .trimEnd();
    return [render(header), ...rows.map(render)].join("\n");
}
program
    .command("process")
    .description("Process AsciiDoc files for requirements traceability")
    .option("-i, --input <path>", "Input file or directory (required)")
    .option("-o, --output <path>", "Output directory for generated files", "./output")
    .addOption(new Option("-f, --format <format>", "Output format: html, csv, or json")
    .choices(["html", "csv", "json"])
    .default("html"))
    .option("--json", "Output machine-readable JSON (alias for -f json)")
    .action(async (options) => {
    status(chalk.blue("Processing requirements traceability..."));
    if (!options.input) {
        throw new CliError({
            cls: "usage",
            code: "input-required",
            message: "Error: Input file or directory is required",
        });
    }
    // `--json` names the format unambiguously, so it wins over `-f`.
    const format = options.json ? "json" : options.format;
    const extension = await createExtension(options);
    try {
        const adocFiles = collectAdocFiles(options.input);
        // Show progress indicator
        if (adocFiles.length > 1) {
            console.log(chalk.cyan(`Found ${adocFiles.length} AsciiDoc files to process...`));
        }
        const result = extension.processFiles(adocFiles);
        console.log(chalk.green(`Processed ${adocFiles.length} file(s): ${result.result.items.length} items, ${result.result.relationships.length} relationships`));
        console.log(chalk.green(`Processed ${adocFiles.length} file(s): ${result.result.items.length} items, ${result.result.relationships.length} relationships`));
        let output;
        if (format === "json") {
            output = JSON.stringify({
                items: result.result.items,
                relationships: result.result.relationships,
                statistics: extension.graph.getRoleStatistics(),
            }, null, 2);
        }
        else if (format === "csv") {
            const lines = ["id,role,title"];
            for (const item of result.result.items) {
                const escapedTitle = item.title.includes(",")
                    ? `"${item.title}"`
                    : item.title;
                lines.push([item.id, item.role, escapedTitle].join(","));
            }
            output = lines.join("\n");
        }
        else {
            output =
                "<!DOCTYPE html><html><head><title>Traceability Report</title></head><body><h1>Traceability Report</h1>";
            output += `<p>Items: ${result.result.items.length}, Relationships: ${result.result.relationships.length}</p><h2>Items</h2><table border="1"><tr><th>ID</th><th>Role</th><th>Title</th></tr>`;
            for (const item of result.result.items) {
                output += `<tr><td>${item.id}</td><td>${item.role}</td><td>${item.title}</td></tr>`;
            }
            output += "</table></body></html>";
        }
        if (isDryRun(options)) {
            console.log(chalk.yellow(`[DRY RUN] Would write output to: ${resolve(options.output, `traceability.${format}`)}`));
        }
        else {
            ensureDirectory(options.output);
            const outputPath = resolve(options.output, `traceability.${format}`);
            const stream = createWriteStream(outputPath);
            stream.write(output);
            stream.end();
            console.log(chalk.green(`Output written to: ${outputPath}`));
        }
    }
    catch (error) {
        throw asCliError(error);
    }
});
program
    .command("matrix")
    .description("Generate traceability matrices from processed items")
    .argument("[playbook]", "Antora playbook to harvest (all components/repos)")
    .option("-i, --input <path>", "Input file or directory to process first")
    .option("-t, --type <type>", "Matrix type or name (uses configuration from preset/config)")
    .addOption(new Option("-f, --format <format>", "Output format: csv, html, or json")
    .choices(["csv", "html", "json"])
    .default("csv"))
    .option("-o, --output <path>", "Output file path (defaults to stdout)")
    .option("--templates <path>", "Custom templates directory")
    .option("--json", "Output machine-readable JSON (alias for -f json)")
    .action(async (playbook, options) => {
    status(chalk.blue("Generating traceability matrix..."));
    if (options.input && playbook) {
        throw new CliError({
            cls: "usage",
            code: "conflicting-sources",
            message: "Error: Use either -i <dir> or a playbook, not both",
        });
    }
    // `--json` names the format unambiguously, so it wins over `-f`.
    const format = options.json ? "json" : options.format;
    const extension = await createExtension(options, playbook);
    try {
        let output;
        if (options.input) {
            const adocFiles = collectAdocFiles(options.input);
            extension.processFiles(adocFiles);
        }
        else if (playbook) {
            await harvestIntoGraph(extension, playbook);
        }
        if (!extension.graph.size()) {
            throw new CliError({
                cls: "expected",
                code: "empty-graph",
                message: "Error: No data in graph. Use -i <dir> or a playbook, or process files first",
            });
        }
        const matrixName = options.type || "default";
        const { MatrixGenerator } = await import("./MatrixGenerator.js");
        const generator = new MatrixGenerator(extension.graph, extension.configLoader, {
            templateDir: options.templates,
        });
        const matrix = generator.generateMatrix(matrixName);
        if (format === "html") {
            output = generator.exportToHTML(matrix);
        }
        else if (format === "json") {
            output = JSON.stringify(matrix, null, 2);
        }
        else {
            output = generator.exportToCSV(matrix);
        }
        if (options.output) {
            if (isDryRun(options)) {
                status(chalk.yellow(`[DRY RUN] Would write matrix to: ${options.output}`));
            }
            else {
                ensureDirectory(dirname(options.output));
                const stream = createWriteStream(options.output);
                stream.write(output);
                stream.end();
                status(chalk.green(`Matrix written to: ${options.output}`));
            }
        }
        else {
            if (!isDryRun(options)) {
                console.log(output);
            }
            else {
                status(chalk.yellow("[DRY RUN] Would output matrix to stdout"));
            }
        }
    }
    catch (error) {
        throw asCliError(error);
    }
});
program
    .command("validate")
    .description("Validate requirements traceability (checks for orphaned items, missing coverage)")
    .argument("[playbook]", "Antora playbook to harvest (all components/repos)")
    .option("-i, --input <path>", "Input file or directory to validate")
    .option("--json", "Output findings as a JSON document")
    .action(async (playbook, options) => {
    status(chalk.blue("Validating requirements traceability..."));
    if (options.input && playbook) {
        throw new CliError({
            cls: "usage",
            code: "conflicting-sources",
            message: "Error: Use either -i <dir> or a playbook, not both",
        });
    }
    if (!options.input && !playbook) {
        throw new CliError({
            cls: "usage",
            code: "source-required",
            message: "Error: Provide -i <dir> or a playbook path",
        });
    }
    const extension = await createExtension(options, playbook);
    try {
        let parserErrors;
        // Parser warnings describe defects the graph cannot represent — a header
        // that never became an item, a fence that swallowed the rest of a file.
        // Both input modes surface them; the graph only reports what it saw.
        let parserWarnings;
        if (options.input) {
            const parsed = extension.processFiles(collectAdocFiles(options.input)).result;
            parserErrors = parsed.errors.map((e) => e.message);
            parserWarnings = parsed.warnings;
        }
        else {
            const harvested = await harvestIntoGraph(extension, playbook);
            parserErrors = harvested.errors.map((e) => e.message);
            parserWarnings = harvested.warnings;
            // A playbook that resolves no reference yields an empty graph
            // silently — INFO log, exit 0 — which would look like a pass.
            // Harvesting is the command's whole input here, so no items is a
            // failure of the command, not a clean graph.
            if (extension.getAllItems().length === 0) {
                throw new CliError({
                    cls: "expected",
                    code: "no-items-harvested",
                    message: `Error: No items harvested from playbook: ${playbook}. ` +
                        "Check that its content sources resolve to a git repository with commits.",
                    context: { playbook },
                });
            }
        }
        const validation = extension.graph.validate();
        // Parser errors (duplicate IDs within one file) are diagnostics too;
        // the graph reports cross-file duplicates, the parser reports
        // same-file ones. Both are errors that fail the command.
        const allErrors = [...parserErrors, ...validation.errors];
        // Parser warnings are non-fatal: they name a defect that lost content,
        // not one that makes the graph illegal.
        const warnings = [...parserWarnings, ...validation.warnings];
        if (options.json) {
            // A finding is a result, not an envelope failure: it goes to stdout,
            // and its presence (errors) is what sets the exit code.
            console.log(JSON.stringify({
                errors: allErrors,
                warnings: warnings.map((w) => ({
                    message: w.message,
                    file: w.file,
                    line: w.line,
                })),
                itemCount: extension.getAllItems().length,
                relationshipCount: extension.getAllRelationships().length,
            }, null, 2));
            process.exit(allErrors.length > 0 ? 1 : 0);
        }
        if (allErrors.length > 0) {
            console.log(chalk.red(`Validation Errors (${allErrors.length}):`));
            for (const error of allErrors) {
                console.log(chalk.red(`  - ${error}`));
            }
            process.exit(1);
        }
        else {
            console.log(chalk.green("No validation errors found"));
        }
        if (warnings.length > 0) {
            console.log(chalk.yellow(`Warnings (${warnings.length}):`));
            for (const warning of warnings) {
                const loc = warning.file
                    ? ` (${warning.file}${warning.line !== undefined ? `:${warning.line}` : ""})`
                    : "";
                console.log(chalk.yellow(`  - ${warning.message}${loc}`));
            }
        }
        console.log(chalk.green(`Summary: ${extension.getAllItems().length} items, ${extension.getAllRelationships().length} relationships`));
    }
    catch (error) {
        throw asCliError(error);
    }
});
const presetProgram = program
    .command("preset")
    .description("Manage traceability presets - list, show details, or initialize config from preset");
presetProgram
    .command("list")
    .description("List available built-in presets")
    .action(() => {
    status(chalk.blue("Available Presets:"));
    console.log("");
    const configLoader = new ConfigLoader();
    const presets = configLoader.listPresets();
    if (presets.length === 0) {
        console.log(chalk.yellow("No presets found"));
        process.exit(0);
    }
    for (const preset of presets) {
        console.log(chalk.green(`${preset.name}`));
        console.log(`  ${preset.description || "No description"}`);
        console.log(`  v${preset.version}`);
        console.log("");
    }
    console.log(chalk.cyan("Usage: antora-tracer process --preset <name> -i <file>"));
    console.log(chalk.cyan("       antora-tracer preset show <name>"));
    console.log(chalk.cyan("       antora-tracer preset init <name>"));
});
presetProgram
    .command("show")
    .description("Show details of a preset")
    .arguments("<name>")
    .action((name) => {
    status(chalk.blue(`Preset: ${name}`));
    console.log("");
    try {
        const configLoader = new ConfigLoader();
        const preset = configLoader.loadPreset(name);
        console.log(chalk.green("Metadata:"));
        console.log(`  Name: ${preset.name}`);
        console.log(`  Description: ${preset.description || "N/A"}`);
        console.log(`  Version: ${preset.version}`);
        console.log(`  Author: ${preset.author || "N/A"}`);
        if (preset.tags && preset.tags.length > 0) {
            console.log(`  Tags: ${preset.tags.join(", ")}`);
        }
        console.log("");
        console.log(chalk.green("Configuration:"));
        console.log(`  Roles: ${preset.traceability.roles.join(", ")}`);
        console.log("");
        console.log(chalk.green("Relations:"));
        const relations = preset.traceability.relations || {};
        for (const [sourceRole, targets] of Object.entries(relations)) {
            console.log(`  ${sourceRole}:`);
            for (const [targetRole, typeMap] of Object.entries(targets)) {
                console.log(`    -> ${targetRole}: [${Object.keys(typeMap).join(", ")}]`);
            }
        }
        console.log("");
        if (preset.traceability.matrices &&
            preset.traceability.matrices.length > 0) {
            console.log(chalk.green("Matrices:"));
            for (const matrix of preset.traceability.matrices) {
                console.log(`  - ${matrix.name}: ${matrix.rows} -> [${matrix.columns.join(", ")}]`);
            }
            console.log("");
        }
        if (preset.neo4j?.queries && preset.neo4j.queries.length > 0) {
            console.log(chalk.green("Neo4j Queries:"));
            for (const query of preset.neo4j.queries) {
                console.log(`  - ${query.name}: ${query.description}`);
            }
            console.log("");
        }
        if (preset.documentation) {
            console.log(chalk.green("Documentation:"));
            console.log(preset.documentation.description);
            console.log("");
        }
        if (preset.documentation?.examples) {
            console.log(chalk.green("Examples:"));
            for (const example of preset.documentation.examples) {
                console.log(example);
            }
            console.log("");
        }
    }
    catch (_error) {
        throw new CliError({
            cls: "expected",
            code: "preset-not-found",
            message: `Error: Preset '${name}' not found. Available presets: ${BUILT_IN_PRESETS.join(", ")}`,
            context: { preset: name },
        });
    }
});
presetProgram
    .command("init")
    .description("Initialize a traceability configuration from a preset")
    .arguments("<name>")
    .option("-o, --output <path>", "Output directory for config file", ".")
    .action((name, options) => {
    status(chalk.blue(`Initializing from preset: ${name}`));
    try {
        const configLoader = new ConfigLoader();
        const preset = configLoader.loadPreset(name);
        if (isDryRun(options)) {
            console.log(chalk.yellow("[DRY RUN] Would initialize from preset:"));
            console.log(chalk.yellow(`  Preset: ${name}`));
            console.log(chalk.yellow(`  Output directory: ${options.output || "."}`));
            console.log(chalk.yellow("  Files would be created:"));
            console.log(chalk.yellow(`    - traceability.yml`));
            console.log(chalk.yellow(`    - requirements.adoc`));
        }
        else {
            ensureDirectory(options.output);
            const configPath = resolve(process.cwd(), options.output, "traceability.yml");
            const configContent = `# Traceability Configuration
# Generated from preset: ${preset.name}
# Version: ${preset.version}
# ${preset.description || ""}

# Roles define the types of traceable items in your project
roles:
${preset.traceability.roles.map((r) => `  - ${r}`).join("\n")}

# Relations define which relationship types are allowed between roles
# Format: sourceRole -> targetRole -> [relationTypes]
relations:
${Object.entries(preset.traceability.relations || {})
                .map(([source, targets]) => {
                const targetsObj = targets;
                return `  ${source}:
${Object.entries(targetsObj)
                    .map(([target, types]) => {
                    return `    ${target}: [${types.join(", ")}]`;
                })
                    .join("\n")}`;
            })
                .join("\n")}

# Matrices define which traceability matrices to generate
matrices:
${(preset.traceability.matrices || [])
                .map((matrix) => {
                return `  - name: ${matrix.name}
    description: "${matrix.description || ""}"
    rows: ${matrix.rows}
    columns: [${matrix.columns.join(", ")}]`;
            })
                .join("\n")}
`;
            writeFileSync(configPath, configContent);
            console.log(chalk.green(`Configuration written to: ${configPath}`));
            const samplePath = resolve(process.cwd(), options.output, "requirements.adoc");
            const sampleContent = `= Requirements Example

This file demonstrates the traceability syntax.

== Requirements

[item, id=REQ-001, role=requirement, title="User Authentication"]
====
The system shall authenticate users via secure credentials.

The authentication mechanism must support:
- Username/password
- Multi-factor authentication
- Session management
====

[item, id=REQ-002, role=requirement, title="Password Reset"]
====
The system shall allow users to reset their password.

Password reset must:
- Send email with secure link
- Expire after 24 hours
- Require current password confirmation
====

== Design

[item, id=DES-001, role=design, title="Authentication Service"]
====
JWT-based authentication service.

addresses:REQ-001[]
====

== Implementation

[item, id=IMP-001, role=implementation, title="AuthService Class"]
====
TypeScript implementation of authentication.

implements:DES-001[]
====

== Tests

[item, id=TEST-001, role=test, title="Authentication Tests"]
====
Unit and integration tests.

verifies:REQ-001[]
tests:IMP-001[]
====
`;
            writeFileSync(samplePath, sampleContent);
            console.log(chalk.green(`Sample file written to: ${samplePath}`));
            console.log("");
            console.log(chalk.cyan("Next steps:"));
            console.log(chalk.cyan(`  1. Process: antora-tracer process -i ${samplePath} --config traceability.yml`));
            console.log(chalk.cyan(`  2. Generate matrix: antora-tracer matrix --config traceability.yml -o matrix.html -f html`));
            console.log(chalk.cyan(`  3. Validate: antora-tracer validate -i ${samplePath} --config traceability.yml`));
        }
    }
    catch (_error) {
        throw new CliError({
            cls: "expected",
            code: "preset-not-found",
            message: `Error: Preset '${name}' not found. Available presets: ${BUILT_IN_PRESETS.join(", ")}`,
            context: { preset: name },
        });
    }
});
// Config validation command
const configProgram = program.command("config");
configProgram
    .command("validate")
    .description("Validate traceability configuration file")
    .option("-c, --config <path>", "Path to config file (default: auto-discovered)")
    .action(async (options) => {
    status(chalk.blue("Validating traceability configuration..."));
    try {
        const configLoader = new ConfigLoader();
        const configPath = options.config || configLoader.getConfigPath();
        if (!configPath) {
            throw new CliError({
                cls: "expected",
                code: "config-not-found",
                message: "Error: No configuration file found. Try: antora-tracer config validate --config traceability.yml",
            });
        }
        const config = configLoader.load(configPath);
        console.log(chalk.green("✓ Configuration is valid"));
        console.log("");
        console.log(chalk.cyan("Configuration Summary:"));
        console.log(chalk.cyan(`  Name: ${config.metadata?.name || "unnamed"}`));
        console.log(chalk.cyan(`  Roles: ${config.roles.length}`));
        if (config.roles.length > 0) {
            console.log(chalk.cyan(`    ${config.roles.join(", ")}`));
        }
        console.log(chalk.cyan(`  Matrices: ${config.matrices?.length || 0}`));
        if (config.matrices && config.matrices.length > 0) {
            console.log(chalk.cyan(`    ${config.matrices.map((m) => m.name).join(", ")}`));
        }
        console.log(chalk.cyan(`  Relations: ${Object.keys(config.relations || {}).length} source roles`));
    }
    catch (error) {
        throw new CliError({
            cls: "expected",
            code: "config-invalid",
            message: `Configuration validation failed: ${error.message}`,
        });
    }
});
const exportProgram = program.command("export");
exportProgram
    .command("neo4j")
    .description("Export traceability data to Neo4j graph database format")
    .argument("[playbook]", "Antora playbook to harvest (all components/repos)")
    .option("-i, --input <path>", "Input file or directory to process first")
    .option("-o, --output <path>", "Output directory for Neo4j import files", "./neo4j")
    .addOption(new Option("-f, --format <format>", "Export format: csv or cypher")
    .choices(["csv", "cypher"])
    .default("csv"))
    .option("--json", "Output the export result as a JSON object")
    .action(async (playbook, options) => {
    status(chalk.blue("Exporting to Neo4j..."));
    const extension = await createExtension(options, playbook);
    try {
        if (options.input) {
            const adocFiles = collectAdocFiles(options.input);
            extension.processFiles(adocFiles);
        }
        else if (playbook) {
            await harvestIntoGraph(extension, playbook);
        }
        else {
            throw new CliError({
                cls: "usage",
                code: "source-required",
                message: "Error: Provide -i <dir> or a playbook path",
            });
        }
        if (options.json) {
            // A rehearsal is still machine-readable: report the plan, not counts or
            // paths that would not exist yet.
            if (isDryRun(options)) {
                console.log(JSON.stringify({
                    format: options.format,
                    outputDir: resolve(process.cwd(), options.output),
                    dryRun: true,
                }, null, 2));
                return;
            }
            ensureDirectory(options.output);
            const outputDir = resolve(process.cwd(), options.output);
            const { Neo4jExporter } = await import("./Neo4jExporter.js");
            const result = new Neo4jExporter(extension.graph).export({
                outputDir,
                format: options.format,
                includeContent: true,
                includeAllAttributes: true,
            });
            console.log(JSON.stringify({
                format: options.format,
                outputDir,
                nodeCount: result.nodeCount,
                relationshipCount: result.relationshipCount,
                ...(result.nodesFile ? { nodesFile: result.nodesFile } : {}),
                ...(result.relationshipsFile
                    ? { relationshipsFile: result.relationshipsFile }
                    : {}),
                ...(result.cypherFile ? { cypherFile: result.cypherFile } : {}),
            }, null, 2));
            return;
        }
        if (isDryRun(options)) {
            console.log(chalk.yellow("[DRY RUN] Would export to Neo4j"));
            console.log(chalk.yellow(`  Format: ${options.format}`));
            console.log(chalk.yellow(`  Output directory: ${resolve(process.cwd(), options.output)}`));
        }
        else {
            ensureDirectory(options.output);
            const outputDir = resolve(process.cwd(), options.output);
            const { Neo4jExporter } = await import("./Neo4jExporter.js");
            const exporter = new Neo4jExporter(extension.graph);
            const result = exporter.export({
                outputDir: outputDir,
                format: options.format,
                includeContent: true,
                includeAllAttributes: true,
            });
            console.log(chalk.green(`Exported to Neo4j ${options.format} format`));
            console.log(chalk.green(`  Nodes: ${result.nodeCount}`));
            console.log(chalk.green(`  Relationships: ${result.relationshipCount}`));
            if (result.nodesFile)
                console.log(chalk.green(`  Nodes file: ${result.nodesFile}`));
            if (result.relationshipsFile)
                console.log(chalk.green(`  Relationships file: ${result.relationshipsFile}`));
            if (result.cypherFile)
                console.log(chalk.green(`  Cypher file: ${result.cypherFile}`));
        }
    }
    catch (error) {
        throw asCliError(error);
    }
});
program
    .command("stats")
    .description("Show traceability statistics (counts by role, relationship types, coverage)")
    .argument("[playbook]", "Antora playbook to harvest (all components/repos)")
    .option("-i, --input <path>", "Input file or directory")
    .option("--json", "Output statistics as a JSON document")
    .action(async (playbook, options) => {
    status(chalk.blue("Traceability Statistics"));
    if (options.input && playbook) {
        throw new CliError({
            cls: "usage",
            code: "conflicting-sources",
            message: "Error: Use either -i <dir> or a playbook, not both",
        });
    }
    if (!options.input && !playbook) {
        throw new CliError({
            cls: "usage",
            code: "source-required",
            message: "Error: Provide -i <dir> or a playbook path",
        });
    }
    const extension = await createExtension(options, playbook);
    try {
        if (options.input) {
            const adocFiles = collectAdocFiles(options.input);
            extension.processFiles(adocFiles);
        }
        else {
            await harvestIntoGraph(extension, playbook);
        }
        const allRels = extension.graph.getAllRelationships();
        const relStats = {};
        for (const rel of allRels) {
            relStats[rel.type] = (relStats[rel.type] || 0) + 1;
        }
        if (options.json) {
            console.log(JSON.stringify({
                byRole: extension.graph.getRoleStatistics(),
                relationshipCount: allRels.length,
                byRelationshipType: relStats,
            }, null, 2));
            return;
        }
        console.log("");
        console.log(chalk.green("Items by Role:"));
        const stats = extension.graph.getRoleStatistics();
        for (const [role, count] of Object.entries(stats)) {
            console.log(`  ${role}: ${count}`);
        }
        console.log("");
        console.log(chalk.green("Relationships:"));
        console.log(`  Total: ${allRels.length}`);
        for (const [type, count] of Object.entries(relStats)) {
            console.log(`    ${type}: ${count}`);
        }
        console.log("");
        console.log(chalk.green("Coverage:"));
        const coverage = extension.graph.getRoleStatistics();
        for (const [key, value] of Object.entries(coverage)) {
            if (typeof value === "object") {
                const v = value;
                console.log(`  ${key}: ${v.total} total, ${v.covered} covered (${v.coverage.toFixed(1)}%)`);
            }
            else {
                console.log(`  ${key}: ${value}`);
            }
        }
    }
    catch (error) {
        throw asCliError(error);
    }
});
program
    .command("next-id")
    .description("Get the next available sequential ID for a given prefix")
    .requiredOption("-p, --prefix <prefix>", "ID prefix (e.g., REQ, ARC, TST)")
    .argument("[playbook]", "Antora playbook to harvest (all components/repos)")
    .option("-i, --input <path>", "Input file or directory to scan for existing IDs")
    .option("--local", "Force a local scan, ignoring any configured idAllocation")
    .option("--json", "Output the allocated ID as a JSON object")
    .action(async (playbook, options) => {
    if (options.input && playbook) {
        throw new CliError({
            cls: "usage",
            code: "conflicting-sources",
            message: "Error: Use either -i <dir> or a playbook, not both",
        });
    }
    const extension = await createExtension(options, playbook);
    const idAllocation = extension.configLoader?.getConfig()?.idAllocation;
    try {
        if (idAllocation?.endpoint && !options.local) {
            const token = resolveIdAllocationToken(idAllocation.token);
            const nextId = await fetchNextId(idAllocation.endpoint, token, options.prefix);
            console.log(options.json ? JSON.stringify({ id: nextId }) : nextId);
            return;
        }
        if (options.input) {
            const adocFiles = collectAdocFiles(options.input);
            extension.processFiles(adocFiles);
        }
        else if (playbook) {
            await harvestIntoGraph(extension, playbook);
        }
        else {
            throw new CliError({
                cls: "usage",
                code: "source-required",
                message: "Error: Provide -i <dir> or a playbook path",
            });
        }
        const nextId = extension.getNextId(options.prefix);
        console.log(options.json ? JSON.stringify({ id: nextId }) : nextId);
    }
    catch (error) {
        throw asCliError(error);
    }
});
/**
 * Serialize per-prefix maxima to the id-server `prefixes` seed format.
 */
function seedToYaml(maxima) {
    const prefixes = {};
    for (const [prefix, { start, width }] of maxima) {
        prefixes[prefix] = { start, width };
    }
    return yamlDump({ prefixes });
}
program
    .command("seed")
    .description("Export allocator seed values (next ID per prefix) for the ID allocation server")
    .argument("[playbook]", "Antora playbook to harvest (all components/repos)")
    .option("-i, --input <path>", "Input file or directory to scan")
    .option("-o, --output <path>", "Output file (defaults to stdout)")
    .option("--json", "Output the seed map as a JSON object")
    .action(async (playbook, options) => {
    const extension = await createExtension(options, playbook);
    try {
        if (options.input) {
            extension.processFiles(collectAdocFiles(options.input));
        }
        else if (playbook) {
            await harvestIntoGraph(extension, playbook);
        }
        else {
            throw new CliError({
                cls: "usage",
                code: "source-required",
                message: "Error: Provide -i <dir> or a playbook path",
            });
        }
        const maxima = extension.getPrefixMaxima();
        if (options.json) {
            const prefixes = {};
            for (const [prefix, { start, width }] of maxima) {
                prefixes[prefix] = { start, width };
            }
            console.log(JSON.stringify({ prefixes }, null, 2));
            return;
        }
        const yaml = seedToYaml(maxima);
        if (options.output) {
            writeFileSync(resolve(process.cwd(), options.output), yaml, "utf8");
            status(chalk.green(`Seed written to ${options.output}`));
        }
        else {
            console.log(yaml);
        }
    }
    catch (error) {
        throw asCliError(error);
    }
});
program
    .command("role-guidance <role>")
    .description("Resolve and report authoring guidance for a role")
    .option("--json", "Output the resolved guidance as a JSON object")
    .option("--content", "Also output the guidance page content")
    .action(async (role, options) => {
    try {
        const extension = await createExtension(options);
        const config = extension.configLoader?.getConfig();
        if (!config) {
            throw new CliError({
                cls: "internal",
                code: "configuration-not-loaded",
                message: "Error: configuration not loaded",
            });
        }
        const guidance = config.roleGuidance?.[role.toLowerCase()];
        if (!guidance) {
            throw new CliError({
                cls: "expected",
                code: "role-guidance-not-found",
                message: `No guidance for role '${role}'`,
                context: { role },
            });
        }
        if (options.json) {
            const result = {
                role: role.toLowerCase(),
                page: guidance.page,
            };
            if (guidance.idPrefix) {
                result.idPrefix = guidance.idPrefix;
            }
            if (options.content && guidance.page) {
                result.content = readFileSync(guidance.page, "utf8");
            }
            console.log(JSON.stringify(result, null, 2));
            return;
        }
        console.log(`page: ${guidance.page}`);
        if (guidance.idPrefix) {
            console.log(`idPrefix: ${guidance.idPrefix}`);
        }
        if (options.content && guidance.page) {
            console.log("");
            console.log(readFileSync(guidance.page, "utf8"));
        }
    }
    catch (error) {
        throw asCliError(error);
    }
});
// ========================================================================
// Query command
// ========================================================================
const queryProgram = program
    .command("query")
    .description("Query the traceability graph (no Antora build required)")
    .option("-i, --input <path>", "Input file or directory to scan", ".")
    .option("--playbook <path>", "Antora playbook to harvest (all components/repos)")
    .option("--json", "Output machine-readable JSON");
/**
 * The `--snapshot` declaration every `query` subcommand shares, so the flag
 * reads identically on all nine and has a single home.
 */
const SNAPSHOT_OPTION = [
    "--snapshot <path>",
    "Read a canonical site-graph snapshot",
];
/**
 * Resolve the graph a `query` subcommand reads, from exactly one source:
 * a canonical `site-graph` snapshot, an Antora playbook harvest, or local
 * input. The three are mutually exclusive; combining them exits non-zero.
 */
async function resolveQueryGraph(cmd, snapshot) {
    const queryCommand = cmd.parent;
    const { input, playbook } = queryCommand.opts();
    const explicitInput = queryCommand.getOptionValueSource("input") === "cli";
    if (snapshot && explicitInput) {
        throw new CliError({
            cls: "usage",
            code: "conflicting-sources",
            message: "Use either --input or --snapshot, not both",
        });
    }
    if (playbook && explicitInput) {
        throw new CliError({
            cls: "usage",
            code: "conflicting-sources",
            message: "Use either -i <dir> or a playbook, not both",
        });
    }
    if (playbook && snapshot) {
        throw new CliError({
            cls: "usage",
            code: "conflicting-sources",
            message: "Use either --playbook or --snapshot, not both",
        });
    }
    const extension = await createExtension({}, playbook);
    if (snapshot) {
        try {
            const data = deserializeSnapshot(readFileSync(resolve(process.cwd(), snapshot), "utf8"));
            for (const item of data.items)
                extension.graph.addItem(item);
            for (const relationship of data.relationships) {
                extension.graph.addRelationship(relationship);
            }
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            throw new CliError({
                cls: "expected",
                code: "snapshot-load-failed",
                message: `Error loading graph snapshot: ${message}`,
            });
        }
        return extension;
    }
    if (playbook) {
        await harvestIntoGraph(extension, playbook);
        return extension;
    }
    extension.processFiles(collectAdocFiles(input ?? "."));
    return extension;
}
queryProgram
    .command("reverse <id>")
    .description("List all items that reference the given ID")
    .option(...SNAPSHOT_OPTION)
    .action(async (id, _options, cmd) => {
    const { json } = cmd.parent.opts();
    const extension = await resolveQueryGraph(cmd, cmd.opts().snapshot);
    const graph = extension.graph;
    if (!graph.getItem(id)) {
        throw new CliError({
            cls: "expected",
            code: "item-not-found",
            message: `Item not found: ${id}`,
            context: { id },
        });
    }
    const rels = graph.getReverseRelationships(id);
    if (json) {
        console.log(JSON.stringify(rels.map((rel) => ({
            item: graph.getItem(rel.fromId) ?? null,
            relationship: rel,
        })), null, 2));
    }
    else {
        const rows = rels.map((rel) => {
            const item = graph.getItem(rel.fromId);
            return [
                item?.id ?? rel.fromId,
                item?.role ?? "",
                rel.type,
                rel.sourceFile ?? "",
                rel.line !== undefined ? String(rel.line) : "",
            ];
        });
        console.log(formatTable(["ID", "Role", "Relation", "File", "Line"], rows));
    }
});
queryProgram
    .command("outgoing <id>")
    .description("List all items the given ID references")
    .option(...SNAPSHOT_OPTION)
    .action(async (id, _options, cmd) => {
    const { json } = cmd.parent.opts();
    const extension = await resolveQueryGraph(cmd, cmd.opts().snapshot);
    const graph = extension.graph;
    if (!graph.getItem(id)) {
        throw new CliError({
            cls: "expected",
            code: "item-not-found",
            message: `Item not found: ${id}`,
            context: { id },
        });
    }
    const rels = graph.getRelationships(id);
    if (json) {
        console.log(JSON.stringify(rels.map((rel) => ({
            item: graph.getItem(rel.targetId) ?? null,
            relationship: rel,
        })), null, 2));
    }
    else {
        const rows = rels.map((rel) => {
            const item = graph.getItem(rel.targetId);
            return [
                item?.id ?? rel.targetId,
                item?.role ?? "",
                rel.type,
                rel.sourceFile ?? "",
                rel.line !== undefined ? String(rel.line) : "",
            ];
        });
        console.log(formatTable(["ID", "Role", "Relation", "File", "Line"], rows));
    }
});
queryProgram
    .command("siblings <id>")
    .description("List items sharing neighbors with the given ID (undirected, same relation type)")
    .option("--relation <type>", "Restrict sibling discovery to one relation type")
    .option(...SNAPSHOT_OPTION)
    .action(async (id, options, cmd) => {
    const { json } = cmd.parent.opts();
    const graph = (await resolveQueryGraph(cmd, cmd.opts().snapshot)).graph;
    if (!graph.getItem(id)) {
        throw new CliError({
            cls: "expected",
            code: "item-not-found",
            message: `Item not found: ${id}`,
            context: { id },
        });
    }
    const relation = options.relation;
    const siblings = graph.getSiblings(id, relation);
    if (json) {
        console.log(JSON.stringify(siblings.map((s) => ({
            item: graph.getItem(s.siblingId) ?? null,
            sharedTargets: s.sharedTargets,
            superseded: s.superseded,
            successorIds: s.successorIds,
        })), null, 2));
    }
    else {
        const rows = siblings.map((s) => {
            const item = graph.getItem(s.siblingId);
            const status = s.superseded
                ? `superseded by ${s.successorIds.join(", ")}`
                : "current";
            return [
                item?.id ?? s.siblingId,
                item?.role ?? "",
                item?.title ?? "",
                s.sharedTargets.join(", "),
                status,
            ];
        });
        console.log(formatTable(["ID", "Role", "Title", "Shared neighbors", "Status"], rows));
    }
});
queryProgram
    .command("by-role <role>")
    .description("List all current items of a role, in document order, optionally one document")
    .option("--document <path>", "Restrict to items whose source file matches the path")
    .option("--context", "Include a skeleton (id, title, role, line) of other-role items in the matched documents")
    .option(...SNAPSHOT_OPTION)
    .action(async (role, options, cmd) => {
    const { json } = cmd.parent.opts();
    const graph = (await resolveQueryGraph(cmd, cmd.opts().snapshot)).graph;
    // Current items of the role, in document order: sourceFile then line.
    // Document filter matches by path-segment suffix, so `--document
    // architecture` matches `explanation/architecture`.
    const document = options.document;
    const norm = (p) => p.replace(/^\.?\//, "").replace(/\.adoc$/, "");
    const items = graph
        .getCurrentItemsByRole(role)
        .filter((item) => !document || norm(item.sourceFile ?? "").endsWith(norm(document)))
        .sort((a, b) => {
        const fileCmp = (a.sourceFile ?? "").localeCompare(b.sourceFile ?? "");
        if (fileCmp !== 0)
            return fileCmp;
        return (a.sourceLine ?? 0) - (b.sourceLine ?? 0);
    });
    // Skeleton: other-role current items of the same documents, id/title only.
    const matchedFiles = new Set(items.map((i) => i.sourceFile ?? ""));
    const context = graph
        .getAllItems()
        .filter((i) => i.role !== role &&
        (i.sourceFile ?? "") !== "" &&
        matchedFiles.has(i.sourceFile ?? "") &&
        !graph.isSuperseded(i.id))
        .sort((a, b) => (a.sourceLine ?? 0) - (b.sourceLine ?? 0))
        .map((i) => ({
        id: i.id,
        title: i.title,
        role: i.role,
        sourceLine: i.sourceLine,
    }));
    if (json) {
        const output = { items };
        if (options.context)
            output.context = context;
        console.log(JSON.stringify(output, null, 2));
    }
    else {
        const rows = items.map((item) => [
            item.id,
            item.title,
            item.sourceFile ?? "",
            item.sourceLine !== undefined ? String(item.sourceLine) : "",
        ]);
        console.log(formatTable(["ID", "Title", "File", "Line"], rows));
        if (options.context) {
            console.log(`\nContext (${context.length} other-role items):`);
            for (const c of context) {
                console.log(`  ${c.id} [${c.role}] ${c.title}`);
            }
        }
    }
});
queryProgram
    .command("linked <id> <role>")
    .description("List outgoing reachable items matching a role")
    .option(...SNAPSHOT_OPTION)
    .action(async (id, role, _options, cmd) => {
    const { json } = cmd.parent.opts();
    const graph = (await resolveQueryGraph(cmd, cmd.opts().snapshot)).graph;
    if (!graph.getItem(id)) {
        throw new CliError({
            cls: "expected",
            code: "item-not-found",
            message: `Item not found: ${id}`,
            context: { id },
        });
    }
    const items = graph.getLinkedItems(id, role);
    if (json) {
        console.log(JSON.stringify(items, null, 2));
    }
    else {
        const rows = items.map((item) => [item.id, item.role, item.title]);
        console.log(formatTable(["ID", "Role", "Title"], rows));
    }
});
queryProgram
    .command("impact <id>")
    .description("List all items transitively connected to the given ID")
    .option("--distance <n>", "Limit to items within <n> hops (both directions); default: whole component")
    .option(...SNAPSHOT_OPTION)
    .action(async (id, options, cmd) => {
    const { json } = cmd.parent.opts();
    const extension = await resolveQueryGraph(cmd, cmd.opts().snapshot);
    const graph = extension.graph;
    if (!graph.getItem(id)) {
        throw new CliError({
            cls: "expected",
            code: "item-not-found",
            message: `Item not found: ${id}`,
            context: { id },
        });
    }
    const distance = options.distance !== undefined ? Number(options.distance) : undefined;
    if (distance !== undefined &&
        (!Number.isInteger(distance) || distance < 1)) {
        throw new CliError({
            cls: "usage",
            code: "invalid-distance",
            message: "--distance must be a positive integer",
        });
    }
    const ids = graph.getImpactAnalysis(id, undefined, undefined, distance);
    const items = ids
        .map((iid) => graph.getItem(iid))
        .filter((i) => i !== undefined);
    if (json) {
        console.log(JSON.stringify(items, null, 2));
    }
    else {
        const rows = items.map((item) => [item.id, item.role, item.title]);
        console.log(formatTable(["ID", "Role", "Title"], rows));
    }
});
queryProgram
    .command("isolated")
    .description("List items with no relationships")
    .option("--role <role>", "Filter by role")
    .option(...SNAPSHOT_OPTION)
    .action(async (options, cmd) => {
    const { json } = cmd.parent.opts();
    const extension = await resolveQueryGraph(cmd, cmd.opts().snapshot);
    const graph = extension.graph;
    const orphans = graph
        .getAllItems()
        .filter((item) => graph.getRelationships(item.id).length === 0 &&
        graph.getReverseRelationships(item.id).length === 0);
    const filtered = options.role
        ? orphans.filter((i) => i.role === options.role)
        : orphans;
    if (json) {
        console.log(JSON.stringify(filtered, null, 2));
    }
    else {
        const rows = filtered.map((item) => [
            item.id,
            item.role,
            item.title,
            item.sourceFile ?? "",
        ]);
        console.log(formatTable(["ID", "Role", "Title", "File"], rows));
    }
});
queryProgram
    .command("orphaned")
    .description("List superseded items with no incoming functional links")
    .option("--role <role>", "Filter by role")
    .option(...SNAPSHOT_OPTION)
    .action(async (options, cmd) => {
    const { json } = cmd.parent.opts();
    const extension = await resolveQueryGraph(cmd, cmd.opts().snapshot);
    const graph = extension.graph;
    const orphaned = graph
        .getAllItems()
        .filter((item) => graph.isOrphaned(item.id));
    const filtered = options.role
        ? orphaned.filter((i) => i.role === options.role)
        : orphaned;
    if (json) {
        console.log(JSON.stringify(filtered, null, 2));
    }
    else {
        const rows = filtered.map((item) => {
            const successors = graph.getSuccessors(item.id).map((s) => s.id);
            return [
                item.id,
                item.role,
                item.title,
                successors.join(", "),
                item.sourceFile ?? "",
            ];
        });
        console.log(formatTable(["ID", "Role", "Title", "Superseded by", "File"], rows));
    }
});
queryProgram
    .command("path <from> <to>")
    .description("Find the shortest relationship path between two items")
    .option(...SNAPSHOT_OPTION)
    .action(async (from, to, _options, cmd) => {
    const { json } = cmd.parent.opts();
    const extension = await resolveQueryGraph(cmd, cmd.opts().snapshot);
    const graph = extension.graph;
    if (!graph.getItem(from)) {
        throw new CliError({
            cls: "expected",
            code: "item-not-found",
            message: `Item not found: ${from}`,
            context: { id: from },
        });
    }
    if (!graph.getItem(to)) {
        throw new CliError({
            cls: "expected",
            code: "item-not-found",
            message: `Item not found: ${to}`,
            context: { id: to },
        });
    }
    const path = graph.findPath(from, to);
    if (path === null) {
        throw new CliError({
            cls: "expected",
            code: "path-not-found",
            message: "No path found",
            context: { from, to },
        });
    }
    const edges = [];
    for (let i = 0; i < path.length - 1; i++) {
        const rel = graph
            .getRelationships(path[i])
            .find((r) => r.targetId === path[i + 1]);
        if (rel) {
            edges.push(rel);
        }
    }
    if (json) {
        console.log(JSON.stringify(edges, null, 2));
    }
    else {
        let line = path[0];
        for (let i = 0; i < edges.length; i++) {
            line += ` --${edges[i].type}--> ${path[i + 1]}`;
        }
        console.log(line);
    }
});
const supersessionProgram = program
    .command("supersession")
    .description("Inspect supersession relationships (no Antora build required)")
    .option("-i, --input <path>", "Input file or directory to scan", ".")
    .option("--json", "Output machine-readable JSON");
supersessionProgram
    .command("check <id>")
    .description("Report successors and functional links requiring review for an item")
    .option("--impact", "Include the transitive impact radius")
    .option("--inherited", "Classify each functional link as inherited by a successor or requiring a decision")
    .action(async (id, options, cmd) => {
    const { json } = cmd.parent.opts();
    const extension = await resolveQueryGraph(cmd);
    const graph = extension.graph;
    if (!graph.getItem(id)) {
        throw new CliError({
            cls: "expected",
            code: "item-not-found",
            message: `Item not found: ${id}`,
            context: { id },
        });
    }
    const successors = graph.getSuccessors(id);
    const successorIds = successors.map((s) => s.id);
    // A functional link may store the superseded item as source or target; the
    // "other" endpoint is the item that still points at the superseded one.
    const staleRels = graph.getFunctionalLinksInvolving(id).map((rel) => {
        const other = rel.fromId === id ? rel.targetId : rel.fromId;
        return { rel, other };
    });
    const classified = options.inherited
        ? staleRels.map(({ rel, other }) => ({
            rel,
            other,
            ...graph.linkInheritance(rel, id),
        }))
        : [];
    if (json) {
        console.log(JSON.stringify({
            id,
            superseded: graph.isSuperseded(id),
            successors: successorIds,
            staleLinks: staleRels.map(({ rel, other }) => ({
                from: other,
                type: rel.type,
            })),
            inherited: options.inherited
                ? classified.map(({ rel, other, verdict, carriers }) => ({
                    from: other,
                    type: rel.type,
                    verdict,
                    carriers,
                }))
                : undefined,
            impact: options.impact ? graph.getImpactAnalysis(id) : undefined,
        }, null, 2));
    }
    else {
        console.log(chalk.bold(`Supersession check: ${id}`));
        console.log(`Superseded: ${graph.isSuperseded(id) ? "yes" : "no"}`);
        if (successors.length > 0) {
            console.log(`Successors: ${successorIds.join(", ")}`);
        }
        if (staleRels.length > 0) {
            if (options.inherited) {
                console.log(chalk.yellow("Functional links (classified by inheritance):"));
                const rows = classified.map(({ rel, other, verdict, carriers }) => {
                    const item = graph.getItem(other);
                    return [
                        other,
                        item?.role ?? "",
                        rel.type,
                        verdict,
                        carriers.length > 0 ? carriers.join(",") : "",
                    ];
                });
                console.log(formatTable(["ID", "Role", "Relation", "Verdict", "Carried by"], rows));
                const action = classified.filter((c) => c.verdict === "action");
                console.log(`${action.length} require a decision, ${classified.length - action.length} inherited by a successor.`);
            }
            else {
                console.log(chalk.yellow("Functional links requiring review:"));
                const rows = staleRels.map(({ rel, other }) => {
                    const item = graph.getItem(other);
                    return [
                        other,
                        item?.role ?? "",
                        rel.type,
                        rel.sourceFile ?? "",
                        rel.line !== undefined ? String(rel.line) : "",
                    ];
                });
                console.log(formatTable(["ID", "Role", "Relation", "File", "Line"], rows));
            }
        }
        else {
            console.log("No functional links require review.");
        }
        if (options.impact) {
            const impact = graph.getImpactAnalysis(id);
            console.log(`Transitive impact: ${impact.length > 0 ? impact.join(", ") : "(none)"}`);
        }
    }
});
// ========================================================================
// Lint command
// ========================================================================
const lintCommand = program
    .command("lint")
    .description("Report legal but suspicious authoring: identifiers, statuses, and configuration that disagree")
    .argument("[playbook]", "Antora playbook to harvest (all components/repos)")
    .option("-i, --input <path>", "Input file or directory to lint")
    .option(...SNAPSHOT_OPTION)
    .option("--json", "Output machine-readable JSON")
    .option("--max-warnings <n>", "Exit non-zero when more warnings than this are reported")
    .option("--fix", "Rewrite mechanical findings (ID padding, relation-type casing) in the input files");
lintCommand.action(async (playbook, options) => {
    const explicitInput = lintCommand.getOptionValueSource("input") === "cli";
    const sources = [
        explicitInput ? "-i/--input" : undefined,
        playbook ? "a playbook" : undefined,
        options.snapshot ? "--snapshot" : undefined,
    ].filter(Boolean);
    if (sources.length > 1) {
        throw new CliError({
            cls: "usage",
            code: "conflicting-sources",
            message: `Use only one graph source, not ${sources.join(" and ")}.`,
        });
    }
    if (sources.length === 0) {
        throw new CliError({
            cls: "usage",
            code: "source-required",
            message: "Error: Provide a playbook, -i <dir>, or --snapshot <path>",
        });
    }
    if (options.fix && options.snapshot) {
        throw new CliError({
            cls: "usage",
            code: "fix-requires-input",
            message: "Error: --fix rewrites source files, so it needs -i <path>",
        });
    }
    const adocFiles = explicitInput ? collectAdocFiles(options.input) : undefined;
    const extension = await createExtension(options, playbook);
    // The file set source-scoped rules read (include:: directives live in source
    // text, not the graph). A snapshot has none, so those rules are skipped there.
    let scanFiles;
    try {
        if (options.snapshot) {
            const data = deserializeSnapshot(readFileSync(resolve(process.cwd(), options.snapshot), "utf8"));
            for (const item of data.items)
                extension.graph.addItem(item);
            for (const relationship of data.relationships) {
                extension.graph.addRelationship(relationship);
            }
        }
        else if (adocFiles) {
            extension.processFiles(adocFiles);
            scanFiles = adocFiles;
        }
        else {
            scanFiles = await harvestSiteFiles(playbook);
            harvestFilesIntoGraph(extension, scanFiles);
        }
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new CliError({
            cls: "expected",
            code: "graph-load-failed",
            message: `Error loading graph: ${message}`,
        });
    }
    let findings = lintGraph({
        graph: extension.graph,
        configLoader: extension.configLoader,
        files: scanFiles,
    });
    if (options.fix) {
        if (!adocFiles) {
            throw new CliError({
                cls: "usage",
                code: "fix-requires-input",
                message: "Error: --fix rewrites source files, so it needs -i <path>",
            });
        }
        const fix = applyLintFixes(adocFiles, findings, extension.configLoader);
        const changed = fix.files.filter((file) => {
            const original = adocFiles.find((f) => f.path === file.path);
            return original !== undefined && original.content !== file.content;
        });
        if (isDryRun(options)) {
            console.log(chalk.yellow(`[DRY RUN] Would rewrite ${changed.length} file(s): ${changed.map((f) => f.path).join(", ") || "(none)"}`));
        }
        else {
            for (const file of changed) {
                // `collectAdocFiles` yields paths relative to the input directory, so
                // resolving them against cwd would write beside the linted tree instead
                // of into it.
                const inputRoot = resolve(process.cwd(), options.input);
                const target = statSync(inputRoot).isDirectory()
                    ? resolve(inputRoot, file.path)
                    : inputRoot;
                writeFileSync(target, file.content, "utf8");
                console.log(chalk.green(`Rewrote ${target}`));
            }
            if (fix.unapplied.length > 0) {
                for (const finding of fix.unapplied) {
                    console.error(chalk.yellow(`Not fixable: [${finding.rule}] ${finding.message}`));
                }
            }
            // Report what remains, not what was just fixed: the corrected sources
            // are the graph the reader cares about.
            const rerun = await createExtension(options, playbook);
            rerun.processFiles(fix.files);
            findings = lintGraph({
                graph: rerun.graph,
                configLoader: rerun.configLoader,
            });
        }
    }
    if (options.json) {
        console.log(JSON.stringify(findings, null, 2));
    }
    else if (findings.length === 0) {
        console.log(chalk.green("No lint findings"));
    }
    else {
        const bySeverity = {
            error: [],
            warning: [],
            info: [],
        };
        for (const found of findings)
            bySeverity[found.severity].push(found);
        for (const severity of ["error", "warning", "info"]) {
            const group = bySeverity[severity];
            if (group.length === 0)
                continue;
            // `error` and `warning` carry equal weight in the group heading; the
            // severity word itself is what tells a reader which is fail-worthy.
            const paint = severity === "error"
                ? chalk.red
                : severity === "warning"
                    ? chalk.yellow
                    : chalk.cyan;
            console.log(paint(`${severity} (${group.length}):`));
            for (const found of group) {
                const loc = found.file
                    ? ` (${found.file}${found.line !== undefined ? `:${found.line}` : ""})`
                    : "";
                console.log(paint(`  - [${found.rule}] ${found.message}${loc}`));
            }
        }
    }
    const errors = findings.filter((f) => f.severity === "error").length;
    const warnings = findings.filter((f) => f.severity === "warning").length;
    const maxWarnings = options.maxWarnings === undefined ? undefined : Number(options.maxWarnings);
    if (errors > 0)
        process.exit(1);
    if (maxWarnings !== undefined && warnings > maxWarnings) {
        console.error(chalk.red(`Error: ${warnings} warning(s) exceeds --max-warnings ${maxWarnings}.`));
        process.exit(1);
    }
});
program
    .command("diff")
    .description("Diff two sets of AsciiDoc sources into a traceability delta")
    .option("--from <path>", "Baseline input file or directory")
    .option("--baseline <path>", "Baseline JSON graph snapshot (instead of --from)")
    .requiredOption("--to <path>", "Changed input file or directory")
    .option("--json", "Output machine-readable JSON")
    .action(async (options) => {
    if (options.from && options.baseline) {
        throw new CliError({
            cls: "usage",
            code: "conflicting-sources",
            message: "Error: Use either --from <dir> or --baseline <snapshot.json>, not both",
        });
    }
    if (!options.from && !options.baseline) {
        throw new CliError({
            cls: "usage",
            code: "source-required",
            message: "Error: Provide --from <dir> or --baseline <snapshot.json>",
        });
    }
    const fromExtension = await createExtension({});
    const toExtension = await createExtension({});
    toExtension.processFiles(collectAdocFiles(options.to));
    let delta;
    let violations;
    const config = toExtension.configLoader?.getConfig();
    if (options.baseline) {
        const prevSnapshot = deserializeSnapshot(readFileSync(resolve(process.cwd(), options.baseline), "utf8"));
        delta = diffGraphLike(prevSnapshot, toExtension.graph);
        violations = config
            ? immutabilityViolations(prevSnapshot, toExtension.graph, config)
            : [];
    }
    else {
        fromExtension.processFiles(collectAdocFiles(options.from));
        delta = diffGraphs(fromExtension.graph, toExtension.graph);
        violations = config
            ? immutabilityViolations(fromExtension.graph, toExtension.graph, config)
            : [];
    }
    if (options.json) {
        console.log(JSON.stringify({ ...delta, violations }, null, 2));
        return;
    }
    if (delta.items.length === 0 && delta.relationships.length === 0) {
        console.log("No changes.");
        return;
    }
    const itemRows = delta.items.map((d) => [
        d.kind,
        d.id,
        d.role,
        d.changedFields.join(", "),
    ]);
    console.log(formatTable(["Kind", "ID", "Role", "Changed fields"], itemRows));
    if (delta.relationships.length > 0) {
        console.log("");
        const relRows = delta.relationships.map((r) => [
            r.kind,
            `${r.rel.fromId} --${r.rel.type}--> ${r.rel.targetId}`,
        ]);
        console.log(formatTable(["Kind", "Relationship"], relRows));
    }
    if (violations.length > 0) {
        console.log("");
        console.log(chalk.yellow("Baselined items edited in place (supersede them instead):"));
        const rows = violations.map((v) => [
            v.id,
            v.role,
            v.changedFields.join(", "),
        ]);
        console.log(formatTable(["ID", "Role", "Changed fields"], rows));
    }
});
program
    .command("site-graph")
    .description("Build the full cross-source traceability graph from an Antora playbook and emit a JSON snapshot")
    .argument("<playbook>", "Path to the Antora playbook file")
    .option("-o, --output <path>", "Write the snapshot to a file (defaults to stdout)")
    .action(async (playbook, options) => {
    try {
        const extension = await createExtension({}, playbook);
        await harvestIntoGraph(extension, playbook);
        const snapshot = serializeSnapshot(extension.graph);
        if (options.output) {
            writeFileSync(resolve(process.cwd(), options.output), snapshot, "utf8");
            status(chalk.green(`Snapshot written to ${options.output}`));
        }
        else {
            console.log(snapshot);
        }
    }
    catch (error) {
        throw asCliError(error);
    }
});
program
    .command("diff-graphs")
    .description("Diff two JSON graph snapshots into a traceability delta")
    .requiredOption("--from <path>", "Baseline snapshot JSON file")
    .requiredOption("--to <path>", "Changed snapshot JSON file")
    .option("--json", "Output machine-readable JSON")
    .action((options) => {
    try {
        const prev = deserializeSnapshot(readFileSync(resolve(process.cwd(), options.from), "utf8"));
        const next = deserializeSnapshot(readFileSync(resolve(process.cwd(), options.to), "utf8"));
        const delta = diffSnapshots(prev, next);
        if (options.json) {
            console.log(JSON.stringify(delta, null, 2));
            return;
        }
        if (delta.items.length === 0 && delta.relationships.length === 0) {
            console.log("No changes.");
            return;
        }
        const itemRows = delta.items.map((d) => [
            d.kind,
            d.id,
            d.role,
            d.changedFields.join(", "),
        ]);
        console.log(formatTable(["Kind", "ID", "Role", "Changed fields"], itemRows));
        if (delta.relationships.length > 0) {
            console.log("");
            const relRows = delta.relationships.map((r) => [
                r.kind,
                `${r.rel.fromId} --${r.rel.type}--> ${r.rel.targetId}`,
            ]);
            console.log(formatTable(["Kind", "Relationship"], relRows));
        }
    }
    catch (error) {
        throw asCliError(error);
    }
});
program
    .command("archive <id>")
    .description("Move a superseded item block to the module's superseded.adoc page")
    .option("-i, --input <path>", "Input file or directory", ".")
    .action(async (id, options) => {
    const extension = await createExtension({});
    extension.processFiles(collectAdocFiles(options.input));
    const graph = extension.graph;
    const item = graph.getItem(id);
    if (!item) {
        throw new CliError({
            cls: "expected",
            code: "item-not-found",
            message: `Item not found: ${id}`,
            context: { id },
        });
    }
    if (!graph.isSuperseded(id)) {
        throw new CliError({
            cls: "expected",
            code: "not-superseded",
            message: `Item ${id} is not superseded — only superseded items can be archived.`,
            context: { id },
        });
    }
    const sourcePath = resolveSourceFilePath(options.input, item.sourceFile, item.sourceRoot);
    const content = readFileSync(sourcePath, "utf8");
    const extracted = extractItemBlock(content, item.sourceLine);
    if (!extracted) {
        throw new CliError({
            cls: "expected",
            code: "item-block-not-found",
            message: `Could not locate the block for ${id} in ${item.sourceFile}:${item.sourceLine ?? "?"}. No change made.`,
            context: { id },
        });
    }
    const lines = content.split("\n");
    lines.splice(extracted.startLine - 1, extracted.endLine - extracted.startLine + 1);
    const remainder = lines.join("\n");
    const supersededPath = join(dirname(sourcePath), "superseded.adoc");
    const removesSource = remainder.trim() === "";
    if (isDryRun(options)) {
        console.log(chalk.yellow(`[DRY RUN] Would archive ${id} from ${sourcePath} to ${supersededPath}`));
        if (removesSource) {
            console.log(chalk.yellow(`[DRY RUN] Would remove the now-empty source file ${sourcePath}`));
        }
        return;
    }
    // `archive` moves the block. When it was the file's only content, the
    // source file is removed rather than left behind as a zero-byte stub that
    // Antora would still classify. A whitespace-only remainder is empty in
    // practice and is removed too.
    if (removesSource) {
        unlinkSync(sourcePath);
    }
    else {
        writeFileSync(sourcePath, remainder, "utf8");
    }
    if (!existsSync(supersededPath)) {
        // An item under partials/ is included mid-document, where a level-0
        // title is illegal. A section heading works both as a standalone page
        // and as an included fragment.
        const isPartial = sourcePath.includes(`${sep}partials${sep}`);
        const header = isPartial
            ? "== Superseded items\n\n"
            : "= Superseded Items\n\n";
        writeFileSync(supersededPath, header, "utf8");
    }
    const existing = readFileSync(supersededPath, "utf8");
    writeFileSync(supersededPath, `${existing}${existing.endsWith("\n") ? "\n" : ""}${extracted.block}\n`, "utf8");
    console.log(chalk.green(`Archived ${id} to ${supersededPath}`));
});
program
    .command("remove <id>")
    .description("Remove an orphaned or isolated item block")
    .option("-i, --input <path>", "Input file or directory", ".")
    .action(async (id, options) => {
    const extension = await createExtension({});
    extension.processFiles(collectAdocFiles(options.input));
    const graph = extension.graph;
    const item = graph.getItem(id);
    if (!item) {
        throw new CliError({
            cls: "expected",
            code: "item-not-found",
            message: `Item not found: ${id}`,
            context: { id },
        });
    }
    const orphaned = graph.isOrphaned(id);
    const isolated = graph.getRelationships(id).length === 0 &&
        graph.getReverseRelationships(id).length === 0;
    if (!orphaned && !isolated) {
        throw new CliError({
            cls: "expected",
            code: "not-orphaned-or-isolated",
            message: `Item ${id} is neither orphaned nor isolated — nothing to remove.`,
            context: { id },
        });
    }
    const sourcePath = resolveSourceFilePath(options.input, item.sourceFile, item.sourceRoot);
    const content = readFileSync(sourcePath, "utf8");
    const extracted = extractItemBlock(content, item.sourceLine);
    if (!extracted) {
        throw new CliError({
            cls: "expected",
            code: "item-block-not-found",
            message: `Could not locate the block for ${id}. No change made.`,
            context: { id },
        });
    }
    console.log(chalk.blue(`Will remove ${id} from ${item.sourceFile}:`));
    console.log(extracted.block);
    console.log("");
    // A rehearsal mutates nothing, so the confirmation prompts — which exist to
    // gate a mutation — are skipped; report the plan and stop.
    if (isDryRun(options)) {
        console.log(chalk.yellow(`[DRY RUN] Would remove ${id} from ${item.sourceFile}`));
        return;
    }
    if (orphaned) {
        const answer = await promptLine(`Remove ${id}? [y/N] `);
        if (answer.toLowerCase() !== "y") {
            console.log("No change made.");
            return;
        }
    }
    else {
        const answer = await promptLine(`This item is NOT superseded. Type the ID to confirm removal: `);
        if (answer !== id) {
            console.log("Confirmation did not match. No change made.");
            return;
        }
    }
    const lines = content.split("\n");
    lines.splice(extracted.startLine - 1, extracted.endLine - extracted.startLine + 1);
    writeFileSync(sourcePath, lines.join("\n"), "utf8");
    console.log(chalk.green(`Removed ${id} from ${item.sourceFile}`));
});
// ========================================================================
// Shell completion commands
// ========================================================================
function shellQuote(value) {
    return `'${value.replaceAll("'", "'\\''")}'`;
}
function completionInstallPath(shell, home) {
    const relativePath = {
        bash: ".local/share/bash-completion/completions/antora-tracer",
        zsh: ".zfunc/_antora-tracer",
        fish: ".config/fish/completions/antora-tracer.fish",
    }[shell];
    return resolve(home, relativePath);
}
program
    .command("completion")
    .description("Generate or install shell completions")
    .argument("<target>", "Shell name (bash, zsh, fish) or install")
    .argument("[shell]", "Shell name when target is install")
    .action((target, shell) => {
    const install = target === "install";
    const selectedShell = install ? shell : target;
    if (!completionShells.includes(selectedShell)) {
        throw new CliError({
            cls: "usage",
            code: "unsupported-shell",
            message: `Specify a supported shell: ${completionShells.join(", ")}`,
        });
    }
    if (!install && shell) {
        throw new CliError({
            cls: "usage",
            code: "unexpected-argument",
            message: "Usage: antora-tracer completion <shell>",
        });
    }
    const script = generateCompletionScript(selectedShell);
    if (!install) {
        process.stdout.write(script);
        return;
    }
    const destination = completionInstallPath(selectedShell, process.env.HOME || homedir());
    try {
        mkdirSync(dirname(destination), { recursive: true });
        writeFileSync(destination, script, "utf8");
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new CliError({
            cls: "expected",
            code: "completion-install-failed",
            message: `Could not install shell completion: ${message}`,
        });
    }
    console.log(`Installed ${selectedShell} completion: ${destination}`);
    if (selectedShell === "bash") {
        console.log(`Activate now: source ${shellQuote(destination)}`);
        console.log("For future sessions, add that command to ~/.bashrc.");
    }
    else if (selectedShell === "zsh") {
        console.log("Add to ~/.zshrc before compinit:");
        console.log("  fpath=(~/.zfunc $fpath)");
        console.log("  autoload -Uz compinit && compinit");
        console.log("Start a new Zsh session to load the completion.");
    }
    else {
        console.log("Fish loads this completion automatically in new sessions.");
    }
});
const skillProgram = program
    .command("skills")
    .description("Manage bundled Agent Skills");
const SKILLS_SOURCE = resolve(dirname(fileURLToPath(import.meta.url)), "../../skills");
skillProgram
    .command("install [harness...]")
    .description("Interactively install bundled skills for pi, claude, or codex")
    .option("--overwrite", "Replace existing skill directories without prompting")
    .action(async (requested = [], options) => {
    let selected;
    try {
        if (requested.length > 0) {
            selected = parseHarnessNames(requested);
        }
        else {
            selected = await selectHarnesses(async (prompt) => promptLine(prompt), Boolean(process.stdin.isTTY && process.stdout.isTTY), (harness) => existsSync(harnessDestination(harness, process.env.HOME || homedir())));
            if (selected.length === 0) {
                console.log("No harnesses selected; no changes made.");
                return;
            }
        }
    }
    catch (error) {
        throw new CliError({
            cls: "usage",
            code: "invalid-harness",
            message: error instanceof Error ? error.message : String(error),
        });
    }
    if (selected.includes("pi")) {
        console.log("Pi package alternative: pi install npm:@antora-tracer/core (skills load automatically).");
    }
    let bundledNames;
    try {
        bundledNames = bundledSkillNames(SKILLS_SOURCE);
    }
    catch (error) {
        throw new CliError({
            cls: "internal",
            code: "skills-unavailable",
            message: error instanceof Error ? error.message : String(error),
        });
    }
    if (bundledNames.length === 0) {
        throw new CliError({
            cls: "internal",
            code: "skills-unavailable",
            message: `No bundled skills found in ${SKILLS_SOURCE}`,
        });
    }
    const results = await installSkills({
        source: SKILLS_SOURCE,
        home: process.env.HOME || homedir(),
        harnesses: selected,
        dryRun: isDryRun(options),
        overwrite: options.overwrite,
        interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
        confirmOverwrite: async (harness, skill, destination) => {
            const answer = await promptLine(`Replace existing ${harness} skill '${skill}' at ${destination}? [y/N] `);
            return answer.toLowerCase() === "y";
        },
    });
    let failed = false;
    for (const result of results) {
        console.log(`${result.harness}: ${result.destination}`);
        if (result.error) {
            console.error(`  failed: ${result.error}`);
            failed = true;
        }
        for (const skill of result.skills) {
            console.log(`  ${skill.status}: ${skill.name}${skill.error ? ` (${skill.error})` : ""}`);
            if (skill.status === "failed")
                failed = true;
        }
    }
    if (failed)
        process.exitCode = 1;
});
// ========================================================================
// Schema command
// ========================================================================
program
    .command("schema")
    .description("Dump the full command tree as JSON — commands, arguments, options, and exit codes")
    .option("--json", "Output the capability document as JSON (the default)")
    .action(() => {
    // The dump is JSON either way; `--json` exists for symmetry with every other
    // command and so a uniform `… --json` wrapper never has to special-case it.
    const description = describeCommandTree(program);
    const document = {
        name: program.name(),
        version: packageJson.version,
        description: program.description(),
        exitCodes: EXIT_CODE_MEANINGS,
        commands: description.commands,
    };
    console.log(JSON.stringify(document, null, 2));
});
const wantsJsonOutput = wantsJson(process.argv);
// Every failure — a thrown CliError, a Commander usage error, or an unexpected
// exception — funnels through here, so stdout is never touched and the exit
// code comes from exactly one place. parseAsync awaits async actions, so a
// rejection inside one reaches this catch instead of escaping as unhandled.
program.parseAsync(process.argv).catch((error) => {
    if (error instanceof CliError) {
        process.exit(fail(error, wantsJsonOutput));
    }
    if (error instanceof CommanderError) {
        // `--help` and `--version` are successful exits, not failures; Commander
        // has already written their output.
        if (error.code === "commander.helpDisplayed" ||
            error.code === "commander.version") {
            process.exit(error.exitCode);
        }
        // Without --json Commander already wrote the `error: …` line itself, so
        // only the exit code is left; with --json that line was suppressed above
        // and the envelope is written here instead.
        if (!wantsJsonOutput) {
            process.exit(2);
        }
        process.exit(fail(new CliError({
            cls: "usage",
            code: error.code.replace(/^commander\./, ""),
            message: error.message,
        }), wantsJsonOutput));
    }
    process.exit(fail(internalError(error), wantsJsonOutput));
});
