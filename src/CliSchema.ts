/**
 * The CLI's capability dump.
 *
 * Projects the registered Commander command tree into plain, serializable
 * objects so a consumer — an agent harness, an integration test, a doc
 * generator — can discover what the CLI supports without scraping `--help`.
 * Built from the live `program`, so a registered command appears with no second
 * list to maintain.
 */
import type { Command, Option } from "commander";

export interface ArgumentDescription {
  name: string;
  required: boolean;
  variadic: boolean;
}

export interface OptionDescription {
  /** The full flags string, e.g. `-i, --input <path>`. */
  flags: string;
  long: string | null;
  short: string | null;
  description: string;
  /** Whether the option consumes a value (vs a boolean flag). */
  takesValue: boolean;
  required: boolean;
  /** Fixed choice set, or null when the option is unconstrained. */
  choices: string[] | null;
  /** Declared default, or null when none. */
  default: unknown;
}

export interface CommandDescription {
  name: string;
  /** Non-option path selecting this command, e.g. ["query", "reverse"]. */
  path: string[];
  description: string;
  arguments: ArgumentDescription[];
  options: OptionDescription[];
  /** Whether this command declares a long `--json` option. */
  acceptsJson: boolean;
  commands: CommandDescription[];
}

/** A single flag as it appears on `Command.options`, projected. */
function describeOption(option: Option): OptionDescription {
  return {
    flags: option.flags,
    long: option.long ?? null,
    short: option.short ?? null,
    description: option.description,
    takesValue: Boolean(option.required || option.optional || option.variadic),
    required: Boolean(option.mandatory),
    choices: option.argChoices ? [...option.argChoices] : null,
    default: option.defaultValue ?? null,
  };
}

/**
 * The commander program registers a synthetic `help` command; it is not part of
 * the CLI's authored surface, so both this walk and completion's skip it.
 */
function authoredChildren(command: Command): Command[] {
  return command.commands.filter((child) => child.name() !== "help");
}

function describeCommand(
  command: Command,
  path: string[],
): CommandDescription {
  const options = command.options.map(describeOption);
  return {
    name: command.name(),
    path,
    description: command.description(),
    arguments: command.registeredArguments.map((argument) => ({
      name: argument.name(),
      required: argument.required,
      variadic: argument.variadic,
    })),
    options,
    acceptsJson: options.some((option) => option.long === "--json"),
    commands: authoredChildren(command).map((child) =>
      describeCommand(child, [...path, child.name()]),
    ),
  };
}

/**
 * Describe a command and every command nested under it. The returned node is
 * the given command's own description (path `[]`), with its children nested, so
 * spreading it yields `{ name, path, options, commands, … }`.
 */
export function describeCommandTree(command: Command): CommandDescription {
  return describeCommand(command, []);
}
