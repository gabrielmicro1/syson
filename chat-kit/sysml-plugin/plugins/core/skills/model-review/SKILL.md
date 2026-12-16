---
name: model-review
description: After the engineer edits a model by hand or in a modelling tool, work out what changed, explain it, apply it and record it.
disable-model-invocation: true
argument-hint: "[edited .sysml, or tool export file/folder; default: uncommitted changes]"
---

# Understand the engineer's changes

Arguments: `$ARGUMENTS`. Talk to the engineer in their language. Read `project.yaml` from the current folder or above, never elsewhere (missing: point to `/sysml:intake`; several models and no way to tell which: ask). Invoke the `sysml:sysml-v2-modeling` skill. Put temporary files outside the project's model folders.

## 1. Baseline and candidate

| Situation | Baseline | Candidate |
|---|---|---|
| Uncommitted text edit | `git show HEAD:<model file>` | the working file |
| Committed text edit | the commit before it (check `git log`) | the working file |
| Tool export | the file that was imported into the tool, normally HEAD | the export |

If none fits, ask which file and which baseline.

If the engineer reviewed with `/sysml:syson-walkthrough`, read its notes (`reviews/walkthrough_<level>_r<N>.md`) first: they record the wanted changes and the reason in the engineer's words, so use them to state the intent in section 3. They are not a candidate; the edited file or export is.

A tool export may lose or rewrite text. For SysON only (comments, `dependency` statements and metadata are lost, see `${CLAUDE_PLUGIN_ROOT}/tools/syson/README.md`), normalise both sides with the same tool before comparing:

```bash
python -I "${CLAUDE_PLUGIN_ROOT}/tools/normalise_syson_export.py" <input> [--wrap <Package>] -o <out.sysml>
```

For another tool, compare a no-edit export first, if the engineer has one, to see what the tool changes by itself; otherwise say which differences may be the tool's.

## 2. Compare

`python -I "${CLAUDE_PLUGIN_ROOT}/tools/diff_sysml_extension.py" <baseline> <candidate>` lists definitions, requirements, use cases and views added, removed, modified or renamed, and dangling references. It does not track part, port or action usages: read the plain diff too.

## 3. Report

1. Summary: what changed and the intent you infer.
2. Table: element (qualified name, ID), kind of change, detail.
3. Impact: dangling references; `dependency`, `satisfy`, `allocate` or `expose` lines pointing at old names (an export may not show them); IDs reused or renumbered; breaks of `models/<m>/CLAUDE.md`.
4. Questions where the intent is unclear. Wait for the answers.

## 4. Apply

Text edit: it is already in the file. Export: never use it as the source; after the engineer confirms the summary, re-apply each real change by hand to the model, keeping dependencies, comments and metadata, and confirm with the diff that nothing is left. Then run `python -I "${CLAUDE_PLUGIN_ROOT}/tools/check_model.py" --model <m>` and report it.

## 5. Record

Add a `CHANGELOG.md` entry ("Manual change by the engineer: ...", why), keep an export under `models/<m>/history/`, and commit only the model folder: `review(<m>): ...`. A lesson for this project goes to `playbook/lessons_log.md`.

## 6. Offer a review

Ask whether to have `/sysml:model` review the changed area, the whole level, or neither.
