# Workflow checklist: extending and revising the living model

These bullets check **how** a model is changed, not how good the model is. They keep the IDs E1.1 to E1.7. Scoring rule, features and "who may pass a bullet" are those of the golden checklist. The `/model` stop rule does not depend on this file; a step that changes the model also runs it.

## Extension and revision

A step adds a feature to a model or revises it. "Own elements" are the elements the current extension added (ADDED against the baseline). The living model may revise any element to close a checklist gap: what is checked is that every change is planned, named, and keeps its links. `tools/diff_sysml_extension.py` and `tools/diff_links.py` are not parsers: X1.6 scores validity separately, because a clean diff does not prove SysML validity.

- [ ] **E1.1** `H` The baseline is a commit. (a) The baseline is a git commit (hash or tag) of the model before the step or stage, recorded in "Check baseline" of the model rules (`models/<m>/CLAUDE.md`). (b) Every diff cited in a scorecard or CHANGELOG names that commit.
  *Clarification (b):* Every CHANGELOG entry that reports a diff names the commit hash or tag; an entry that says only "the restructured model" fails (b).
- [ ] **E1.2** `H` Elements may change until frozen.
  (a) Any element may be changed, narrowed, renamed or removed until the model is frozen into a task golden.
  (b) Each such change is named (element and what changed) in the CHANGELOG entry of its step. Check: every MODIFIED, REMOVED or RENAMED row of `diff_sysml_extension.py <previous step commit> <model>` is named there.
  (c) Once frozen, the frozen elements are baseline for the next extension (E1.1).
- [ ] **E1.3** `H` Every removed, modified or renamed element is intended. Changing an element is allowed; what is checked is that the change is planned and listed with its reason. `python -I tools/diff_sysml_extension.py <baseline> <model> --expect <expected_changes.csv>` (baseline from `git show <E1.1 commit>:<model>`) exits 0: (a) UNEXPECTED: 0 (every REMOVED, MODIFIED or RENAMED element is a row of the CSV, with a reason), (b) NOT CHANGED: 0 (every row happened), (c) no DANGLING reference. The CSV is kept in `models/<m>/reviews/`.
- [ ] **E1.4** `H` Every EXTENDED element is reviewed.
  (a) Every EXTENDED row of the E1.3 report is listed in the CHANGELOG entry of its step, with the kind of each added line and a reason.
  (b) Each added line is one of: a port, attribute or part feature; an interface, connection or flow; a `satisfy`, `allocate`, `perform` or dependency link; a state, transition or action usage; an `expose`; an import; a `comment` or Note.
  (c) An added `require` or `assume` constraint, subject or obligation text, or a redefinition (`:>>`) of a value of an existing feature is a change of meaning: its element is a MODIFIED row of the CSV (E1.3), not only EXTENDED.
  *Clarification (a):* An EXTENDED row is listed when its element name or short ID appears in a CHANGELOG entry together with what was added to it. A prose description that does not name the element does not count.
  *Clarification (a):* A feature package row (e.g. `SafetyGoals::<Feature>`) is scored under that feature; the extension's own packages are Shared.
- [ ] **E1.5** `H` Changes the tool cannot see are listed, and links survive.
  (a) Every change the tool does not track (part, port and action usages inside definitions, per its docstring; view rendering; companion files such as `retired_ids.json` and `decisions.md`) is listed in the CHANGELOG entry of its step.
  (b) `python -I tools/diff_links.py <baseline> <model>` reports MISSING: 0 for satisfy, verify, perform, allocate, expose, dependency, connect, flow and bind lines, except lines named in the CHANGELOG entry (retired or merged elements, with the `--rewrite` arguments used).
- [ ] **E1.6** `H` Retirement is recorded. (a) The lifecycle status of a retired requirement is held by X1.9 (`Superseded`, with its replacement); `retired_ids.json` stays only as the reserved-IDs list until X1.9 is in the model. (b) `check_model.py` reports 0 errors, so no reference to a retired ID remains and no retired ID is reused. (c) An element may be retired at any step before the freeze (E1.2); a split or merge gives the new elements new IDs.
- [x] **E1.7** (removed: held by the expected-changes list of each step, E1.3.)
