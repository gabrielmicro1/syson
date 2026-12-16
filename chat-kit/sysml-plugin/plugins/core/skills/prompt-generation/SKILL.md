---
name: prompt-generation
description: Bring the ConOps and E/E diagram up to date, freeze the golden model, write the SysmlGym task prompt and input files, and have them checked.
disable-model-invocation: true
argument-hint: "<task name> [model name]"
---

# Task prompt and input files

Arguments: `$ARGUMENTS` = `<t> [<m>]`: task folder `tasks/<t>/`, model `<m>` from `project.yaml`. Work from the project root (current folder or above). No `project.yaml`: point to `/sysml:intake`. No task name, or several models and none named: ask. Talk to the engineer in their language; files in English.

## 1. Scope

Read `models/<m>/intake.md`, `decisions.md`, `CHANGELOG.md`, `inputs/` and the newest `reviews/`. State which functions and levels the task covers and what the solver receives (ConOps and E/E only, base plus new ConOps, or a weak model). If the model holds more than the task's scope, ask which commit or file is the golden; never take the whole living model for a narrower task. If the level is not recorded as closed in `CHANGELOG.md`, or critical or major review findings are open: say so, ask whether to go on, and record the answer as a row in `tasks/<t>/gates.md` (create it from `${CLAUDE_PLUGIN_ROOT}/templates/gates.md`).

Extension or revision tasks have a **delivered base file**: `inputs/<t>_base_v<N>.sysml`. Changes to existing elements are made in it before it is delivered, without revealing the solution; the golden is that delivered base plus additions only (`diff_sysml_extension.py <base> <golden>` shows nothing removed, modified or renamed).

## 2. Resync the inputs

Compare the ConOps and E/E diagram with the model and `decisions.md`: every value, owner, scenario and decision a rubric could grade is either stated or deliberately open. Include the physical facts still missing from intake (complete the E/E). Show the diff of the ConOps and `.dot` and wait for the engineer to approve it before freezing anything. Record in `decisions.md` what is left open on purpose.

## 3. Freeze

Copy the approved golden to `tasks/<t>/golden/<t>_golden_v<G>.sysml` (new only if it differs from the highest-numbered one; otherwise reuse it and say so). Run:

```bash
python -I "${CLAUDE_PLUGIN_ROOT}/tools/check_model.py" tasks/<t>/golden/<t>_golden_v<G>.sysml
```

0 errors required. Every scenario passes on the golden (`${CLAUDE_PLUGIN_ROOT}/playbook/scenarios.md`). Parse the golden with the platform's parser, the OMG Pilot: `python -I "${CLAUDE_PLUGIN_ROOT}/tools/pilot/pilot_check.py" <model file>`, 0 errors. Without Pilot installed, say the golden is not parser-checked: an answer that does not parse scores 0 %.

## 4. Write

Invoke the `sysml:sysmlgym-prompt-and-files` skill and follow it. Read `playbook/lessons_log.md`. Do not open the latest rubric until the draft is written.

| File in `tasks/<t>/` | Content |
|---|---|
| `prompt/<t>_prompt_v<N>.txt` | outcome-only prompt, the exact text pasted on the platform |
| `prompt/<t>_files_v<N>.md` | one row per uploaded file (name, description, source) and the golden version this prompt pairs with |
| `inputs/<Feature>_ConOps.md` | copy of the approved ConOps |
| `inputs/<Feature>_EE_Architecture.dot` and `.png` | approved diagram and render; if `dot` is missing, say so, do not ship an old PNG, and state in the files record what the solver receives instead |
| `inputs/<t>_base_v<N>.sysml` | extension or revision only |
| `inputs/scenarios/*.md` | copies of the approved scenarios; the prompt names the boundary signals they drive |

Versions: golden, prompt and rubric numbers are independent, each the highest existing plus one. Never overwrite a version file; a re-issue of the same version adds a letter (`_v3b`).

No golden element names, IDs or rubric traps in the prompt or inputs.

Then build the review page: `python -I ${CLAUDE_PLUGIN_ROOT}/tools/task_review_page.py tasks/<t>` writes `tasks/<t>/reviews/task_review.html` (the prompt, every file of the files record, each ConOps section with a verdict and a comment box, and the rubric once it exists). Give the engineer its path: it is how they read what the solver receives and send their comments back in one paste.

## 5. QC

Launch the `sysml:task-qc-reviewer` agent with: task folder, mode `prompt` (checks 1 to 5, plus 11 and 12 if a rubric exists for this prompt), and the exact prompt, golden and input paths. It writes `tasks/<t>/reviews/qc_prompt_v<N>_r<K>.md`. For each major finding propose the fix, apply after the engineer agrees, and re-check. At most two QC rounds. When the second round lands in the same finding as the first, launch the `sysml:pragmatist` agent and show its verdict with the result. After the second round, write its result as a row in `gates.md` and stop: the engineer decides. You never mark your own text as passed.

## 6. Finish

Say that a prompt change means the rubric must be redone or re-checked and platform results restart. Add project lessons to `playbook/lessons_log.md`, commit only the files you wrote: `task(<t>): prompt v<N>`. Next: `/sysml:rubric-generation <t>`.
