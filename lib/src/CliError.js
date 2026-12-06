/**
 * The CLI's machine-observable failure contract.
 *
 * A command raises a `CliError` instead of printing and exiting itself; the
 * top-level handler in `cli.ts` maps its class to an exit code and renders it.
 * With `--json` the rendering is a single JSON object on stderr, so a caller
 * branches on a stable `code` without matching message text.
 */
/** Class → process exit code. `usage` is Commander's own convention for a rejected invocation. */
const EXIT_CODES = {
    usage: 2,
    expected: 1,
    internal: 1,
};
export class CliError extends Error {
    cls;
    code;
    context;
    constructor({ cls, code, message, context = {} }) {
        super(message);
        this.name = "CliError";
        this.cls = cls;
        this.code = code;
        this.context = context;
    }
}
export function exitCodeFor(cls) {
    return EXIT_CODES[cls];
}
/**
 * The exit-code vocabulary as data, so the `schema` dump states the same codes
 * the runtime honours rather than a hand-copied list.
 */
export const EXIT_CODE_MEANINGS = {
    0: "success",
    1: "expected failure — the command ran and reported a problem",
    2: "usage error — the invocation was rejected before the command ran",
};
/**
 * Whether the current invocation asked for machine-readable output.
 * Read from argv, not parsed options: a usage error is raised before any
 * command is resolved, so there is no parsed state to consult.
 */
export function wantsJson(argv) {
    return argv.includes("--json");
}
/** The single-object envelope written to stderr on failure under `--json`. */
export function formatFailure(error, json) {
    if (!json)
        return error.message;
    return JSON.stringify({
        code: error.code,
        message: error.message,
        context: error.context,
    });
}
/**
 * Classify a caught exception for rethrow: a `CliError` keeps its class and code,
 * anything else is an unexpected internal bug. Used by command `catch` blocks so
 * a deliberately raised `CliError` is not flattened into `internal-error`.
 */
export function asCliError(error) {
    if (error instanceof CliError)
        return error;
    return new CliError({
        cls: "internal",
        code: "internal-error",
        message: error instanceof Error ? error.message : String(error),
    });
}
/**
 * Write the failure rendering to stderr and return the exit code to use.
 * Never touches stdout, so a command's success document stays parseable.
 */
export function fail(error, json, write = (line) => process.stderr.write(`${line}\n`)) {
    write(formatFailure(error, json));
    return exitCodeFor(error.cls);
}
