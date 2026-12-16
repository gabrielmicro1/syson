# Workflow, example, practice, resources

## MBSE Workflow

1. **Requirements** - capture needs and system requirements as evaluable constraints with subjects.
2. **Structure** - define parts, attributes, items; compose the system hierarchy.
3. **Interfaces** - define ports/interfaces; connect parts and specify flows.
4. **Behavior** - actions, states, sequences; tie behavior to structure (`perform`, `exhibit`).
5. **Constraints & analysis** - parametric constraints and analysis cases for physics/performance.
6. **Allocate** - map functions/behavior to structural components.
7. **Verify** - verification cases that `verify` requirements; assert `satisfy` against designs.
8. **Trace** - definitions/usages, satisfy, derivation connections (`RequirementDerivation`), refine and verify give end-to-end traceability in one model; metadata records the model's own status.

## End-to-End Example

A minimal but complete model showing how the pieces connect: a requirement with a subject and a constraint, a structural decomposition with a port and an internal flow, a behavior tied to structure with `perform`, and a `satisfy` assertion. This is an original illustrative model; for full real-world models see the resources below.

```sysml
package CoffeeMaker {
    private import ScalarValues::*;

    // --- Requirement (a constraint on a subject) ---
    requirement def BrewTimeRequirement {
        subject machine : CoffeeMachine;
        attribute maxBrewTime :> ISQ::duration;
        require constraint { machine.brewTime <= maxBrewTime }
    }

    // --- Structure ---
    item def Water;
    item def Coffee;

    port def WaterPort { in item water : Water; }

    part def CoffeeMachine {
        attribute brewTime :> ISQ::duration;
        port intake : WaterPort;
        part boiler : Boiler;
        part brewUnit : BrewUnit;
        flow boiler.hotWater to brewUnit.waterIn;   // internal item flow
        perform action brew : Brew;                 // behavior tied to this structure
    }

    part def Boiler   { out hotWater : Water; }
    part def BrewUnit { in waterIn : Water; out coffee : Coffee; }

    // --- Behavior ---
    action def Brew { in water : Water; out coffee : Coffee; }

    // --- A concrete machine and the satisfaction assertion ---
    part myMachine : CoffeeMachine {
        attribute :>> brewTime = 45 [s];
    }

    requirement brewReq : BrewTimeRequirement {
        attribute :>> maxBrewTime = 60 [s];
    }

    satisfy brewReq by myMachine;   // binds myMachine to the requirement's subject
}
```

## Best Practices

### Model organization - organize by `package`, not by diagram type

```text
Model/
├── 1_Requirements.sysml      // requirement defs/usages, concerns, MOEs
├── 2_Structure.sysml         // part/item/attribute defs and the system tree
├── 3_Interfaces.sysml        // port/interface/connection defs, flows
├── 4_Behavior.sysml          // action/state/calc defs
├── 5_Analysis.sysml          // constraint defs, analysis & verification cases
├── 6_Allocation.sysml        // allocation defs/usages
└── lib/
    └── DomainExtensions.sysml // library package(s) + semantic metadata
```

### Naming conventions

| Element | Convention | Example |
|---------|------------|---------|
| Definition | PascalCase noun | `VehicleSystem`, `FuelPort` |
| Usage | camelCase noun | `engine`, `fuelTankPort` |
| Directed feature | camelCase, direction declared | `in scene`, `out picture` |
| Requirement def | PascalCase + "Requirement" | `MassRequirement` |
| Human ID | short name in `< >` | `requirement <'REQ-001'> systemPerformance` |

Quote names containing spaces or punctuation: `part def 'Front Axle';`.

## Common v1 → v2 Pitfalls (anti-patterns to avoid)

- **Do not** use PlantUML or any drawing DSL as "the model." Author the SysML v2 textual notation; diagrams are views.
- **Do not** write stereotypes (`<<block>>`, `<<requirement>>`). Use native keywords.
- **Do not** think in BDD vs IBD. There is one model.
- **Do not** say "block." Use `part def` / `part`.
- **Do not** model requirements as text-only boxes. Express the testable condition as `require constraint { ... }` with a `subject`.
- **Do not** invent value types when ISQ/SI quantities exist.
- **Do not** extend the language with profiles. Use library packages + metadata + user-defined keywords.

## SysML v2 vs SysML v1

| Aspect | SysML v1 | SysML v2 |
|--------|----------|----------|
| Source of truth | Diagrams (graphical) | Textual model (graphical is a view) |
| Foundation | UML profile | KerML metamodel + formal semantics |
| Core building block | Block | Definition / Usage |
| Diagram kinds | BDD, IBD (separate) | One model; interconnection is a view |
| Extension | UML stereotypes / profiles | Model libraries + metadata + user-defined keywords |
| Requirements | Text boxes with attributes | Evaluable constraints (subject, assume, require, satisfy, verify) |
| Quantities/units | Value types | Attributes subset ISQ quantities (`:> ISQ::mass`); the unit goes with the value (`[SI::kg]`) |
| Interoperability | XMI (tool-variable) | Standardized Systems Modeling API + JSON interchange |

### Terminology mapping (v1 → v2)

| SysML v2 | SysML v1 |
|----------|----------|
| `part` / `part def` | part property / block |
| `attribute` / `attribute def` | value property / value type |
| `port` / `port def` | proxy port / interface block |
| `action` / `action def` | action / activity |
| `state` / `state def` | state / state machine |
| `constraint` / `constraint def` | constraint property / constraint block |
| `requirement` / `requirement def` | requirement |
| `connection` / `connection def` | connector / association block |
| `view` / `view def` | view |

## Authoritative Resources and References

Specifications (the normative sources):
- OMG **Systems Modeling Language (SysML) v2** specification (Language; v1-to-v2 transformation guidance).
- OMG **Kernel Modeling Language (KerML)** specification, the semantic foundation.
- OMG **Systems Modeling API and Services** specification, for interoperability and JSON / abstract-syntax interchange.
- OMG **Introduction to the SysML v2 Language**, Textual and Graphical Notation (release 2026-01).

Specification source, grammars, and standard library:
- SysML v2 monthly release (BNF grammars, standard libraries, training, example models): https://github.com/Systems-Modeling/SysML-v2-Release

Reference implementation and tooling:
- Pilot implementation (textual parser, Jupyter kernel, validation): https://github.com/Systems-Modeling/SysML-v2-Pilot-Implementation

API and integration:
- API and Services reference implementation: https://github.com/Systems-Modeling/SysML-v2-API-Services
- API Cookbook (worked recipes): https://github.com/Systems-Modeling/SysML-v2-API-Cookbook
- Python API client: https://github.com/Systems-Modeling/SysML-v2-API-Python-Client
- Java API client: https://github.com/Systems-Modeling/SysML-v2-API-Java-Client

Example models to study:
- Airbus Apollo 11 model: https://github.com/airbus/apollo-11-sysml-v2
- GfSE SysML v2 models: https://github.com/GfSE/SysML-v2-Models

Domain and method extensions:
- AADL library and release: https://github.com/Systems-Modeling/SysML-v2-AADL-Release
- Functional Architecture for Systems (FAS) method: https://github.com/GfSE/fas4sysmlv2
- Systems Architecture Framework (SAF): https://github.com/GfSE/SAF-SysMLV2

