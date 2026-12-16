---
name: "sysmlgym-task-qc"
description: "Use when checking a SysmlGym (micro1) task bundle (prompt, files, golden, worked solution, rubric) offline before pressing the platform's Run checks."
user-invocable: false
---

# SysmlGym Task QC simulator

Use this skill to review a Flow SysmlGym task the way the platform's Task QC does, before pressing "Run checks". It reproduces the 14 checks the QC reports and the finding format it uses, based on findings of the real QC.

## Inputs
A task bundle in `tasks/<t>/`:
- `prompt/<t>_prompt_v<P>.txt`: the prompt shown to the solver model (must equal the text on the platform page).
- `inputs/*`: the attached files (ConOps, E/E image), also shown to the model.
- `golden/<t>_golden_v<G>.sysml`: the golden model. Only the oracle sees it. It must parse with the OMG SysML v2 Pilot implementation and score 100 % on the rubric.
- `golden/<t>_worked_solution_v<P>.txt`: platform-only explanation.
- `rubric/<t>_rubric_v<R>.json`: a list of items with rank, severity, weight, criterion, passes_when, does_not_pass_when, source, justification and context (schema in `sysmlgym-rubric-builder`).

## Platform rules
- One `.sysml` file with exactly one top-level package, standard libraries only.
- At most 70 criteria and at least 3 penalties. The recommended count is 10 to 30; our target is in `sysmlgym-rubric-builder`; report a count above 30 as a note, not a finding.
- Weight bands: critical 6 to 10, major 3 to 5, minor 1 to 2. Penalties use the same bands, with negative weights.
- The list is ranked by severity (critical, major, minor), then by signed weight descending (rewards before penalties, largest penalty last).
- The judge grades only the criterion text. passes_when and does_not_pass_when must grade exactly what the criterion says.
- For a penalty, passes_when describes the defect being present.
- Every file needs a description and a source.
- Nothing classified, CUI, ITAR, EAR or proprietary.

## The 14 checks (report each as pass or fail, with a one-line reason)
1. **Releasability.** Nothing restricted. Regulations are cited only by public references.
2. **Files.** Each attachment has a filename, a description and a source. The content is consistent with the prompt. The record of each file's description and source is `tasks/<t>/prompt/<t>_files_v<N>.md`.
3. **Prompt clarity.** The ask is understandable and has a single interpretation of what to build.
4. **Answer leak.** Neither the prompt nor the files reveal the golden model, the rubric or its traps verbatim.
5. **Architecture decided.** Every fact a rubric item depends on (an owner, a value, a scenario, a safety goal…) is stated in the prompt or the files. A sound model must not be able to fail an item because the specification left it open. Also flag specification facts that contradict the golden model.
6. **Design-agnostic rubric.** Items accept any valid SysML v2 construct that achieves the result: definition or usage; connection, interface or flow; dependency, satisfy, refine, derive, trace or allocation; action flow or state machine; comment, metadata or attribute. Flag items that require one specific construct, name or ID scheme when the prompt does not mandate it. For every critical or major item, sketch a second valid design that differs from the golden and confirm it would pass; if only the golden's design can pass, that is a MAJOR finding. A typed attribute requirement is SysML writing quality, not a design choice, and is allowed.
7. **One result per item.** Each criterion grades one result. Flag:
   - "X and Y" joining two checkable results;
   - examples or lists that the item turns into extra requirements;
   - explanatory "so …" or "because …" clauses inside the criterion;
   - a penalty covering several different defects.
8. **Conditions, bands and sources.**
   - passes_when and does_not_pass_when match the criterion, with no extra condition.
   - Weights are inside their band.
   - The list is in rank order.
   - Every source quote exists literally in the prompt or the files. Test it mechanically: strip the `Label: "…"` wrapper and confirm an exact substring of the labelled file; eye-checking misses changed words.
   - No item mirrors or duplicates another. A penalty that is just the negation of a reward is a mirror.
9. **Golden earns full credit.** Walk every rubric item against the golden (write the Gate 1 walk, item by item, to `reviews/gate1_rubric_v<R>_r<K>.md`; the author of the rubric never does this walk):
   - every reward is satisfied;
   - no penalty fires;
   - the golden does not violate any explicit rule of the prompt, such as one "shall" per requirement, no clause citations or thresholds where the prompt forbids them, or a solution-neutral logical layer.

   Quote the offending golden lines.
10. **Rubric in scope.** Every item grades something the prompt or the files ask for. Flag style or construct rules that the prompt never states.
11. **Main content graded.** Every major deliverable the prompt requests is graded by at least one item. Estimate what a model that delivers only part of the request would score.
12. **Every prohibition penalized.** Each explicit prohibition or "must not / stays out / only" rule in the prompt has a penalty item.
13. **Gradeable from the model.** A judge can decide each item from the submitted model alone. Flag vague scopes such as "key", "multi-clause" or "important" that the model text cannot settle. Also flag: a rule that lives only in `context` (the judge ignores it); a count or share that mixes base and new elements with no boundary in the criterion text; a share over interleaved ids; an item whose threshold has no derivation in `justification`; a critical penalty whose wording lets the judge fire on comments of the answer. Also flag an item of the form "nothing is wrong about X" whose criterion does not say whether a missing X passes.
14. **Coverage and prohibitions overall.** No item rewards what another penalizes, and no contradictions remain between items.

## House checks (ours, after the 14; not part of the platform's QC)
- **H1 Brief, not checklist.** The prompt is prose. A list of deliverables, element kinds or checks, beyond the short block of hard constraints, is a MAJOR finding: it lets every model tick it.
- **H2 Three categories.** Every item's `context` names its category; each of modelling correctness, engineering depth and engineering correctness has a critical reward; no category holds nearly all the points.
- **H3 Discrimination.** An item every capable model is expected to pass holds at most the lowest weight of its band. Estimate what an easy, tidy answer scores; a score near the Gate 2 line is a MAJOR finding.
- **H4 Scenarios.** At least one scenario is an input; the prompt states the interface names it drives and nothing else of the design; the scenario report of the golden (`reviews/scenarios_*`) exists, ran the whole chain (not marked partial) and passes every row. QC reads the report; running the scenarios belongs to the model and prompt-generation steps.

## Run checks on the platform

The platform's Task QC can end with "Could not finish. Run again to retry." and no finding . That is a platform failure, not a verdict: retry once, then record it and continue with the offline QC verdict; do not retry in a loop.
- The platform Task QC runs straight after every rubric or prompt change, and its verdict is read before Gate 1: the change resets the earlier QC result, and a QC finding fixed later resets every gate.
- The platform's Task QC can return different findings on unchanged text from one run to the next. Fix contradictions (a criterion and its pass condition that disagree, a penalty naming two defects), then stop on a stated rule; do not chase a count of zero.
- A run that ends "unmeasured" with a missing reward key is a platform failure, not a grade: run it once more before looking for a cause in the rubric. One slow item (several things spread over a large file) can cause it.
- Plan about an hour per retry round of a panel; timed-out and unmeasured runs are not counted.
- When two platform QC runs in a row do not lower the number of findings, launch the `sysml:pragmatist` agent before changing anything else.

## Golden parse sanity (not a QC check, but it blocks the oracle)
- `python -I "${CLAUDE_PLUGIN_ROOT}/tools/pilot/pilot_check.py" <model file>` on the golden: 0 errors.
- Every `import` has an explicit visibility (`private` or `public`). A bare `import` is a syntax error in SysML v2 2.0.
- A `flow` end must use dot notation. To delegate a parameter of the owning action, use `bind a.b = c;`.
- Braces are balanced, and qualified names resolve to elements that exist (no references to renamed elements).

## Output format
Reproduce the QC panel:
1. A one-paragraph verdict, "Passes" or "Fails", with a summary.
2. "What it checked, N of 14 passed", with one line per check.
3. One block per finding:
   - severity and area (MAJOR · RUBRIC, MAJOR · GOLDEN_MODEL, MAJOR · SPECIFICATION, MINOR · …);
   - the problem;
   - a short quote of the offending text;
   - an "Instead ·" line with the exact replacement text or the action to take.

Be strict: the real QC fails a task for any major finding. Do not invent problems. Every finding must quote text that exists in the bundle.