---
name: intake
description: Start or resume a SysML v2 modelling project - first-run setup, questions to the engineer, draft ConOps and E/E diagram. Run it before /sysml:model.
disable-model-invocation: true
argument-hint: "[model name]"
---

# Intake

Arguments: `$ARGUMENTS` (model name, optional). Talk to the engineer in their language; every file is written in English. Explain ASIL (integrity level, QM then A to D), FTTI (time from fault to harm) or safe state in one line when they come up.

## 1. Resume or set up

- If `models/<m>/intake.md` exists, read it and ask only what is empty.
- Copy from `${CLAUDE_PLUGIN_ROOT}/templates/`, never overwriting an existing file. If there is no `project.yaml`: `project.yaml`, `CLAUDE.md`, `lessons_log.md` to `playbook/`, and make `tasks/`.
- Whenever `models/<m>/` lacks them (first or a later model, which also gets its entry in `project.yaml`): `model_CLAUDE.md` to `models/<m>/CLAUDE.md`; `intake.md`, `decisions.md`, `CHANGELOG.md` to `models/<m>/`; `ConOps.md`, `EE.dot` to `models/<m>/inputs/`; make `models/<m>/inputs/scenarios/`, `models/<m>/reviews/` and `models/<m>/history/`. If the folder is not a git repository, ask to run `git init`: reviews and diffs need commits.
- Several models and no name given: ask which one.

## 2. Questions

Rules: ask only what no attachment or earlier answer settles; one thing per question, with example options and a proposed default so "ok" is an answer; at most five questions per message, with one line saying why they are asked now. Write each answer to `intake.md` at once.

**Message 1**
- **Q0**: Describe in two or three sentences what you want to model, and attach what you have: SysML model (also any base model), ConOps, E/E diagram, specifications, notes.
- **E1**: Is any of it confidential or from a real client or supplier? A micro1 task takes only original material and public standards. Default: if so, use it as guidance only and write the ConOps in new words. Ask before reading the attachments.
- **E2**: Which tool will you review the model in: SysON, Cameo/MagicDraw, other, or the text? Default: SysON.

Review happens after each level by default; do not ask.

**Message 2: skeleton**
- A1, only if Q0 leaves doubt: from scratch, extend a base model, or revise it; and which file is the base. Take the base as frozen and record the file used (name and git hash).
- A2: levels: concept, logical, physical, or all three (default). For one level below concept, ask where the level above comes from.
- A3: will other functions of the same system be added later? If so, use a neutral system name and per-function packages. Default: yes.
- A4: what will the model that solves the task receive: ConOps and E/E only, a base model plus the new ConOps, or a weak model to improve? Provisional.
- Extend or revise only: which existing elements may change (default: all, IDs are retired and never reused). For an extension task, changes to existing elements are made in the base file before it is delivered; the evaluated model only adds, and the changes must not reveal the solution.

**Message 3: operation**
- C1 vehicle or platform type. C2 markets. C3 (several markets) one hardware coded per market, or variants.
- C4: show your list of situations (normal use, automatic activation, faults, warnings, workshop, configuration, optional equipment, power modes); what to add or drop.
- **C5**: What are the system's inputs and outputs (controls, sensors, messages, actuators, indicators) and how does each behave physically?
- C7: any behaviour no standard requires? None (default), stated in the ConOps, or model only.
- C8: show a table of hazards with situation and assumed ASIL; confirm. Ask whether a real HARA exists; default: assumed integrity, FTTI and safe state decided by the OEM.
- C10: list the values the function needs and you did not find, with a proposal each: accept, give another, or leave open for the solver. Default: fix what the user sees, leave internal ones open.

Later, asked by `/sysml:model`, not here: priorities between functions (C6) and behaviour decisions (C9) before the logical level; D2 to D5 before the physical level.

**Message 4**
- D1 (physical level in scope): list the modules you will draw; which are new, reused or outside scope?
- D6, optional: which components come from the same supplier?

Propose in the drafts, do not ask: regulations per market (paraphrased, recalled values marked `OPEN POINT`, no invented clause numbers), standards, ID scheme, packages, actors against neighbours, message cadences and protections.

## 3. Drafts

Write `models/<m>/inputs/<System>_ConOps.md` from the template: facts, not "shall"; numbers with units; open values as "the OEM decides"; no model element names, IDs or decision numbers.

Write `models/<m>/inputs/<System>_EE_Architecture.dot` (modules new, reused or external; buses, wires and power labelled; data direction). It may stay a draft until the physical level. Render with `dot -Tpng <file>.dot -o <file>.png`; if `dot` is missing, say so, keep the `.dot` and never show a PNG older than it.

Write one scenario per ConOps situation with an observable outcome in `models/<m>/inputs/scenarios/`, from `${CLAUDE_PLUGIN_ROOT}/templates/scenario.md` (what to cover: `${CLAUDE_PLUGIN_ROOT}/playbook/scenarios.md`). Boundary names from the ConOps data table only.

Check before showing, and fix: every module and connection of the ConOps is in the diagram and the reverse; every data row has producer, consumer, cadence or event; every situation has an observable outcome; every hazard has an integrity; no contradiction.

Show the drafts with two lists: what you assumed, and what you left open on purpose. The engineer approves or edits; after two rounds ask what is blocking.

## Exit

Intake ends when the engineer approves a summary with every line filled, recorded in `models/<m>/intake.md`:

1. Starting point, base file if any, levels, growth and solver input recorded.
2. Draft ConOps approved, with open items listed and deferred questions marked as such.
3. Draft E/E approved, if the physical level is in scope.
3b. Scenarios drafted from the ConOps situations and approved.
4. `decisions.md` started with the answers given so far.
5. Hazards with assumed ASIL and the HARA status.
6. Review tool (SysON or other) and confidentiality recorded.
7. The self-checks of section 3 pass.
8. The first modelling step can be named.

Then fill `project.yaml` (model file, package, system usage when known), commit, and name the next command: `/sysml:model <m>`.
