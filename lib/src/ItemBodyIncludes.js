/**
 * Resolve AsciiDoc `include::` directives found inside an item body, so the
 * traceability graph holds the text the rendered documentation shows instead of
 * the directive.
 *
 * The resolver is injected: the parser holds no filesystem access, so the CLI
 * (which collects a file list) and the Antora extension (which reads the content
 * catalog) each build one from the files they already have. A parser call with
 * no resolver keeps the directive verbatim.
 *
 * Resolution reports a segment map alongside the text so a consumer can tell
 * literal body text (whose offset maps back into the declaring file) from
 * included text (whose offset belongs to another file).
 */
/**
 * A line that is nothing but an `include::target[]` directive. Built per call
 * rather than shared: `expand` recurses while scanning, and a shared `g` regex
 * would have its `lastIndex` reset by the nested call mid-iteration.
 */
function includeLineRegex() {
    return /^[ \t]*include::([^[]+?)\[[^\]]*\][ \t]*$/gm;
}
/** Default nesting limit. Deep enough for real content, bounded against runaways. */
const DEFAULT_MAX_DEPTH = 8;
/** Strip a trailing `.adoc` and leading `./` for key comparison. */
function normalizeTarget(path) {
    return path
        .trim()
        .replace(/\\/g, "/")
        .replace(/^\.\//, "")
        .replace(/\.adoc$/, "");
}
/**
 * Resolve include directives in a body.
 *
 * @param body             The item body text (already trimmed, as `Item.content` is).
 * @param bodySourceOffset Absolute offset of `body[0]` in the declaring file.
 * @param fromFile         The declaring file, passed to the resolver.
 * @param resolver         Target resolver; when absent the body is returned unchanged.
 * @param onWarning        Receives one message per unresolved target, cycle, or depth stop.
 */
export function resolveIncludes(body, bodySourceOffset, fromFile, resolver, onWarning) {
    if (!resolver || !body.includes("include::")) {
        return {
            text: body,
            segments: [
                {
                    contentStart: 0,
                    contentEnd: body.length,
                    sourceStart: bodySourceOffset,
                },
            ],
        };
    }
    const segments = [];
    const chunks = [];
    let outLength = 0;
    let origin;
    /**
     * Append a run of text, recording the segment map. `sourceStart` is the
     * run's absolute offset in the declaring file, or -1 for included text.
     */
    const push = (text, sourceStart) => {
        if (text.length === 0)
            return;
        segments.push({
            contentStart: outLength,
            contentEnd: outLength + text.length,
            sourceStart,
        });
        chunks.push(text);
        outLength += text.length;
    };
    /**
     * Expand one text run. `sourceOffset` is the run's absolute offset in the
     * declaring file, or -1 when the run itself came from an include.
     */
    const expand = (text, sourceOffset, file, chain, depth) => {
        let cursor = 0;
        const includeRe = includeLineRegex();
        let match;
        while ((match = includeRe.exec(text)) !== null) {
            const target = match[1].trim();
            const literalSource = sourceOffset < 0 ? -1 : sourceOffset + cursor;
            push(text.slice(cursor, match.index), literalSource);
            cursor = match.index + match[0].length;
            const key = `${file}\u0000${normalizeTarget(target)}`;
            if (chain.includes(key)) {
                onWarning(`Cyclic include: '${target}' in '${file}' is already being resolved. Directive left as text.`);
                push(match[0], sourceOffset < 0 ? -1 : sourceOffset + match.index);
                continue;
            }
            if (depth >= DEFAULT_MAX_DEPTH) {
                onWarning(`Include depth limit (${DEFAULT_MAX_DEPTH}) reached at '${target}' in '${file}'. Directive left as text.`);
                push(match[0], sourceOffset < 0 ? -1 : sourceOffset + match.index);
                continue;
            }
            // Only AsciiDoc text is item content: a diagram, image, or data-file
            // include is authored as a rendering directive, not requirement prose.
            // Leave it literal and stay silent — warning on it would fire for every
            // `[plantuml] ---- include::example$*.puml[] ----` figure in a body.
            const extension = /\.([A-Za-z0-9]+)$/.exec(normalizeTarget(target))?.[1];
            if (extension && extension.toLowerCase() !== "adoc") {
                push(match[0], sourceOffset < 0 ? -1 : sourceOffset + match.index);
                continue;
            }
            const resolved = resolver(target, file);
            if (!resolved) {
                onWarning(`Unresolved include: '${target}' in '${file}'. Directive left as text.`);
                push(match[0], sourceOffset < 0 ? -1 : sourceOffset + match.index);
                continue;
            }
            origin ??= resolved.origin;
            expand(resolved.content.trim(), -1, resolved.origin, [...chain, key], depth + 1);
        }
        push(text.slice(cursor), sourceOffset < 0 ? -1 : sourceOffset + cursor);
    };
    expand(body, bodySourceOffset, fromFile, [], 0);
    const result = { text: chunks.join(""), segments };
    if (origin !== undefined)
        result.origin = origin;
    return result;
}
/** Families an AsciiDoc include can name, and the directory each lives in. */
const FAMILY_DIRS = {
    partial: "partials",
    example: "examples",
    page: "pages",
};
/**
 * Index files by their module directory, family, and family-relative path, so
 * `include::partial$x[]` and `include::ROOT:partial$x[]` resolve without the
 * caller supplying component or module metadata.
 */
function indexFiles(files) {
    const indexed = [];
    for (const file of files) {
        const segments = normalizeTarget(file.path).split("/");
        const familyIndex = segments.findIndex((segment) => Object.values(FAMILY_DIRS).includes(segment));
        if (familyIndex === -1)
            continue;
        indexed.push({
            moduleDir: segments.slice(0, familyIndex).join("/"),
            family: segments[familyIndex],
            relative: segments.slice(familyIndex + 1).join("/"),
            content: file.content,
            path: file.path,
        });
    }
    return indexed;
}
/**
 * Build a resolver from a flat file list. Handles the three target forms an
 * item body uses: `partial$path`, `ROOT:partial$path`, and a bare path.
 *
 * Resolution preference: same module directory and family, then a unique
 * family-relative match anywhere, then an exact path match.
 */
export function createIncludeResolver(files) {
    const indexed = indexFiles(files);
    return (target, fromFile) => {
        // The caller may key the declaring file by its repo path, its
        // module-relative path, or a normalized form; match the most specific
        // available so the same-module preference still works.
        const fromKey = normalizeTarget(fromFile);
        const from = indexed.find((file) => normalizeTarget(file.path) === fromKey ||
            normalizeTarget(file.path).endsWith(`/${fromKey}`) ||
            file.relative === fromKey);
        const fromModuleDir = from?.moduleDir ?? "";
        // `<component>:<family>$<relative>` or `<family>$<relative>` or a bare path.
        const colon = target.indexOf(":");
        const hasComponent = colon !== -1 && !target.slice(0, colon).includes("/");
        const component = hasComponent ? target.slice(0, colon) : undefined;
        const rest = hasComponent ? target.slice(colon + 1) : target;
        const dollar = rest.indexOf("$");
        const familyName = dollar === -1 ? undefined : rest.slice(0, dollar);
        const familyDir = familyName ? FAMILY_DIRS[familyName] : undefined;
        const relative = normalizeTarget(familyDir ? rest.slice(dollar + 1) : rest);
        const matches = (file) => (!familyDir || file.family === familyDir) &&
            file.relative === relative &&
            (!component ||
                file.moduleDir === component ||
                file.moduleDir.endsWith(`/${component}`));
        const sameModule = indexed.find((file) => matches(file) && file.moduleDir === fromModuleDir);
        if (sameModule) {
            return { content: sameModule.content, origin: sameModule.path };
        }
        const candidates = indexed.filter(matches);
        if (candidates.length === 1) {
            return { content: candidates[0].content, origin: candidates[0].path };
        }
        const exact = indexed.find((file) => normalizeTarget(file.path) === relative);
        if (exact)
            return { content: exact.content, origin: exact.path };
        return undefined;
    };
}
