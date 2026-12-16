---
name: sysmlgym-prompt-and-files
description: Use when authoring an outcome-only SysMLGym task prompt and its ConOps and E/E input files.
user-invocable: false
---

# SysMLGym prompt and input files

A growing playbook, not a universal prescription.

## Write the prompt

Write it as a brief from a chief engineer to a modelling engineer: a few paragraphs of prose that say what the system is for, what the model must let someone do with it, where its boundary is, and how deep it goes (as deep as an OEM goes before sourcing from suppliers). The solver decides what to model and how.

- No bullet list of deliverables, element kinds or checks to tick. A list turns the task into instruction following: every model ticks it and the rubric can no longer tell models apart. The only list allowed is a short block of hard constraints: tool and parser version, one file with one top-level package, and the interface names the scenarios drive.
- Do not mirror the rubric or the golden-model checklist. Name the outcome ("an engineer can follow every hazard to the part that mitigates it"), not the items that show it.

Within that prose, state the engineering outcome, model boundary, markets, abstraction layers, minimum evidence, tool, and validity target. Ask for a single coherent model, not a list of syntax recipes. Require traceability between operational need, requirements, behaviour, architecture, suppliers, and verification. Say that values left open by source material must be decided as OEM assumptions and recorded.

Name the expected package structure and navigation quality, but do not prescribe element names, diagrams, or relationships that give away a solution. Ask for requirements to be titled, testable, quantified where possible, filed by concern, and linked to their sources. State the parser/version and any syntax constraint that matters (for example, flow ends must be feature chains that resolve: `part.port`, or `part.port.item` only when the item is a feature of the port's type).

Use neutral outcome language. Include minimum counts only where breadth is a learning objective. Explicitly request maximal reuse when extending an existing feature, and prohibit duplicated requirements/functions by intent.

For a task that asks the solver to find and correct the gaps of an attached model, the prompt states the ask, the traceability target and the output format, and nothing else. Any enumeration of rules or kinds of gap gives the solver a checklist to work through. The rubric then holds only what the attached model fails.

## Scenarios

Every task has at least one scenario, because the rubric grades engineering correctness by them. A scenario comes from a use case of the ConOps: the events with their times and the outcome expected at each step (for example start-up, loss of an input, recovery). Scenarios are input files the solver sees. The prompt states the interface they drive (signal, port and observable state or attribute names) and nothing else about the design; that contract is the only naming the prompt fixes. The golden runs every scenario in OpenSysML before the prompt is frozen.

## Build a useful ConOps

- Scope: vehicle category, feature boundary, markets, variants and exclusions.
- Situations: normal operation, automation, failure, diagnostics, configuration and degradation.
- Facts: fixed vehicle facts, independent fallback paths, priority rules and open values.
- Hazards: credible hazards with assumed integrity classifications.
- E/E architecture: named modules, ownership and physical/network connections.
- Data: producer, consumer, signal/PDU, cadence and protection where known.
- Regulations: named market regulations and standards; distinguish legal from process standards.

Write facts precisely enough to force choices while leaving design allocation open. Do not encode a requirement catalogue in the ConOps.

## Build the E/E image

Make the image legible at normal zoom. Show modules, buses, gateway boundaries, direct wiring, power, diagnostic access and direction of exchanged data. Match every named module and connection in the ConOps. Use a source-controlled Graphviz `.dot` file and render a PNG from it. Keep it solution-contextual, not a SysML answer: it shows only what the ConOps states, with no logical functions, allocations or model element names.

Render:
1. Check `dot -V`. A Python `graphviz` package only wraps `dot`. If `dot` is missing, say so and ask the engineer to install Graphviz or render the `.dot` elsewhere. Never upload a PNG older than its `.dot`.
2. `dot -Tpng -Gdpi=150 inputs/<Feature>_EE_Architecture.dot -o inputs/<Feature>_EE_Architecture.png`
3. Open the PNG with Read and check legibility and that it matches the ConOps.

## Record each file for the platform

The platform asks for a description and a source for every attached file (QC check 2). Keep them in `tasks/<t>/prompt/<t>_files_v<N>.md`, one row per uploaded file (ConOps `.md`, E/E `.png`; not the `.dot`):

| File | Description | Source |
|---|---|---|
| `CabinFan_ConOps.md` | Concept of Operations: scope, situations, vehicle facts, hazards with assumed ASIL, E/E modules, connections, data, regulations | Original document written by the task author; public regulatory references only |

The description says what the file contains, not what the model should do with it.

## Tasks that measure detection, and what the inputs give away

- If the task measures detection, no input names a problem. The ConOps then holds only: kept content, changed content, abilities and limits of every unit, open points. Whether detection or execution is measured is asked first, before any draft.
- The sentences that leak the answer are those added to make the task decidable. Test each capability sentence: does it describe the platform, or does the golden's solution need it? Before the first experiment run, rate every hidden problem as stated, hinted, derivable or absent.
- A rubric can grade depth and form only when an input requests them. A single prompt sentence that asks for new content as detailed as, and shaped like, the existing model is enough.
- The prompt must ask for findings to be written into the model, because a judge sees nothing else.
- A prompt sentence added late is checked on the golden like a rubric item, ahead of the QC.

## Final review

Check every requested outcome is supported by prompt or input. Check that no rubric-only fact has been smuggled in. Remove “how to model it” instructions. Ensure enough ambiguity to test engineering judgement but enough facts to assess it consistently. If a rubric exists, list every rubric Source quote that no longer appears literally in the new prompt or files: the rubric must be updated with it (`check_rubric.py` lists them).

## Lessons log

Lessons go in `playbook/lessons_log.md` (one shared log for all skills, newest first). Project lessons stay in the project; `/sysml:retro` proposes the general ones. Fold a lesson into this skill only when it changes how the skill is applied.
