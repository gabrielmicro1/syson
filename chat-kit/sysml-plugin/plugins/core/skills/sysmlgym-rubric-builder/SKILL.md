---
name: sysmlgym-rubric-builder
description: Use when writing or revising the scoring rubric of a SysmlGym (micro1) task.
user-invocable: false
---

# SysMLGym rubric builder

Platform limits (item cap, penalty minimum, bands) live in `sysmlgym-task-qc`; this skill adds our own targets on top.

## What a rubric is for

The rubric ranks models. An item that every capable model passes measures nothing and dilutes the items that do. Give each candidate an expected pass rate (all, most, few), from answers already reviewed or from the weakness catalogue. An item expected to pass for all models stays only if it grades a main deliverable of the prompt, and then at the lowest weight of its band; the points go to items that separate a model that goes to OEM depth and gets the behaviour right from one that only looks complete.

## Three categories, all scored

| Category | What it grades | How it is decided |
|---|---|---|
| Modelling correctness | The answer is valid SysML v2: it parses with the platform's parser without errors, names resolve, features are typed, no invented syntax | An answer that does not parse scores 0 % on the platform: the parse is a hard gate, not an item. The golden parses with Pilot (`tools/pilot/pilot_check.py`, 0 errors). Items grade the SysML quality a judge can see in the text |
| Engineering depth | The model is correctly modelled, meets the golden-model checklist and goes as deep as an OEM goes before sourcing from suppliers | Judge on the model |
| Engineering correctness | The model does what the use cases require: it passes the task's scenarios in the runtime | The golden runs every scenario in OpenSysML (evidence for Gate 1). Items grade the behaviour that decides each scenario step, from the model |

- The `context` of every item starts `Category: Modelling correctness.`, `Category: Engineering depth.` or `Category: Engineering correctness.`; `check_rubric.py` fails an item without it and a category with no reward.
- Every category has at least one critical reward, and no category holds nearly all the points.
- Every task has at least one scenario (see `sysmlgym-prompt-and-files`). A task with no behaviour that a scenario can run is not ready for a rubric.

## Item schema

`<t>_rubric_v<R>.json` is a JSON list; each object has exactly these keys (R is the rubric's own version number; the justification names the prompt version it quotes):

| Key | Content |
|---|---|
| `rank` | 1..n, consecutive, in the order below |
| `severity` | `critical` / `major` / `minor` |
| `weight` | integer in the band of its severity; negative for a penalty |
| `criterion` | `Title: one sentence`; the judge grades only this text |
| `passes_when` | when the criterion is satisfied; for a penalty, when the defect is present |
| `does_not_pass_when` | the complement, with no condition the criterion does not state |
| `source` | `Prompt: "<exact text>"` or `<file label>: "<exact text>"` (e.g. `ConOps: "…"`), an exact substring of the current prompt or of that input file |
| `justification` | why the result matters; examples go here, never in the criterion |
| `context` | starts with the category (`Category: Engineering depth.`), then notes for human reviewers; the judge does not read it, so no deciding rule goes here |

Order: severity (critical, major, minor), then signed weight descending, so within a band the largest reward comes first and the largest penalty last (4, 3, −3, −4, −5).

Bands: critical 6–10, major 3–5, minor 1–2; penalties use the same bands negated. Give high weights to consequential missing traceability, safety, interfaces or scope violations.

## Build the rubric

Target 25-35 items with at least 3 penalties (inside the platform cap of 70). Penalties are for prompt prohibitions and real defects.

1. Start from the engineering evidence the prompt and files ask for, then from the weakness catalogue. An item may only grade what the prompt or files decide; the rubric cannot add scope.
2. Prove the golden passes every reward and triggers no penalty, with line evidence.
3. Keep items that discriminate (a reviewed model failed it, or it targets a catalogued weakness). An item every evaluated model passes is dropped, or kept at the lowest weight of its band when it grades a main deliverable of the prompt.
4. Grade an observable result, not a preferred notation or solution: accept a guard or a state, `shall` or `require`, a flow or a typed interface, when each shows the outcome. For every critical or major item, sketch a second valid design and check that it passes. Requiring typed attributes (not values left as strings or prose) is SysML writing quality and is allowed.

Also:
- Split candidates into two groups ahead of weighting: asked for in plain words, and to be discovered. The first group is the floor; the points go to the second. Estimate what an easy, tidy answer would score, show it to the engineer, and recompute it after each change.
- An item on a hidden problem quotes the sentence of the inputs that the change breaks. With no such sentence, drop the item or lower it.
- One cause must not fail several items. Grade a property once where it is decided.
- Check that the base the solver receives meets each item on form or on depth. An item the base itself fails is failed by every answer that follows the form of the base.

## Wording rules

- One result per item: split "A and B" into two items.
- No examples, lists of extra cases, or "so…/because…" clauses in the criterion; put them in the justification.
- A penalty describes the bad condition ("A flow has no name"), not the absence of a good one. Do not keep a reward and its negation as a penalty: that is a mirror.
- Avoid scopes the judge cannot settle from the model ("key", "important", "multi-clause"); name the set (e.g. "the three hazards in the ConOps").
- `passes_when` and `does_not_pass_when` grade exactly the criterion; an empty-set clause ("or the model has no flows") belongs in the criterion if you want it.
- An item of the form "nothing is wrong about X" passes when the answer deletes X. The criterion states whether a missing X counts as a pass. When the files require X, word the item as "X is present and correct".
- Every source is checked as an exact substring after any prompt change: a rubric written against an older prompt silently fails QC check 8.
- A penalty for content beyond the inputs names the inputs ("absent from the attached model and from the input documents"). A closed list of what is allowed fires on everything a complete answer reuses.
- Universal items across a hundred or more elements tend to fail on the golden itself. Restrict the set to the subject of the task, state what stays unchecked, and ask a judge for all counter-examples on the golden ahead of Gate 1.
- An item that grades independence from a unit says what the independent path must not pass through.
- To grade that a behaviour works, ask for an output that the behaviour computes from an input which a modelled connection feeds. An item that accepts a requirement sentence passes answers that only describe the behaviour.
- When a reward that every model passes is turned into a penalty, keep one defect in it.
- A penalty that can fire on content the solver inherits from the frozen base is decided on purpose, and its context says how an answer avoids it.
- Pass conditions may rest on phrases in comments. Collect those phrases before editing a golden's comments; proving the code unchanged does not protect them.

## How the judge behaved (observed on the platform; re-check when it changes)

- It reads only `criterion`, `passes_when` and `does_not_pass_when`. Every rule that decides a verdict is in those three.
- It cannot tell new content from the attached base unless the criterion says so ("added by the answer, not in the attached model", or the first free id).
- It can time out on whole-file shares over hundreds of elements: prefer a count the grader can stop at.
- It can fire a penalty falsely, for instance from a comment of the answer. Make a "content altered" item quote the base line, and check every firing with `diff_sysml_extension.py`.

## Setting weights

- Weight follows engineering consequence (safety, traceability, interfaces over organisation over style). Never raise a weight only because a solver failed the item.
- Classify each item: (a) stated by the prompt or files, (b) parity with the base model asked by the prompt. Do not write items for house style the prompt never asks for.
- Derive every count threshold and write the derivation in `justification`.
- Grade one thing once: merge items that grade the same property on different element kinds. A penalty already implied by a reward is a mirror.
- A justification cites only the prompt, the files or the attached model, never a private request of the engineer. An item on a modelling convention is in scope only when the prompt states the convention or the attached model applies it in one place and not in another; write the criterion on that inconsistency.
- The author is never the reviewer.

## Coverage

Requirement quality and ownership; regulation flowed down with measurable limits; use-case behaviour; typed, named exchanges; behaviour (actions, states or equivalent) and its allocation; interfaces characterised as the files allow; supplier requirements and views; safety integrity carried down; an unbroken trace chain. For extensions: additive reuse and no duplication by intent.

## Before and after the platform

- Use local judges on the golden first: several agents share the items, see only the answer and the item text, grade literally and note wording problems. No platform attempt is spent and the result carries line evidence. The rubric's author stays out of the grading.
- Put solver answers side by side under equal conditions before any rubric change: the same counting script on added content, the same local judges, a blind comparison with neutral file names, then the model reviewer with the checklist on each answer and level, the golden included. Counting and blind comparison report "close"; the checklist and depth reviews show the real differences.
- All reviewers apply the same meaning of "inherited": only a defect inside a reused base element. What the author wrote counts as the author's, even where the base has the same defect.
- A rubric change that makes an item fairer raises the strongest model most. When a rubric already passed the gates, first estimate every model's new score from the earlier verdicts; the top model decides, the mean hides it.
- Read the per-item verdicts and reasonings of a run, not the grade.

## Gates

Gate 1: the golden scores 100 %. Gate 2 below 50 %. Gate 3: model average below 40 %. Gate 4: at least two of three panel models below 50 %. Record model, version, evidence and score before accepting a rubric. Any prompt or rubric change resets Gates 2–4.

## Lessons log

Lessons go in `playbook/lessons_log.md` (one shared log for all skills, newest first). Project lessons stay in the project; `/sysml:retro` proposes the general ones. Fold a lesson into this skill only when it changes how the skill is applied.
