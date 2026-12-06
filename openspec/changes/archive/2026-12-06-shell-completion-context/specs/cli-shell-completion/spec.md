## MODIFIED Requirements

### Requirement: Generate shell completion scripts
The CLI SHALL provide a `completion` command that emits a completion script to standard output for each supported shell: Bash, Zsh, and Fish.
The generated script SHALL offer candidates valid at the current cursor position: the subcommands and options registered for the command already entered on the line, rather than the full command tree.

#### Scenario: Generate a script for a supported shell
- **WHEN** a user runs `antora-tracer completion <shell>` with `bash`, `zsh`, or `fish`
- **THEN** the CLI writes a completion script for that shell to standard output
- **AND** the output is usable by that shell's completion mechanism

#### Scenario: Candidates follow the entered subcommand
- **WHEN** a user completes a word after a subcommand, for example `antora-tracer process <TAB>`
- **THEN** the offered candidates are the options and subcommands registered for that subcommand
- **AND** commands registered only at other positions are not offered

#### Scenario: Reject an unsupported shell
- **WHEN** a user requests completion for a shell other than Bash, Zsh, or Fish
- **THEN** the CLI reports the supported shells and exits unsuccessfully

## ADDED Requirements

### Requirement: Complete filesystem paths
The generated completion SHALL complete filesystem paths for options that take a path, and SHALL fall back to path completion when no registered candidate matches the word being completed.

#### Scenario: Complete a path-valued option
- **WHEN** a user completes the value of a path-valued option such as `-i/--input`, `-o/--output`, `--config`, `--templates`, `--document`, or a `[playbook]` argument
- **THEN** the shell offers filesystem paths at that position

#### Scenario: Fall back to paths when nothing matches
- **WHEN** no registered command or option candidate matches the word being completed
- **THEN** the shell completes filesystem paths instead of offering nothing

### Requirement: Complete option values with fixed choices
The CLI SHALL declare a fixed set of choices on options and arguments whose values are not project-dependent, and the generated completion SHALL offer exactly those choices, for each supported shell.
Declaring choices on such an option SHALL also reject a value outside the set.

#### Scenario: Complete a fixed-choice option value
- **WHEN** a user completes the value of an option with a fixed choice set, such as `--format` or the `completion <shell>` argument
- **THEN** the shell offers exactly the declared values for that option

#### Scenario: Reject a value outside a fixed-choice set
- **WHEN** a user passes a value outside a fixed-choice option's declared set, such as `--format xml`
- **THEN** the CLI reports the allowed choices and exits unsuccessfully

### Requirement: Complete configurable option values as hints
For options whose values are project-dependent and therefore cannot be validated, the generated completion SHALL offer known values as hints without restricting input, so a project-defined value remains accepted.

#### Scenario: Offer hints for a configurable option
- **WHEN** a user completes the value of an option such as `--preset`, `--relation`, or `--type`
- **THEN** the shell offers the known values as candidates
- **AND** the user can still enter a value that is not among them

#### Scenario: Configurable value is not rejected
- **WHEN** a user passes a project-defined value such as a custom relation or a custom matrix name to `--relation` or `--type`
- **THEN** the CLI accepts it and does not report it as invalid

### Requirement: Fish completes options as options
The generated Fish completion SHALL register options as option completions, so that long and short flags are offered as options rather than as bare arguments.

#### Scenario: Fish offers options
- **WHEN** a user completes a flag in Fish, for example `antora-tracer --<TAB>`
- **THEN** Fish offers the registered long and short options as options
