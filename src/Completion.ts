/**
 * Shell completion generation.
 *
 * Builds completions from the registered Commander command tree so the tree
 * stays the single source of truth. Emits position-aware scripts for Bash, Zsh,
 * and Fish: candidates are the subcommands and options valid after the command
 * already entered, path-valued options complete filesystem paths, and options
 * whose value set is intrinsic to the CLI offer exactly their choices.
 *
 * Options whose value set comes from configuration (`--preset` built-ins,
 * `--relation`, `--type`) are offered as hints only: Commander's `.choices()`
 * would reject a project-defined value, so those are not declared there.
 */
import { type Command, type Option, program } from "commander";
import { BUILT_IN_PRESETS } from "./config/TraceabilityConfig.js";

export const completionShells = ["bash", "zsh", "fish"] as const;
export type CompletionShell = (typeof completionShells)[number];

/** Options that name a filesystem path, so their value completes paths. */
export const PATH_OPTIONS: Record<string, true> = {
  "--input": true,
  "--output": true,
  "--config": true,
  "--templates": true,
  "--snapshot": true,
  "--document": true,
  "--from": true,
  "--to": true,
  "--playbook": true,
};

/** Common relation names, offered for `--relation` without restricting input. */
const COMMON_RELATIONS = [
  "addresses",
  "addressed_by",
  "verifies",
  "verified_by",
  "refines",
  "refined_by",
  "depends_on",
  "supersedes",
  "validates",
  "implements",
  "documents",
  "derived_from",
  "allocated_to",
  "conflicts_with",
  "covers",
  "traces_to",
];

/** Common matrix names, offered for `--type` without restricting input. */
const COMMON_MATRIX_NAMES = [
  "requirements-to-design",
  "requirements-to-tests",
  "design-coverage",
  "test-coverage",
  "all-traceability",
  "traceability-chain",
  "impact-analysis",
  "uncovered-requirements",
  "blocked-stories",
];

const VALUE_HINTS: Record<string, string[]> = {
  "--preset": [...BUILT_IN_PRESETS],
  "--relation": COMMON_RELATIONS,
  "--type": COMMON_MATRIX_NAMES,
};

/** Positional values by command path ("preset show"), offered as candidates. */
const POSITIONAL_HINTS: Record<string, string[]> = {
  completion: [...completionShells, "install"],
  "preset show": [...BUILT_IN_PRESETS],
  "preset init": [...BUILT_IN_PRESETS],
};

export interface CompletionContext {
  /** Non-option command path selecting this context, e.g. ["query","reverse"]. */
  path: string[];
  /** Names of subcommands registered directly under this command. */
  commands: string[];
  /** Every short and long flag valid on this command. */
  options: string[];
  /** Candidate values by flag (short and long), for value-taking options. */
  valuesByFlag: Map<string, string[]>;
  /** Flags whose value is a filesystem path. */
  pathsByFlag: Set<string>;
  /** Candidate values for positional arguments (enumerated ones only). */
  positionals: string[];
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

function optionFlags(option: Option): string[] {
  if (option.hidden) return [];
  return [option.short, option.long].filter((f): f is string => Boolean(f));
}

/** Collect one completion context per registered command, depth-first. */
export function collectContexts(
  command: Command,
  path: string[] = [],
  out: CompletionContext[] = [],
): CompletionContext[] {
  const context: CompletionContext = {
    path,
    commands: [],
    options: [],
    valuesByFlag: new Map(),
    pathsByFlag: new Set(),
    positionals: [],
  };

  for (const child of command.commands) {
    if (child.name() === "help") continue;
    context.commands.push(child.name());
  }

  for (const option of command.options) {
    const flags = optionFlags(option);
    if (flags.length === 0) continue;
    context.options.push(...flags);
    const long = option.long ?? "";
    const choices = option.argChoices ?? VALUE_HINTS[long];
    if (PATH_OPTIONS[long] === true) {
      for (const flag of flags) context.pathsByFlag.add(flag);
    } else if (choices) {
      for (const flag of flags) context.valuesByFlag.set(flag, choices);
    }
  }

  for (const argument of command.registeredArguments) {
    if (argument.argChoices) context.positionals.push(...argument.argChoices);
  }
  context.positionals.push(...(POSITIONAL_HINTS[path.join(" ")] ?? []));
  context.positionals = unique(context.positionals);

  out.push(context);
  for (const child of command.commands) {
    if (child.name() === "help") continue;
    collectContexts(child, [...path, child.name()], out);
  }
  return out;
}

function candidates(
  context: CompletionContext,
  root: CompletionContext,
): string[] {
  return unique([
    ...context.commands,
    ...context.positionals,
    ...context.options,
    ...root.options,
    "-h",
    "--help",
  ]);
}

function mergedValues(
  context: CompletionContext,
  root: CompletionContext,
): Array<[string, string[]]> {
  return [...new Map([...root.valuesByFlag, ...context.valuesByFlag])];
}

function mergedPaths(
  context: CompletionContext,
  root: CompletionContext,
): string[] {
  return unique([...root.pathsByFlag, ...context.pathsByFlag]);
}

function valueScanFlags(contexts: CompletionContext[]): string[] {
  const flags = new Set<string>();
  for (const context of contexts) {
    for (const flag of context.valuesByFlag.keys()) flags.add(flag);
    for (const flag of context.pathsByFlag) flags.add(flag);
  }
  return [...flags].sort();
}

/** True when `context` is a child of `parent` and can nest command dispatch. */
function groupChildren(
  contexts: CompletionContext[],
): Map<string, CompletionContext[]> {
  const groups = new Map<string, CompletionContext[]>();
  for (const context of contexts) {
    if (context.path.length !== 2) continue;
    const key = context.path[0];
    groups.set(key, [...(groups.get(key) ?? []), context]);
  }
  return groups;
}

function bashBlock(
  context: CompletionContext,
  root: CompletionContext,
  indent: string,
): string[] {
  const out: string[] = [];
  const values = mergedValues(context, root);
  const paths = mergedPaths(context, root);
  if (values.length > 0 || paths.length > 0) {
    out.push(`${indent}case "$prev" in`);
    for (const [flag, list] of values) {
      out.push(
        `${indent}  ${flag}) COMPREPLY=( $(compgen -W '${list.join(" ")}' -- "$cur") ); return;;`,
      );
    }
    for (const flag of paths) {
      out.push(
        `${indent}  ${flag}) COMPREPLY=( $(compgen -f -- "$cur") ); return;;`,
      );
    }
    out.push(`${indent}esac`);
  }
  out.push(
    `${indent}COMPREPLY=( $(compgen -W '${candidates(context, root).join(" ")}' -- "$cur") )`,
  );
  out.push(`${indent}return`);
  return out;
}

function generateBash(
  contexts: CompletionContext[],
  root: CompletionContext,
): string {
  const scanFlags = valueScanFlags(contexts);
  const groups = groupChildren(contexts);
  const lines: string[] = [
    "_antora_tracer() {",
    "  local cur prev",
    '  cur="${COMP_WORDS[COMP_CWORD]}"',
    '  prev="${COMP_WORDS[COMP_CWORD-1]}"',
    `  local value_opts=" ${scanFlags.join(" ")} "`,
    "  local -a ctx=()",
    "  local i=1 w",
    "  while [[ $i -lt $COMP_CWORD ]]; do",
    '    w="${COMP_WORDS[i]}"',
    '    if [[ "$w" == -* ]]; then',
    '      [[ "$value_opts" == *" $w "* ]] && i=$((i + 1))',
    "    else",
    '      ctx+=("$w")',
    "    fi",
    "    i=$((i + 1))",
    "  done",
    '  local c0="${ctx[0]}" c1="${ctx[1]}"',
    '  case "$c0" in',
  ];

  const emit = (context: CompletionContext, indent: string) => {
    lines.push(...bashBlock(context, root, indent));
  };

  lines.push('    "")');
  emit(root, "      ");
  lines.push("      ;;");

  for (const context of contexts) {
    if (context.path.length !== 1) continue;
    lines.push(`    ${context.path[0]})`);
    const children = groups.get(context.path[0]) ?? [];
    if (children.length > 0) {
      lines.push('      case "$c1" in');
      lines.push('        "")');
      emit(context, "          ");
      lines.push("          ;;");
      for (const child of children) {
        lines.push(`        ${child.path[1]})`);
        emit(child, "          ");
        lines.push("          ;;");
      }
      lines.push("      esac");
      lines.push("      ;;");
    } else {
      emit(context, "      ");
      lines.push("      ;;");
    }
  }

  lines.push("  esac", "}");
  lines.push("complete -o default -F _antora_tracer antora-tracer", "");
  return lines.join("\n");
}

function zshBlock(
  context: CompletionContext,
  root: CompletionContext,
  indent: string,
): string[] {
  const out: string[] = [];
  const values = mergedValues(context, root);
  const paths = mergedPaths(context, root);
  if (values.length > 0 || paths.length > 0) {
    out.push(`${indent}case "$prev" in`);
    for (const [flag, list] of values) {
      out.push(
        `${indent}  ${flag}) candidates=(${list.map((v) => `'${v}'`).join(" ")});;`,
      );
    }
    for (const flag of paths) {
      out.push(`${indent}  ${flag}) _files; return;;`);
    }
    out.push(`${indent}esac`);
    out.push(
      indent +
        'if (( ${#candidates} )); then compadd -- "${candidates[@]}"; return; fi',
    );
  }
  out.push(
    `${indent}candidates=(${candidates(context, root)
      .map((c) => `'${c}'`)
      .join(" ")})`,
  );
  return out;
}

function generateZsh(
  contexts: CompletionContext[],
  root: CompletionContext,
): string {
  const scanFlags = valueScanFlags(contexts);
  const groups = groupChildren(contexts);
  const lines: string[] = [
    "#compdef antora-tracer",
    "local cur prev",
    'cur="${words[CURRENT]}"',
    'prev="${words[CURRENT-1]}"',
    `local value_opts=" ${scanFlags.join(" ")} "`,
    "local -a ctx candidates matches",
    "local i w",
    "for (( i=2; i<CURRENT; i++ )); do",
    '  w="${words[i]}"',
    '  if [[ "$w" == -* ]]; then',
    '    [[ " $value_opts " == *" $w "* ]] && (( i++ ))',
    "  else",
    '    ctx+=("$w")',
    "  fi",
    "done",
    'local c0="${ctx[1]}" c1="${ctx[2]}"',
    'case "$c0" in',
  ];

  const emit = (context: CompletionContext, indent: string) => {
    lines.push(...zshBlock(context, root, indent));
  };

  lines.push('  "")');
  emit(root, "    ");
  lines.push("    ;;");

  for (const context of contexts) {
    if (context.path.length !== 1) continue;
    lines.push(`  ${context.path[0]})`);
    const children = groups.get(context.path[0]) ?? [];
    if (children.length > 0) {
      lines.push('    case "$c1" in');
      lines.push('      "")');
      emit(context, "        ");
      lines.push("        ;;");
      for (const child of children) {
        lines.push(`      ${child.path[1]})`);
        emit(child, "        ");
        lines.push("        ;;");
      }
      lines.push("    esac");
      lines.push("    ;;");
    } else {
      emit(context, "    ");
      lines.push("    ;;");
    }
  }

  lines.push("esac");
  lines.push("if (( ${#candidates} )); then");
  lines.push('  for c in "${candidates[@]}"; do');
  lines.push('    [[ "$c" == "$cur"* ]] && matches+=("$c")');
  lines.push("  done");
  lines.push(
    '  if (( ${#matches} )); then compadd -- "${matches[@]}"; return; fi',
  );
  lines.push("fi");
  lines.push("_files", "");
  return lines.join("\n");
}

function fishFlag(option: Option): string {
  const parts: string[] = [];
  if (option.short) parts.push(`-s ${option.short.replace(/^-/, "")}`);
  if (option.long) parts.push(`-l ${option.long.replace(/^--/, "")}`);
  return parts.join(" ");
}

function fishOptionLine(
  option: Option,
  condition: string | undefined,
  valueList: string[] | undefined,
  isPath: boolean,
): string {
  const parts = ["complete -c antora-tracer"];
  if (condition) parts.push(`-n '${condition}'`);
  parts.push(fishFlag(option));
  if (isPath) {
    parts.push("-r -F");
  } else if (valueList) {
    parts.push(`-x -a '${valueList.join(" ")}'`);
  } else if (option.required || option.optional) {
    parts.push("-r");
  } else {
    parts.push("-f");
  }
  return parts.join(" ");
}

function generateFish(
  command: Command,
  contexts: CompletionContext[],
  root: CompletionContext,
): string {
  const lines = new Set<string>();
  const globalFlags = new Set(root.options);
  const rootCommand = findCommand(command, []);
  const commandByPath = new Map<string, Command>();
  for (const context of contexts) {
    const found = findCommand(command, context.path);
    if (found) commandByPath.set(context.path.join(" "), found);
  }

  const addOption = (option: Option, condition: string | undefined) => {
    const long = option.long ?? "";
    const valueList = option.argChoices ?? VALUE_HINTS[long];
    lines.add(
      fishOptionLine(option, condition, valueList, PATH_OPTIONS[long] === true),
    );
  };

  // Root options once, unconditioned: they are valid regardless of position.
  for (const option of rootCommand?.options ?? []) addOption(option, undefined);
  lines.add("complete -c antora-tracer -s h -l help -f");

  for (const context of contexts) {
    const command = commandByPath.get(context.path.join(" "));
    if (!command) continue;
    const name = context.path[context.path.length - 1];
    const condition =
      context.path.length === 0
        ? "__fish_use_subcommand"
        : `__fish_seen_subcommand_from ${name}`;

    for (const child of context.commands) {
      lines.add(
        `complete -c antora-tracer -f -n '${condition}' -a ${fishQuote(child)}`,
      );
    }
    if (context.positionals.length > 0) {
      lines.add(
        `complete -c antora-tracer -f -n '${condition}' -a '${context.positionals.join(" ")}'`,
      );
    }
    if (context.path.length === 0) continue;
    for (const option of command.options) {
      if (option.long && globalFlags.has(option.long)) continue;
      addOption(option, condition);
    }
  }

  return `${[...lines].join("\n")}\n`;
}

/** Locate the registered command at a non-option path, or undefined. */
function findCommand(command: Command, path: string[]): Command | undefined {
  let current: Command | undefined = command;
  for (const name of path) {
    current = current.commands.find((child) => child.name() === name);
    if (!current) return undefined;
  }
  return current;
}

function fishQuote(value: string): string {
  return `'${value.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;
}

/** Render the completion script for `shell` from `command`'s tree. */
export function generateCompletionScript(
  shell: CompletionShell,
  command: Command = program,
): string {
  const contexts = collectContexts(command);
  const root = contexts[0];
  if (shell === "bash") return generateBash(contexts, root);
  if (shell === "zsh") return generateZsh(contexts, root);
  return generateFish(command, contexts, root);
}
