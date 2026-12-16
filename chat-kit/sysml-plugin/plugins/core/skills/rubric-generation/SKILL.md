---
name: rubric-generation
description: Write the SysmlGym rubric from the approved prompt, have an independent agent run Task QC and prove the golden passes, and record the engineer's approval.
disable-model-invocation: true
argument-hint: "<task name>"
---

# Task rubric

Task `tasks/$ARGUMENTS/`. No argument or an unknown one: list `tasks/` and ask. No `project.yaml`: point to `/sysml:intake`. No prompt or golden yet: point to `/sysml:prompt-generation` and stop. Talk to the engineer in their language; files in English.

## 1. Load

1. `<P>` = the latest `prompt/<t>_prompt_v<P>.txt` (ask if the engineer says the platform text differs: sources must match what the solver sees).
2. `<G>` = the golden named in `prompt/<t>_files_v<P>.md`, not simply the latest.
3. Invoke the skills `sysml:sysmlgym-rubric-builder`, `sysml:sysmlgym-model-weakness-catalogue` and `sysml:sysmlgym-task-qc` (platform limits).
4. Read the prompt, every file in `inputs/`, the golden (Grep and line ranges if large), `reviews/`, the previous rubric and `playbook/lessons_log.md`.

If the last prompt QC failed, or `gates.md` shows the task as not to be continued: say so, ask whether to go on, and record the answer as a row in `gates.md`.

## 2. Candidates

Show a table: candidate item, category (modelling correctness, engineering depth, engineering correctness), weakness it targets, expected pass rate (all, most, few) and whether a model has been seen to fail it (or "untested"), golden lines that meet it, and a second valid design that would also pass. Drop or lower the items every model is expected to pass (`sysmlgym-rubric-builder`, What a rubric is for). A long table may go to `reviews/candidates_v<R>.md`. Wait for the engineer's comments.

## 3. Write

- `rubric/<t>_rubric_v<R>.json`: the full list. `<R>` is the highest existing plus one, independent of `<P>`; a re-issue adds a letter; never overwrite.
- `golden/<t>_worked_solution_v<P>.txt` (add a letter if it exists): how the golden meets each item.

Grade only what the prompt and inputs decide. Typed attributes may be required; one particular design may not.

```bash
python -I "${CLAUDE_PLUGIN_ROOT}/tools/check_rubric.py" tasks/<t>/rubric/<t>_rubric_v<R>.json tasks/<t>/prompt/<t>_prompt_v<P>.txt tasks/<t>/inputs/*.md tasks/<t>/inputs/*.sysml
```

Leave out the `*.sysml` pattern if the task has no such input. Fix every FAIL; never check quotes by eye.

## 4. QC and Gate 1

You wrote the rubric, so you do not walk Gate 1. Launch the `sysml:task-qc-reviewer` agent with: task folder, mode `full` (the 14 checks and the Gate 1 walk), and the exact prompt, inputs, golden, worked solution and rubric paths. It writes `reviews/qc_rubric_v<R>_r<K>.md` and `reviews/gate1_rubric_v<R>_r<K>.md`. Gate 1 passes only with every reward met and no penalty fires.

Show the findings as a table (item, finding, current text, proposed text). If the golden fails an item, offer a rubric rewording or a golden fix (`/sysml:model`, then freeze again) and let the engineer choose. Apply what is agreed and re-check. At most two QC rounds. When the second round lands in the same finding as the first, launch the `sysml:pragmatist` agent and show its verdict with the result. After the second round, write its result as a row in `gates.md` and stop: the engineer decides.

## 5. Engineer approval

Build the review page again with the rubric: `python -I ${CLAUDE_PLUGIN_ROOT}/tools/task_review_page.py tasks/<t>` (add `--extra <file>` for a findings or mapping document the engineer should judge), and give its path. Show: item count, penalty count, Gate 1 result, remaining findings and what was not verified. Ask the engineer to approve the task. Record the answer (approved, not approved, with reason), the date, whether the golden was parser-checked, and the prompt, golden and rubric versions as a row in `tasks/<t>/gates.md` (template `${CLAUDE_PLUGIN_ROOT}/templates/gates.md`). Never write an approval the engineer did not give. A later change to prompt, golden or rubric voids it.

## 6. Finish

Add project lessons to `playbook/lessons_log.md`; commit only the files you wrote: `task(<t>): rubric v<R>`. Loading on the platform needs the recorded approval. Suggest `/sysml:retro`.
