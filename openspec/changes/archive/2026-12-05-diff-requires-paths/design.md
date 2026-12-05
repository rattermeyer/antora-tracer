## Context

See `../CLI-SYMMETRY-SURVEY.md` — finding 4.

`diff` (`src/cli.ts:1633`) declares `.option("--from <path>", "Baseline input file or directory", ".")` and `.option("--to <path>", "Changed input file or directory", ".")` — non-required, both defaulting to `.`. Bare `antora-tracer diff` therefore diffs `.` against `.`, prints `No changes.`, and exits 0.

`diff-graphs` (`:1705`) uses `.requiredOption("--from <path>", …)` and `.requiredOption("--to <path>", …)`.

## Goals / Non-Goals

**Goals:**
- A `diff` with a missing path exits non-zero, naming the missing option.
- Two-path behaviour, including `--json`, is unchanged.

**Non-Goals:**
- Changing `diff`'s position-vs-option model (`--from`/`--to`, not `-i`) — it compares two inputs, so `-i` does not fit.
- Changing `diff-graphs`, which is already correct.

## Decisions

### `.requiredOption`, matching `diff-graphs`

The sibling command already solved this the right way. `diff` adopts the same declaration; commander then errors on the missing option with a consistent message and exit code, and no action code is needed.

**Alternative considered:** keep the default and warn when `--from` equals `--to`. Rejected — a warning on stdout would still exit 0, which is the failure mode being removed; and a legitimate `--from . --to .` self-comparison would be indistinguishable from a mistake.

### Self-comparison stays possible

A user who genuinely wants to compare a tree with itself passes `--from . --to .` explicitly, which `.requiredOption` accepts. The guard is against *absence*, not against the current directory as a value.

## Risks / Trade-offs

- **[A convenience default is lost]** → Bare `diff` no longer means "compare the tree to itself". That default was never useful (the result is always empty) and masked forgotten arguments; the explicit form is one token.
- **[CI jobs calling bare `diff` start failing]** → Intended: they were producing a vacuous pass. The error names the missing option.
