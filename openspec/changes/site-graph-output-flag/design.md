## Context

See `../CLI-SYMMETRY-SURVEY.md` — finding 5.

`site-graph` (`src/cli.ts:1676`) declares `.option("-o, --out <path>", "Write the snapshot to a file (defaults to stdout)")`. `matrix` (`:401`), `seed` (`:1056`), `export neo4j` (`:883` area), and `preset init` (`:668`) all use `-o, --output`.

The short flag `-o` is already identical across all of them; only the long form differs.

## Goals / Non-Goals

**Goals:**
- `site-graph` spells its long output flag `--output`.

**Non-Goals:**
- Unifying the *meaning* of `--output` across commands. `matrix`/`seed`/`site-graph` write a file; `export neo4j`/`preset init` write a directory. That difference is real and stays — only the spelling unifies.
- Keeping `--out` as a hidden alias. Two spellings is the problem.

## Decisions

### Rename, not alias

Commander's `.option` accepts one long name; a hidden second would defeat the point (two spellings to document and grep for). `-o` is untouched, so the only affected caller is one that typed `--out` in full.

**Alternative considered:** add `--output` as an alias and keep `--out` working. Rejected — it leaves the drift in place while adding a third thing to explain.

### Breaking, and recorded as such

This is the only one of the five findings that breaks an existing invocation. The rename is noted in the `site-graph` reference entry and the `CHANGELOG.md` `### Changed` section for the next release, so a consumer reading the changelog sees exactly one break.

## Risks / Trade-offs

- **[A script using `--out` breaks]** → `-o` is unaffected; the long form appears in one reference page and one how-to, both updated in the same change. The command is recent, so the blast radius is small.
- **[The five proposals are implemented out of order]** → This is the one to release on its own, so its break is not entangled with four non-breaking tweaks (this is why the set was split — see the survey).
