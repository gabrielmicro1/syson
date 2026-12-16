# Model rules

- Language: SysML v2 textual notation. Requirements in EARS form.
- Levels in scope: concept, logical (system), physical. Delete the ones this model will not have; a checklist condition that needs one of them is N/A.
- Feature packages: none. Everything is scored as Shared.
- IDs are never reused or renumbered; a retired ID goes in `retired_ids.json`.
- One "shall" per requirement. Unverified or undecided values carry a `comment OpenPoint` (never inside a `doc`).
- Inputs: `inputs/`. Decisions: `decisions.md`. Reviews: `reviews/`.

## Rules the checklist cites
- Rule 1, layers: concept holds operational vocabulary, actors, use cases, FRs, hazards, safety goals, regulations; logical holds system requirements, logical functions and signals; physical holds components, buses and supplier requirements.
- Rule 2, link kinds: derivation (a `#derivation connection` of the `RequirementDerivation` library: one `end #original`, one or more `end #derive`; never `dependency derivedFrom`), `refinesUseCase`, `constrains`, `satisfy`, `verify`, `allocate`, `perform`, `frNNNN_realises`, `srNNNN_implements` (from the action, state, transition, entry action or state usage that realises the SR; the behaviour is performed or exhibited by a logical block). A `satisfy` names an element that conforms to the requirement's subject: FR and SR by `<system_usage>`, a block requirement (`BR-nnnn`, subject a logical block) by that block, a PIR by its component. A logical block never satisfies an SR, and a requirement is never allocated. Dependencies point from the lower layer up; a derivation names the upper requirement as `#original`.
- Rule 5, library usage: a quantity attribute subsets its ISQ quantity (`attribute t :> ISQ::duration = 1.0 [SI::s];`), never typed by a value definition (`DurationValue`), and `ISQ::*` is never imported. System properties (ASIL, signal encoding, hardware or software kind) are typed attributes or specialised definitions (`attribute asil : Asil;`); metadata is only about the model (lifecycle status, rationale, risk).
- Rule 4: the `doc` of a requirement holds its EARS sentence; sources, decisions and open points go in comments.

## Names the check tools expect
- `package` and `system_usage` in `project.yaml` name the top package and the part usage of the system.
- Use case: `use case def <'UC-001'> Name` with `objective name { ... }` and a performed action.
- FR: `requirement <'FR-0001'> 'Title' : FunctionalRequirement` derived from the use-case objective (`#derivation connection { end #original ::> ...::objectiveName; end #derive ::> ...::'Title'; }`), `satisfy ...::'Title' by <system_usage>;`, `dependency fr0001_realises from 'Title' to ...::UseCaseName;`, and exposed in a view of that use case.
- SR: `satisfy ...::srName by <system_usage>;` and `dependency sr0001_implements from <behaviour element> to ...::srName;`. The suffix after `_implements` is free, so one SR can have several.

## Gate set
`check_model.py` and `check_references.py` exit 0. Syntax is checked with a parser when one is available; otherwise the level is recorded "not parser-checked".

## Level closed
A level is closed when no critical or major review finding is open. The engineer records it in `CHANGELOG.md`; they may stop with findings open, and then it is recorded as not closed.

## Check baseline
Baseline commit: none yet. Element counts: none yet.
