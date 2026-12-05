## Context

See `../CLI-SYMMETRY-SURVEY.md` — finding 2.

`validate` (`src/cli.ts:478`) branches `if (options.input || playbook) { … } else { console.log("No input specified, validating current graph...") }` and falls through to exit 0. The else branch cannot be useful: the command has no way to be handed a graph other than `-i` or a playbook, so it always validates nothing.

`stats` (`:937`) and `seed` (`:1050`) both check `if (!options.input && !playbook) { console.error("Error: Provide -i <dir> or a playbook path"); process.exit(1); }`.

## Goals / Non-Goals

**Goals:**
- `validate` with no input exits non-zero, with the same message shape as `stats` and `seed`.
- `-i <dir>` with zero items still exits 0.

**Non-Goals:**
- Adding a playbook or snapshot to `validate` — it already takes a playbook (change `playbook-input-for-matrix-validate-query`); snapshot stays out (survey, "Deliberately left as-is").
- Unifying the message text across all commands — `stats`/`seed`/`validate` will match; the `matrix`/`query` variants differ by context and are not in scope.

## Decisions

### Delete the else branch's success, don't add a guard

The cleanest expression is to remove the misleading note and exit non-zero in its place, matching `stats`/`seed`. Adding a separate guard before the branch would leave the dead branch in place.

### Zero items in an explicit directory is still a pass

`validate -i <dir>` on a directory whose files define no items reports a zero-item summary and exits 0. This is deliberate — an explicitly chosen empty directory is "nothing to validate", not a missing input, and it is the scaffolded-project case. The fail-closed rule applies only to the *absence* of a source.

## Risks / Trade-offs

- **[A caller relied on the exit-0 note]** → It was relying on a bug; the note was never an input. The build-time equivalent (the Antora extension) is unaffected — this is CLI-only.
- **[CI pipelines that run bare `validate` start failing]** → Intended and correct: that pipeline was validating nothing. The fix is one token (`-i <dir>`), and the error names it.
