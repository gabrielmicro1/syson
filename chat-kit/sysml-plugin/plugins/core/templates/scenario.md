# Scenario SC-<nn>: <short name>

Use case: <the ConOps situation this scenario comes from, quoted>
Starts from: <initial condition, e.g. ignition off, every input valid>

## Interface

Only names of the system boundary (the feature chain's `in` and `out` parameters and their attributes), as the ConOps data table spells them; never a datum inside the chain; the model names its boundary data the same way (checklist S1.2 (e)), so the script needs no mapping.

| Name | Direction | Type and unit |
|---|---|---|
| <input signal> | in | <e.g. Boolean, km/h> |
| <observed output> | out | <e.g. fan level 0..4> |

## Initial values

Every input at t = 0. Values are SysML expressions: `true`, `80 ['km/h']`, `SignalQualifier::valid`, or the qualified name of a configuration value.

| Name | Value |
|---|---|
| <input signal> | <value> |

## Steps

At each time the inputs of the row are sent first, then the expected values are read (the script reads 20 ms later, after the 10 ms sampler). Several items in one cell are separated by `;`. An expected number may carry a tolerance: `0.125 ± 0.01`. An expected value may carry a deadline, the latency budget of its SR: `mode = steady within 100 ms` is read 100 ms after the row's time. Write the budget from the start: the physical run adds bus latency, and a row with no budget is read 20 ms after its time. **Why** says in one line what happens at that time and what the row proves (the ConOps situation, the SR and its budget): the viewer pages show it on every step, and it is what lets the engineer review the run.

| t [s] | Send (input = value) | Expect (output = value) | Why |
|---|---|---|---|
| 0 | | <output> = <value> | <starting state> |
| <t> | <input> = <value> | <output> = <value> | <what happens, in ConOps words; the SR and its budget> |
| <t + allowed time> | | <output> = <degraded value> | <what the system does next and why> |

Open values: <rows whose time or value the ConOps leaves to the OEM; decided in decisions.md>
