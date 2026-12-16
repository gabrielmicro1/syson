---
name: model
description: Write the first SysML v2 model or fix it, one level at a time, with mechanical checks and a separate AI reviewer; the engineer decides when to stop.
disable-model-invocation: true
argument-hint: "[model name] [focus: a level, checklist section or keyword]"
---

# Model: write, review, fix

Arguments: `$ARGUMENTS`. A first word naming a model in `project.yaml` picks it; the rest is the focus. Talk to the engineer in their language; files in English.

## 0. Load

1. Read `project.yaml`. Look only in the current folder and above it, never elsewhere. If it is missing, say so and point to `/sysml:intake`; stop. Several models and none named: ask which one.
2. Read `models/<m>/CLAUDE.md`, `intake.md`, `decisions.md`, the files in `inputs/`, the newest entries of `CHANGELOG.md`, the newest files in `reviews/`, and `playbook/lessons_log.md`. No `intake.md`: point to `/sysml:intake`.
3. Invoke the `sysml:sysml-v2-modeling` skill. Read only the sections of `${CLAUDE_PLUGIN_ROOT}/playbook/golden_model_checklist.md` for the level in hand, and `${CLAUDE_PLUGIN_ROOT}/playbook/lessons_general.md`.
4. Never read a large model whole: Grep, then read line ranges.

## 1. Pick the step

One level at a time: concept, then logical (system), then physical; a thin slice of one function first. State the step, which model file it touches, and wait for "ok".

Questions deferred from intake, asked before writing the level and recorded in `decisions.md` and the ConOps:
- Before the logical level: C6 (when two functions meet on an output, which wins) and C9 (each open behaviour choice: situation, options, consequence, recommendation).
- Before the physical level: D2 to D5 (which module runs the decision logic; what is wired and what comes over a network; who publishes each datum on which bus; how new modules are powered). Then complete the E/E `.dot` and render it; if `dot` is missing, say so and keep the `.dot`.

Open questions of a level go to the engineer together, each with a recommended default and the rule behind it; where one rule settles a class of cases, propose the rule and not one question per case. A level does not start while its deferred intake questions have no recorded answer from the engineer.

Carry one thin slice through every level in scope before iterating a level to closure, and start the next level as soon as the current one has no open critical finding.

## 2. Write

- No base model: write the file named in `project.yaml` from the ConOps, following the checklist, the modelling skill and the names in the model rules (`models/<m>/CLAUDE.md`). Fill `package` and `system_usage` in `project.yaml` when you write the system. Ask one "ok" for the level, not one per slice.
- Changing an existing model (extension or revision): follow `${CLAUDE_PLUGIN_ROOT}/playbook/workflow_checklist.md` (E1.1 to E1.6): name the baseline commit, keep IDs, list expected changes. Copy the file to `models/<m>/history/` before a large rewrite. A frozen golden under `tasks/` is never edited.
- Values you cannot source get a `comment OpenPoint`. Design choices go to the engineer, then to `decisions.md`.
- Before creating a definition, Grep for one to reuse or specialise.
- A fix applies a recorded decision exactly. Anything beyond it is written as a marked proposal, and a proposal never replaces a decided row. Only the engineer changes a decision row, with the date.

## 3. Check

All from the project root, with the plugin's tools:

```bash
python -I "${CLAUDE_PLUGIN_ROOT}/tools/check_model.py" --model <m>
python -I "${CLAUDE_PLUGIN_ROOT}/tools/check_references.py" <model file>
python -I "${CLAUDE_PLUGIN_ROOT}/tools/diff_sysml_extension.py" <baseline> <model file>
python -I "${CLAUDE_PLUGIN_ROOT}/tools/diff_links.py" <baseline> <model file>
```

The two diffs apply only when the model extends or revises a delivered or frozen base file, not to a fix round after a review. These are not parsers. The parse gate is the OMG Pilot, the platform's parser: `python -I "${CLAUDE_PLUGIN_ROOT}/tools/pilot/pilot_check.py" <model file>`, 0 errors (warnings are listed, they do not fail it). Without Pilot installed, say that syntax was not parser-checked. OpenSysML `-strict` reports some Pilot warnings as errors; it is not the gate. Fix errors, add a `CHANGELOG.md` entry, commit `model(<m>): ...`.

From the logical level on, once the model has behaviour, run every scenario in `models/<m>/inputs/scenarios/` with OpenSysML as `${CLAUDE_PLUGIN_ROOT}/playbook/scenarios.md` says, and write `reviews/scenarios_<level>_r<N>.md` with a viewer page per scenario (`--html`); give the engineer the page paths, it is how they see the model work. Fix failing rows before the review. Physical-level rounds run them all again; a row that passed before and fails now is a regression.

Before the commit: after a value or a claim changed, search the whole project for the old value and its identifiers (notes, decision rows, change log, other levels) and update or remove each copy in the same step; then compare each change-log claim (counts, done and not done, files changed) with the diff.

## 4. Review

One AI review per level by default.

1. Record the file hash: `git hash-object <model file>`.
2. Launch the `sysml:model-reviewer` agent with: model name and file, level, focus, ConOps and E/E paths, round number N (one more than the highest existing `review_<level>_r*.md`), the scenario timelines of the round, baseline commit if any. A re-review gets only the changed elements and the open findings.
3. While it runs, tell the engineer how to open the model (SysON: `${CLAUDE_PLUGIN_ROOT}/tools/syson/README.md`; other tools: the file path) and offer `/sysml:syson-walkthrough` for the level: it opens SysON in Chrome and guides them view by view, read-only. Their edits come back through `/sysml:model-review`.
4. When it returns, check `git hash-object` is unchanged; if not, show the diff and restore with their consent.

## 5. Merge and fix

Merge the findings of `reviews/review_<level>_r<N>.md` with the engineer's. Show: finding, why it is wrong, proposed fix. Fix what they accept, run section 3 again. The writer never passes its own fix: a fixed finding counts as closed only when the reviewer passes it in a re-review. A re-review also looks for regressions: for each element the fix round touched, it checks the conditions that element passed before, not only the finding the fix was meant to close.

Fix all critical and major findings of a review in a single fix round; splitting them into batches multiplies the rounds.

## 6. Report and ask

Show the round number, what remains open, what was not verified, and your recommendation (another round, next level, or stop). Then ask whether to continue. There is no round limit; the engineer decides. Before asking for a third round in the same stage, or as soon as a second round lands in the same finding, launch the `sysml:pragmatist` agent (stage, goal in one sentence, the review files of every round, what another change voids) and show its verdict with the question. A level the engineer closes is noted in `CHANGELOG.md`.

A lesson that applies to this project goes to `playbook/lessons_log.md` (newest first). When all levels in scope are closed, name the next command: `/sysml:prompt-generation`.

Before a level is closed the checklist is scored in full once, by a fresh reviewer that has not seen the earlier rounds. When no critical or major finding is open, offer to close the level instead of running further rounds on minors.
