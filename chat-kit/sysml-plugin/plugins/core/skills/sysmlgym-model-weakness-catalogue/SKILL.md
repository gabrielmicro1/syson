---
name: sysmlgym-model-weakness-catalogue
description: Recurring weaknesses of AI-written SysML v2 models (symptom, priority, checklist bullet, outcome to grade). Loaded by the model reviewer and rubric commands.
user-invocable: false
---

# AI SysML weakness catalogue

Priority: **D** a frontier model failed it in at least one graded run; **U** unconfirmed; **N** models do it well. The data behind it is thin (few tasks): treat D as "check first", not as proof.

The last column names an outcome, not an item. Before writing a rubric item, restate it so that a different valid design can also meet it.

| ID | Weakness (observed or expected) | Pri | Checklist | Outcome to grade |
|---|---|---|---|---|
| W01 | Missing judgement | D | C4.3, S1.6, P3.3 | values and tolerances are decided and quantified |
| W02 | Functions modelled as structure | D | S2.1, S2.5 | functions are behaviour that something performs, not only parts |
| W03 | Collapsed allocation | D | S2.6, P1.3 | every component the files give a role realises some behaviour |
| W04 | Weak requirements | D | C4.4, S1.4, P3.1 | each requirement is a titled, testable obligation with a subject |
| W05 | Flat requirements | D | S1.3 | requirements are organised so a reader finds them by concern |
| W06 | Shallow satisfaction: safety goals and regulatory requirements satisfied only by the whole system | D | S1.5, X1.1 | safety goals and regulatory requirements are met by a named element, not only the whole system |
| W07 | Broken trace at the top and at allocation | D | C4.5, X1.1, X1.3 (FR without use case), S1.7 | the trace chain is unbroken from need to supplier requirement |
| W08 | Empty use cases | D | C2.2, C2.3, C2.4, C2.5 | use cases state who takes part, the goal and the behaviour |
| W09 | Vague regulations | D | C4.1, C4.2, C4.3 | regulatory obligations are specific and measurable, per market |
| W10 | Thin interfaces: typed but not characterised, and no message layer | D | P2.2, P2.4, P2.9 (split from P2.3) | interfaces state what they carry and their characteristics |
| W11 | Supplier fiction: no values, no "shall", views expose everything | D | P3.1 (title, obligation, value), P3.2, P3.3, P3.4, X1.5 | supplier requirements are quantified and each view shows only that interface |
| W12 | Untyped parties | D | C1.2, C1.3, C1.4, C3.1 | external parties and the system are typed and documented |
| W13 | Simplistic state logic: decorative states, nothing timed or latched | D | S3.1, S3.3 | state behaviour covers the modes, preconditions and timing the files imply |
| W14 | Integrity and safe state not carried | D | C4.9 (split from C4.6 (d)), S1.5 | safety requirements carry integrity and a safe state is defined |
| W15 | Layering inversion | D | C1.7 | upper layers do not depend on lower layers |
| W16 | Undecidable verification-case criteria | D | S3.8 (split from S3.6) | every verification case has a decidable pass criterion |
| W17 | Vehicle-borne obligation claimed by the feature | D | C4.1 (owning level), S1.7 (b) | obligations borne by the vehicle are not claimed by the feature |
| W18 | Level guard where an event is meant | U | S3.7 (a)-(c), S3.2, S3.4, S2.4 | held conditions and events are told apart |
| W19 | Logical exchange without a physical carrier; a shared signal with two sources | U | P2.6, P2.7 | every logical exchange that crosses hardware has a carrier and one source |
| W20 | Integrity not consistent along the safety chain | U | X1.7 | integrity is consistent along the safety chain |
| W21 | Extension duplication | U | S2.7, P1.4, X1.4, X1.8, P2.7 | a new feature reuses what exists instead of duplicating it |
| W22 | No logical system boundary; logical interfaces not characterised | U | S1.2 (first sentence), S3.5 | the logical system has a boundary and input-loss behaviour |
| W23 | Trace links that mix a parent requirement and a citation; | U | X1.2 | trace links separate parent requirements from citations |
| W24 | Compound requirement | U | S1.8 (a) | one requirement holds one obligation |
| W25 | Untyped operational exchange / unnamed flow | N | C1.1, C3.2, C3.3, C3.6 | none |
| W26 | Unreachable state, unguarded transition, no degraded state | N | S3.2 (reachability only) | none |
| W27 | Hazard without safety goal | N | C4.6 (a)-(c), (e), X1.3 (hazard / goal clauses) | none |
| W28 | SR satisfied only by the whole system | N | S1.5 (second sentence) | none |
| W29 | FR not flowed down; supplier requirement few, underived or unsatisfied; orphan requirements | N | C4.8, P3.1 (derivation, satisfaction), X1.3 (other clauses) | none |
| W30 | Verification coverage | N | S3.6 (coverage) | none |
| W31 | Network routing | N | P2.3 (routing only since the split) | none |
| W32 | Hardware leaks upward | N | S1.2 (second sentence) | none |
| W33 | Scope creep | N | C4.7 | none |
| W34 | Regulation not flowed down to the new functional requirements | U | C4.8 | new functional requirements answer the regulation that applies to them |
| W35 | Regulations filed in one feature package, umbrella requirements without numbered sub-requirements, limits untyped | U | S1.3, P3.1 | regulatory obligations are filed with their market and split into checkable parts |
| W36 | Reused-supplier requirements filed in new packages, one generic requirement definition (subject a generic component) instead of per-supplier packages and types | U | S1.3, X1.4 | supplier requirements name the specific supplier component |
| W37 | Second interface view for a reused component, or views that omit the connected neighbour | U | S3.1 (views), X1.4 | a reused component keeps one interface description that includes its neighbours |
| W38 | Use cases without an output item | U | S2.2, S3.3 | use cases show what the system emits |
| W39 | Physical interfaces as one-line endpoint declarations | U | P2.9 | physical interfaces say more than their two ends |
| W40 | No safety-mechanism marks on the new design | U | P1.6 (to confirm) | safety mechanisms are identifiable where the files ask for them |
| W41 | New safety goals linked to hazards only, not to the use cases they protect | U | C4.6, X1.1 (to confirm) | safety goals link to what they protect |
| W42 | FRs, VCs and new SRs without typed values; supplier requirements derived from ASIL SRs without the ASIL; value-free SRs without a note saying why | U | C4.3, C4.9, X1.7 | values are typed attributes beyond the system requirements |
| W43 | Decisions recorded outside the requirements | U | C4.3 (to confirm) | decided values are recorded where they are used |
| W44 | Packed one-line declarations | U | hygiene (style parity) | declarations are readable, not packed on one line |
| W45 | Solution stated in requirement text or documentation but not connected: behaviour inputs that nothing feeds, outputs that nothing reads | D | S2.4, S3.4 (to confirm) | every input a behaviour depends on is fed and every output it computes is read |
| W46 | Corrects what a side-by-side reading of the inputs and the model shows, but never checks the model against itself: time budgets summed against the limit they must meet, integrity carried down to the lowest level, behaviour elements tied to their requirements, each verification case compared with the requirement it verifies | D | X1.7, S3.1, S3.8 (to confirm) | the model is consistent with itself, not only with the inputs |
| W47 | Rewrites an attached model to a fraction of its size instead of correcting it | U | X1 (to confirm) | content of the attached model that was correct is still there |

## How to use it

- Ranking gaps: among checklist gaps of equal severity fix D first, then U; N still counts for the definition of done.
- Rubric items: write them for D rows, at most a few for U rows, none for N rows.
- Change a row only from graded results with per-item verdicts. Authoring experience may add a U row, never set D.
