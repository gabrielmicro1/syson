# Executable scenarios

A scenario is a use case of the ConOps turned into a timed script: inputs sent at the system boundary, and the outputs expected at given times. Scenarios check engineering correctness: the model does what the use cases require, not only what the checklist asks.

## Where they are used

| Stage | What happens |
|---|---|
| `/sysml:intake` | The assistant drafts one scenario per ConOps situation with an observable outcome, from `templates/scenario.md`, in `models/<m>/inputs/scenarios/`. The engineer corrects and approves them. |
| `/sysml:model`, logical level on | Step 3 of every round runs every scenario on the model. Concept level: none, it has no executable behaviour. |
| `/sysml:model`, physical level | Every round runs them all again. A row that passed at the logical level and fails now is a regression. |
| `/sysml:prompt-generation` | The golden passes every scenario before it is frozen; the scenarios are attached to the prompt. |
| `/sysml:rubric-generation` | Items of the category engineering correctness grade the behaviour that decides each step; the golden passes them all (Gate 1). |
| Task QC | The worked solution is run on the same scenarios. |

## Writing one

- Cover: start-up, normal operation, loss and recovery of each input with a timeout, two features commanding the same output, each degraded mode.
- Drive and observe only the system boundary, never a datum inside the chain (a validated input, a decision): only the boundary is common to the golden and to every solver's model, and only from there are detection, validation and the output stage exercised.
- The boundary: the signals and outputs of the ConOps data table, spelt as the model's boundary data are named (checklist S1.2 (e)). The same scenario then runs on the logical and on the physical model, with no mapping file.
- Times and values come from ConOps facts. A value the ConOps leaves open is marked open and decided in `decisions.md` before the scenario runs.

## Who does what

- The assistant writes, runs and maintains scenarios, script and bench; the engineer never edits them.
- The engineer approves the scenarios at intake (what must happen, with which values), decides when a row fails whether the model or the scenario is wrong (only the engineer changes an approved scenario), and reads the timelines at the close of the level.

## Running one (OpenSysML)

Run `python ${CLAUDE_PLUGIN_ROOT}/tools/run_scenarios.py <model.sysml> <scenario.md>... --entry <chain action> [--only <sub-actions>]`. It builds a bench from the chain (every sub-action becomes a part, its states are exhibited, every flow becomes a binding: OpenSysML carries no value over a `connect` or `flow` between ports, and does not start a state owned by an action), drives the boundary from the table, runs OpenSysML and writes the timeline with pass or fail per row. A sampler re-assigns every state input each 10 ms (`--sample`): OpenSysML keeps the value a primitive `in` of a state had when the state started. What it cannot build (a name the boundary lacks, a nested chain, an output nobody computes) is a finding of the model, not a reason to write a bench by hand. Use `--keep-bench <dir>` to read the generated bench. `--html <dir>` also writes a page per scenario (`scenario_viewer.py`), in the styles of `--html-style` (default `report`; several comma-separated): `report`, a test-case report with the test object, preconditions and each step's stimulus, expected, observed and verdict; `trace`, a bus-trace window with every stimulus, state entry, output change and check in time order, filters and a fixed view at a chosen time; `scope`, one trace per signal with two measurement cursors that give the time between them; `lanes`, swim lanes with a cursor. It opens in any browser with nothing installed: it is what the engineer looks at to see the model work, and it goes next to the review file. Then:

1. Parse with Pilot first (`tools/pilot/pilot_check.py`): a run on a model with Pilot errors is informative only, and the level does not close on it. The report also counts OpenSysML strict errors; they are not the gate.
2. Every scenario drives the whole feature chain from the system boundary: `--entry` is the feature chain action (`LogicalFunctions::Chains`), the sends are the chain's `in` parameters or their attributes (`rawMotion.qualifier` where a name repeats), the expectations its `out` parameters (`lightLH.luminousIntensityAtHV > 0`). `--only` keeps some stages: a debugging aid, marked partial in the report, never evidence for S3.9 or P1.6. A finding "declares `x` but nothing computes it" names where the chain stops (S2.3 (e)). Physical level: `--level physical` runs the same chain, and each input reaches it after the `maxLatency` of the frame (PDU) that carries it, found by name in the frame's payload (worst case; the report lists every input with its frame, or none). An output carried by a frame (a warning to the cluster) is read one frame latency before its deadline: the chain must have produced it that early. An input or output the report shows with no frame while it travels on a bus is a naming finding (S1.2 (e)). Wired signals and the ECU's own processing time add nothing: write that margin into the `within` budget. The rows' `within` budgets then decide.
3. Write `models/<m>/reviews/scenarios_<level>_r<N>.md`: per scenario, the timeline and pass or fail per row, with the observed value of every failing row; run with `--html models/<m>/reviews/scenarios_<level>_r<N>/` and link each page from the file.
4. A failing row is fixed like a checker error, before the review. A scenario that cannot run (a boundary name the model lacks, behaviour the system usage does not reach) is a finding of the level.
5. OpenSysML does not evaluate an `assert constraint` inside a state: read expected values from the trace, never from the model's own asserts.
