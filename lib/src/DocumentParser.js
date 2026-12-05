/**
 * DocumentParser - Parses AsciiDoc content for [item] block macros with role attribute
 */
import { itemBlockBoundsAtOffset } from "./ItemBlockBounds.js";
import { resolveIncludes, } from "./ItemBodyIncludes.js";
import { RENDERING_MACRO_LOOKAHEAD, } from "./types.js";
/**
 * DocumentParser - Parser for unified item architecture
 *
 * This parser:
 * - Recognizes [item] block macros with role attribute
 * - Supports all existing attributes (id, title, status) plus role
 * - Validates item IDs are unique
 * - Parses inline relationship macros
 */
export class DocumentParser {
    currentFile = "";
    configLoader;
    warnings = [];
    errors = [];
    component;
    module;
    version;
    pubUrl;
    sourceRoot;
    includeResolver;
    constructor(options = {}) {
        this.currentFile = options.sourceFile || "";
        this.configLoader = options.configLoader;
        this.includeResolver = options.includeResolver;
    }
    /**
     * Set the resolver used for `include::` directives in item bodies. Callers
     * that hold the file set (the CLI, the Antora extension) install one before
     * parsing; a caller that does not leaves directives verbatim.
     */
    setIncludeResolver(resolver) {
        this.includeResolver = resolver;
    }
    /**
     * Parse an AsciiDoc string and return all traceability elements found within it.
     * Returns items with roles and relationships.
     */
    parse(content, sourceFile, component, module, pubUrl, version, sourceRoot) {
        // Validate input
        if (typeof content !== "string") {
            throw new TypeError("Content must be a string");
        }
        this.currentFile = sourceFile?.trim() || "unknown";
        this.component = component;
        this.module = module;
        this.pubUrl = pubUrl;
        this.version = version;
        this.sourceRoot = sourceRoot;
        this.warnings = [];
        this.errors = [];
        // Pre-scan: identify verbatim block ranges to skip during parsing
        const verbatimRanges = this.findVerbatimRanges(content);
        const result = {
            items: [],
            relationships: [],
            warnings: [],
            errors: [],
        };
        // First definition of each ID in this file, so a duplicate can name both
        // locations. Cross-file duplicates are reported by the graph instead.
        const seen = new Map();
        // Segment map of each item's body against the source document, so the
        // second pass can report relationship lines in the file's own numbering.
        // Literal text maps to a file offset; included text maps to -1, because
        // its offset is not in this file.
        const bodySegments = new Map();
        // First pass: Parse all [item] block macros
        this.parseItemMacros(content, sourceFile || this.currentFile, seen, result, verbatimRanges, bodySegments);
        // Second pass: Parse inline relationship macros from item content
        this.parseInlineMacrosFromItems(content, sourceFile || this.currentFile, result, bodySegments);
        // Add accumulated warnings and errors to result
        result.warnings = this.warnings;
        result.errors = this.errors;
        return result;
    }
    /**
     * Parse [item] block macros
     */
    parseItemMacros(content, sourceFile, seen, result, verbatimRanges, bodySegments) {
        // Recognize both native ID headers and ID headers with a tracer role.
        // Only match at line start to avoid inline backtick references.
        // Use a quote-aware scanner so ']' in a title doesn't end the header.
        const itemStartRegex = /^[ \t]*\[(?:\.[A-Za-z0-9_-]+)*#([^,\]]+),\s*item,?/gm;
        let match;
        while ((match = itemStartRegex.exec(content)) !== null) {
            let id = match[1].trim();
            const startPosition = match.index;
            const attrStart = startPosition + match[0].length;
            // Scan forward to find the closing ']' outside quoted strings
            let macroEnd = -1;
            let inQuotes = false;
            let quoteChar = "";
            for (let i = attrStart; i < content.length; i++) {
                const ch = content[i];
                if ((ch === '"' || ch === "'") &&
                    (i === 0 || content[i - 1] !== "\\")) {
                    if (!inQuotes) {
                        inQuotes = true;
                        quoteChar = ch;
                    }
                    else if (ch === quoteChar) {
                        inQuotes = false;
                        quoteChar = "";
                    }
                }
                else if (ch === "]" && !inQuotes) {
                    macroEnd = i;
                    break;
                }
            }
            if (macroEnd === -1) {
                this.warnings.push({
                    type: "invalid_attribute",
                    message: `Item macro at line ${this.lineAt(content, startPosition)} has no closing ']'`,
                    file: sourceFile,
                    line: this.lineAt(content, startPosition),
                    position: startPosition,
                });
                continue;
            }
            const attributesStr = content.slice(attrStart, macroEnd).trim();
            const line = this.lineAt(content, startPosition);
            // Skip items inside verbatim blocks (example code, not real data)
            if (verbatimRanges.some((r) => startPosition >= r.start && startPosition < r.end)) {
                continue;
            }
            // Locate the block once: the accessor is the single scan for the parser
            // and every other consumer.
            const bounds = itemBlockBoundsAtOffset(content, startPosition);
            if (!bounds) {
                this.warnings.push({
                    type: "invalid_attribute",
                    message: `Item block macro at line ${line} has no content block (missing delimiter)`,
                    file: sourceFile,
                    line,
                    position: startPosition,
                });
                continue;
            }
            // Parse attributes
            const attributes = this.parseAttributes(attributesStr);
            // ID comes from the [#ID] prefix
            attributes.id = id;
            if (!id) {
                // Generate auto ID
                id = this.generateId("ITEM");
                this.warnings.push({
                    type: "invalid_attribute",
                    message: `Item at line ${line} has no id attribute. Generated: ${id}`,
                    file: sourceFile,
                    line,
                    position: startPosition,
                });
            }
            // Check for duplicate ID. The first definition wins; a same-file repeat
            // is reported with both locations, and the block is skipped so its body
            // cannot corrupt the surviving item's relationship offsets.
            const firstLine = seen.get(id);
            if (firstLine !== undefined) {
                this.errors.push({
                    type: "duplicate_id",
                    message: `Duplicate item ID: ${id}. First defined at ${sourceFile}:${firstLine}. Skipping second definition at ${sourceFile}:${line}. Items must be unique within a component version.`,
                    file: sourceFile,
                    line,
                    position: startPosition,
                });
                continue;
            }
            seen.set(id, line);
            // Extract role
            let role = attributes.role;
            if (!role) {
                role = "unknown";
                this.warnings.push({
                    type: "missing_role",
                    message: `Item '${id}' at line ${line} has no role attribute. Defaulting to 'unknown'.`,
                    file: sourceFile,
                    line,
                    position: startPosition,
                });
            }
            // Check if role is known in configuration (if config loader available)
            if (this.configLoader && role !== "unknown") {
                if (!this.configLoader.isKnownRole(role)) {
                    this.warnings.push({
                        type: "unknown_role",
                        message: `Item '${id}' at line ${line} has unknown role '${role}'. Known roles: ${this.configLoader.getConfig().roles.join(", ")}`,
                        file: sourceFile,
                        line,
                        position: startPosition,
                    });
                }
            }
            // Extract title — prepend ID for visible identification in output
            let title = attributes.title;
            title = title ? `${id} \u2014 ${title}` : id;
            // Extract status and structured tags.
            const status = attributes.status;
            const tags = (attributes.tags || "")
                .split(",")
                .map((tag) => tag.trim())
                .filter(Boolean);
            // Extract all other attributes
            const itemAttributes = { ...attributes };
            delete itemAttributes.id;
            delete itemAttributes.role;
            delete itemAttributes.title;
            delete itemAttributes.status;
            delete itemAttributes.tags;
            // Recognized relation-name attributes become relationships from this
            // item to each listed target ID; unrecognized keys stay metadata.
            for (const key of Object.keys(itemAttributes)) {
                if (!this.configLoader?.isRelationType(key))
                    continue;
                const targets = itemAttributes[key]
                    .split(/[,\s]+/)
                    .map((t) => t.trim())
                    .filter(Boolean);
                for (const targetId of targets) {
                    result.relationships.push({
                        id: `${id}-${key}-${targetId}`,
                        fromId: id,
                        targetId,
                        type: key,
                        sourceFile,
                        line,
                        component: this.component,
                        version: this.version,
                    });
                }
                delete itemAttributes[key];
            }
            // Create the item. An `include::` body resolves to the text it names, so
            // the graph holds what the rendered page shows. The resolved text's
            // segment map replaces the single body offset, so a relation macro found
            // in included text reports the item header's line rather than an offset
            // that belongs to another file.
            const resolution = resolveIncludes(bounds.bodyText, bounds.bodyTextStart, sourceFile, this.includeResolver, (message) => this.warnings.push({
                type: "unresolved_include",
                message: `Item '${id}': ${message}`,
                file: sourceFile,
                line,
                position: startPosition,
            }));
            bodySegments.set(id, resolution.segments);
            const item = {
                id,
                title,
                content: resolution.text,
                role,
                status,
                tags,
                attributes: itemAttributes,
                sourceFile,
                sourceLine: line,
                component: this.component,
                module: this.module,
                version: this.version,
                pubUrl: this.pubUrl,
                sourceRoot: this.sourceRoot,
                contentOrigin: resolution.origin,
            };
            result.items.push(item);
        }
    }
    /**
     * Parse attributes from attribute string
     * Format: id=XXX, role=YYY, title="ZZZ", status=open
     */
    parseAttributes(attributesStr) {
        const attributes = {};
        // Split by commas, but respect quoted strings
        const parts = this.splitAttributes(attributesStr);
        for (const part of parts) {
            const trimmed = part.trim();
            if (!trimmed)
                continue;
            // Handle both key=value and key="value with spaces"
            const match = trimmed.match(/^([a-zA-Z][a-zA-Z0-9_-]*)\s*=\s*(.+)$/);
            if (!match)
                continue;
            const key = match[1].toLowerCase();
            let value = match[2];
            // Remove surrounding quotes if present
            if ((value.startsWith('"') && value.endsWith('"')) ||
                (value.startsWith("'") && value.endsWith("'"))) {
                value = value.slice(1, -1);
            }
            attributes[key] = value;
        }
        return attributes;
    }
    /**
     * Split attribute string by commas, respecting quoted strings
     */
    splitAttributes(attributesStr) {
        const parts = [];
        let current = "";
        let inQuotes = false;
        let quoteChar = "";
        for (let i = 0; i < attributesStr.length; i++) {
            const char = attributesStr[i];
            if ((char === '"' || char === "'") &&
                (i === 0 || attributesStr[i - 1] !== "\\")) {
                if (!inQuotes) {
                    inQuotes = true;
                    quoteChar = char;
                }
                else if (char === quoteChar) {
                    inQuotes = false;
                    quoteChar = "";
                }
                current += char;
            }
            else if (char === "," && !inQuotes) {
                parts.push(current);
                current = "";
            }
            else {
                current += char;
            }
        }
        if (current.trim()) {
            parts.push(current);
        }
        return parts;
    }
    /**
     * Parse inline relationship macros from item content
     */
    parseInlineMacrosFromItems(content, sourceFile, result, bodySegments) {
        // Build a map of item IDs to their role for efficient lookup
        const itemRoleMap = new Map();
        for (const item of result.items) {
            itemRoleMap.set(item.id, item.role);
        }
        // For each item, parse its content for inline macros
        for (const item of result.items) {
            const itemContent = item.content ?? "";
            // Skip macros inside backtick code spans (documentation examples)
            const backtickRanges = this.getBacktickRanges(itemContent);
            // Parse inline relationship macros: relationType:targetId[]
            // Multiple targets per type are comma-separated: addresses:REQ-001,REQ-002[]
            // Exclude traceability: namespace — those are link/rendering macros, not relationships
            // Escape with backslash before the colon: relation\:TARGET[] is ignored
            // The target class is case-insensitive on purpose: an item header accepts
            // any ID, so a lowercase target is a real reference. Matching uppercase
            // only both hid the edge and left the macro to be stripped at render time.
            // The leading boundary is required for the same reason: without it a
            // namespaced rendering macro matches mid-word (`y:outgoing[]` inside
            // `traceability:outgoing[]`) once lowercase targets are allowed.
            const inlineMacroRegex = new RegExp(`(?<![A-Za-z0-9_-])(?<!\\\\)${RENDERING_MACRO_LOOKAHEAD}([a-zA-Z][a-zA-Z0-9_-]*:[A-Za-z0-9_-]+(?:\\s*,\\s*[A-Za-z0-9_-]+)*)\\[`, "g");
            let match;
            while ((match = inlineMacroRegex.exec(itemContent)) !== null) {
                // Skip macros inside backtick code spans
                if (this.isInsideRange(match.index, backtickRanges))
                    continue;
                const macro = match[1];
                // Map the macro's offset in the (possibly include-resolved) content back
                // to a source line. Literal text maps to a file offset; text that came
                // from an include has no offset in this file, so it reports the item
                // header's line rather than pointing at an unrelated file.
                const macroOffset = match.index;
                const segments = bodySegments.get(item.id) ?? [];
                const segment = segments.find((s) => macroOffset >= s.contentStart && macroOffset < s.contentEnd);
                const line = !segment || segment.sourceStart < 0
                    ? (item.sourceLine ?? 0)
                    : this.lineAt(content, segment.sourceStart + (macroOffset - segment.contentStart));
                // Split macro into relation type and target ID
                const colonIndex = macro.indexOf(":");
                if (colonIndex === -1)
                    continue;
                const relationType = macro.substring(0, colonIndex);
                const targetIds = macro
                    .substring(colonIndex + 1)
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean);
                if (!relationType)
                    continue;
                for (const targetId of targetIds) {
                    // Create relationship: source is the current item, target is the referenced ID
                    const relationship = {
                        id: `${item.id}-${relationType}-${targetId}`,
                        fromId: item.id,
                        targetId,
                        type: relationType,
                        sourceFile,
                        line,
                        component: item.component,
                        version: item.version,
                    };
                    // Note: Relation validation is deferred to the extension level where the full graph is available.
                    // The parser only extracts relationships; it doesn't validate them against config.
                    result.relationships.push(relationship);
                }
            }
        }
    }
    /**
     * Find verbatim block ranges (---- and .... fences) to exclude from parsing.
     * Returns an array of {start, end} positions. Content within these ranges
     * is example code, not real traceability data.
     */
    findVerbatimRanges(content) {
        const ranges = [];
        // Match opening fence: ---- or .... (4 chars) on its own line, optional trailing whitespace
        const fenceRegex = /(?:^|\n)(----|\.\.\.\.)[ \t]*\r?\n/g;
        let match;
        while ((match = fenceRegex.exec(content)) !== null) {
            const fence = match[1];
            const openEnd = match.index + match[0].length;
            // Find matching closing fence: same delimiter, on its own line
            const closePattern = fence === "----"
                ? "\\r?\\n----[ \\t]*(?:\\r?\\n|$)"
                : "\\r?\\n\\.\\.\\.\\.[ \\t]*(?:\\r?\\n|$)";
            const closeRegex = new RegExp(closePattern, "g");
            closeRegex.lastIndex = openEnd;
            const closeMatch = closeRegex.exec(content);
            if (closeMatch) {
                const rangeEnd = closeMatch.index + closeMatch[0].length;
                ranges.push({ start: match.index, end: rangeEnd });
                fenceRegex.lastIndex = rangeEnd;
            }
            else {
                // Unmatched fence — treat rest of file as verbatim
                const rangeEnd = content.length;
                ranges.push({ start: match.index, end: rangeEnd });
                this.warnings.push({
                    type: "unmatched_fence",
                    message: `Unmatched verbatim fence '${fence}' at line ${this.lineAt(content, match.index)} — treating remainder of file as verbatim`,
                    file: this.currentFile,
                    line: this.lineAt(content, match.index),
                    position: match.index,
                });
                break;
            }
        }
        return ranges;
    }
    lineAt(content, position) {
        return (content.substring(0, position).match(/\n/g) ?? []).length + 1;
    }
    generateId(prefix) {
        return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    }
    /**
     * Find backtick-enclosed code spans in content.
     * Returns ranges that should be skipped when parsing inline macros.
     */
    getBacktickRanges(content) {
        const ranges = [];
        const btRe = /`([^`]+)`/g;
        let m;
        while ((m = btRe.exec(content)) !== null) {
            ranges.push({ start: m.index, end: m.index + m[0].length });
        }
        return ranges;
    }
    /**
     * Check if a position falls within any of the given ranges.
     */
    isInsideRange(pos, ranges) {
        return ranges.some((r) => pos >= r.start && pos < r.end);
    }
}
