/** A single flag as it appears on `Command.options`, projected. */
function describeOption(option) {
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
function authoredChildren(command) {
    return command.commands.filter((child) => child.name() !== "help");
}
function describeCommand(command, path) {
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
        commands: authoredChildren(command).map((child) => describeCommand(child, [...path, child.name()])),
    };
}
/**
 * Describe a command and every command nested under it. The returned node is
 * the given command's own description (path `[]`), with its children nested, so
 * spreading it yields `{ name, path, options, commands, … }`.
 */
export function describeCommandTree(command) {
    return describeCommand(command, []);
}
