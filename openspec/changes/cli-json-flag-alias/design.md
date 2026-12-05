## Context

See `../CLI-SYMMETRY-SURVEY.md` — finding 3.

`matrix` selects its output from `options.format === "json"` (`src/cli.ts:443`); `process` from `options.format === "json"` (`:340`). Both declare `-f, --format <format>` with a default (`html` for `process`, `csv` for `matrix`).

`query` (`:1124`), `supersession` (`:1556`), `diff` (`:1636`), and `diff-graphs` (`:1707`) declare `--json` as a boolean.

## Goals / Non-Goals

**Goals:**
- `--json` works on `matrix` and `process`.
- `-f json` keeps working.
- A deterministic precedence when both are given.

**Non-Goals:**
- Removing or deprecating `-f json`. It stays; `--json` is additive.
- Changing the four commands that already take `--json`.
- Unifying `-f`'s other values — `--json` only concerns JSON.

## Decisions

### `--json` wins over `-f`

`matrix --json -f csv` is contradictory. `--json` names the format and nothing else, so it decides; `-f` is the general escape hatch for csv/html. Implemented as: `const format = options.json ? "json" : options.format`.

**Alternative considered:** error when both are given. Rejected — a wrapper script that appends `--json` to a base command should not have to strip the base `-f`; the flag overriding the format is the least surprising rule and the one the other commands' boolean flag implies.

### Boolean flag, not a new `-f` value

`--json` is a boolean, matching the four commands that already have it, rather than teaching `-f` a new alias. Keeps the two mechanisms distinct: `-f <format>` for a specific format, `--json` for "machine-readable, please".

## Risks / Trade-offs

- **[Two flags for one behaviour on two commands]** → The pair is accepted, not merged; `-f json` is retained for compatibility, and `--json` is the flag every other command uses. Documented precedence removes the ambiguity.
- **[A user sets both expecting `-f` to win]** → The spec states `--json` wins; the help text and reference entry say so too.
