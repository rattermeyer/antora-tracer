/**
 * The CLI's machine-observable failure contract.
 *
 * A command raises a `CliError` instead of printing and exiting itself; the
 * top-level handler in `cli.ts` maps its class to an exit code and renders it.
 * With `--json` the rendering is a single JSON object on stderr, so a caller
 * branches on a stable `code` without matching message text.
 */

/** Failure class: decides the exit code, never the diagnostic `code`. */
export type CliErrorClass = "usage" | "expected" | "internal";

/** Class → process exit code. `usage` is Commander's own convention for a rejected invocation. */
const EXIT_CODES: Record<CliErrorClass, number> = {
  usage: 2,
  expected: 1,
  internal: 1,
};

export interface CliErrorInit {
  /** One of: usage | expected | internal. */
  cls: CliErrorClass;
  /** Stable diagnostic code, e.g. `item-not-found`. Callers branch on this. */
  code: string;
  /** Human-readable message. */
  message: string;
  /** Code-specific detail (the requested ID, the conflicting sources, …). */
  context?: Record<string, unknown>;
}

export class CliError extends Error {
  readonly cls: CliErrorClass;
  readonly code: string;
  readonly context: Record<string, unknown>;

  constructor({ cls, code, message, context = {} }: CliErrorInit) {
    super(message);
    this.name = "CliError";
    this.cls = cls;
    this.code = code;
    this.context = context;
  }
}

export function exitCodeFor(cls: CliErrorClass): number {
  return EXIT_CODES[cls];
}

/**
 * The exit-code vocabulary as data, so the `schema` dump states the same codes
 * the runtime honours rather than a hand-copied list.
 */
export const EXIT_CODE_MEANINGS: Record<number, string> = {
  0: "success",
  1: "expected failure — the command ran and reported a problem",
  2: "usage error — the invocation was rejected before the command ran",
};

/**
 * Whether the current invocation asked for machine-readable output.
 * Read from argv, not parsed options: a usage error is raised before any
 * command is resolved, so there is no parsed state to consult.
 */
export function wantsJson(argv: readonly string[]): boolean {
  return argv.includes("--json");
}

/** The single-object envelope written to stderr on failure under `--json`. */
export function formatFailure(error: CliError, json: boolean): string {
  if (!json) return error.message;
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
export function asCliError(error: unknown): CliError {
  if (error instanceof CliError) return error;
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
export function fail(
  error: CliError,
  json: boolean,
  write: (line: string) => void = (line) => process.stderr.write(`${line}\n`),
): number {
  write(formatFailure(error, json));
  return exitCodeFor(error.cls);
}
