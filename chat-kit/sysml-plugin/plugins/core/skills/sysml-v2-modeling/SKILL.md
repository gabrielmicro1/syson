---
name: sysml-v2-modeling
description: Reference for writing and reviewing SysML v2 (.sysml) and KerML models, including parser and validation errors. Loaded by the modelling commands and agents.
license: CC-BY-4.0
version: 1.2.0
user-invocable: false
---

# SysML v2 modelling

Textual notation is the primary form. Read a reference file only when you write or check that kind of construct:

| File | Read when |
|---|---|
| `references/structure.md` | parts, attributes, ports, interfaces, flows, allocation |
| `references/behaviour.md` | actions, states, calculations |
| `references/requirements.md` | requirements, constraints, satisfy, verify, analysis |
| `references/other_constructs.md` | use cases, variants, library, metadata, views |
| `references/practice.md` | organising a model, naming, SysML v1 migration, resources |

## CRITICAL: The Definition-Usage Pattern

The single most important idea in SysML v2. Almost every element comes in two forms:

- A **definition** (`<kind> def Name`) - the reusable *type/classifier* (like a class).
- A **usage** (`<kind> name : Definition`) - an *occurrence/role* of a definition in a context (like an instance, role, or property).

```sysml
part def Engine;                     // definition: the kind "Engine"
part def Vehicle {
    part engine : Engine;            // usage: this Vehicle has one engine
    part wheels[4] : Wheel;          // usage with multiplicity
    ref part driver[0..1] : Person;  // referential (non-composite) usage
}
```

The pattern is uniform across structure **and** behavior: `attribute`/`attribute def`, `item`/`item def`, `port`/`port def`, `action`/`action def`, `state`/`state def`, `constraint`/`constraint def`, `requirement`/`requirement def`, `connection`/`connection def`, `interface`/`interface def`, `view`/`view def`. Learn it once; it applies everywhere.

Multiplicity defaults to `[1..1]` for attribute, item, and part usages. Composite usages are owned; add `ref` for referential (shared, non-owning) usages.

## Textual Notation Primer

### Packages, imports, visibility

```sysml
package VehicleModel {
    private import ScalarValues::*;     // pulled in, not re-exported
    public  import Drivetrain::Engine;  // one member, re-exported to importers

    part def Vehicle { /* ... */ }
}
```

Import forms: `Pkg::Name` (one member), `Pkg::*` (members), `Pkg::**` (recursive, into nested namespaces). Visibility keywords: `public`, `private`, `protected`. Import a whole namespace only where it is needed; never `ISQ::*` (it floods the namespace): qualify instead, `ISQ::mass`, `[SI::kg]`.

### Documentation and comments

```sysml
part def Engine {
    doc /* The vehicle's prime mover. */
    // line comment
    /* block comment */
}
```

### Specialization, redefinition, subsetting

| Operator | Keyword | Meaning |
|----------|---------|---------|
| `:>` | `specializes` (definition) / `subsets` (usage) | specialization of a definition, or a usage that is a subset of another |
| `:>>` | `redefines` | usage overrides an inherited feature |
| `:` | `defined by` | a usage is typed by a definition |
| `::>` | `references` | a usage references another feature |

```sysml
part def Axle { attribute mass :> ISQ::mass; }
part def FrontAxle :> Axle {            // specializes Axle (inherits mass)
    attribute fanSpeed :> ISQ::angularVelocity;
}

part def Engine { part cylinders[4..8] : Cylinder; }
part def Engine4Cyl :> Engine {
    part cylinders[4] :>> cylinders;    // redefine multiplicity to exactly 4
}
```

## Parser and validation traps

Parsing is not validity: a model with no syntax error can still fail semantic validation. Check with a real parser (OMG Pilot or the tool in use).

- Every `import` states its visibility (`private` or `public`).
- A unit literal is qualified (`[SI::s]`, `[SI::kg]`), or `SI::*` is imported privately in the package that uses it.
- An attribute subsets its quantity (`:> ISQ::duration`); typing it by a value definition (`: ISQ::DurationValue`) is reported by `check_model.py`. A value definition is used only to define a quantity the library lacks.
- Requirement derivation is a `#derivation connection` (`private import RequirementDerivation::*;`) with one `end #original ::> Upper;` and one or more `end #derive ::> Lower;`. `dependency derivedFrom` is reported by `check_model.py`.
- `satisfy R by x` makes x the subject of R, so x conforms to R's subject type (book §32.4). An SR on the black box is satisfied by the system usage, never by a block inside it; the block's part is shown by an `srNNNN_implements` link from the behaviour it performs, or by a block requirement (`BR-`, subject the block) derived from the SR. A requirement is never allocated. The parser warns on a nonconforming `by x` but not on `satisfy R;` inside a nonconforming definition.
- Metadata is about the model (status, rationale, risk). An ASIL, an encoding or a hardware/software kind is a typed attribute or a specialised definition, never `@SafetyIntegrity`-style metadata.
- Reserved words (`state`, `action`, `item`, `port`, `flow`, `event`, `message`, `variant`, `ref`, `in`, `out`) cannot name features.
- An `assign` target must be time-varying: an `out` parameter or a plain attribute of the state or action definition, never `x.attr` of an attribute value.
- A usage lists its `in` and `out` parameters in the definition's declared order.
- `accept when c` fires when `c` becomes true, not when it is already true on entry. Where that matters add a guard-only transition (`transition t first s if c then next;`).
- `bind` joins feature to feature; compute an expression into an attribute and bind to it.
- `attribute x = v;` is final. Use `default` in a generic parent that specialisations override.
- `dependency` ends are qualified names with `::`; `satisfy ... by a.b` accepts dots.
- Inside `interface def` a redefinition keeps its keyword (`attribute :>> id = "A";`).
- A flow end is a feature chain that resolves: `part.port`, or `part.port.item` only when the item is a feature of the port's type.
- A feature named like an enum literal in scope can resolve to the literal; a package named like a definition hides it.
- `Package::*` does not import nested sub-requirements; use their qualified names.
- In parallel regions transitions stay inside their region.
- An `out` that nothing assigns, or an `in` that nothing produces, parses and is still a defect.
- A value that reads an attribute of a requirement usage takes a dot on the last hop (`= Pkg::reqUsage.attr`). The form with `::` on the last hop can pass an editor check and still fail semantic validation in the reference parser.
- A library quantity type used by qualified name still needs the import of its package.
- `require constraint` needs a predicate type; where there is none, compute an attribute.
- Not every unit symbol resolves; write the derived unit from base symbols when one does not.
- Redefining a feature inherited through a typed part may not resolve.
- Do not edit a file while a checker is running on it: the result is not reliable.
- `perform action x;`, `exhibit state x;` and `include use case x;` declare a new, empty element named `x`; they do not refer to an existing `x`. Write `perform x;`, `exhibit x;`, `include x;`, or type the new usage (`perform action a : X;`). Both forms parse (checklist X2.3).
- A `//` note is not part of the model: tools and exchange drop it. A range, meaning, source or rationale goes in a `doc` or a `comment` owned by the element (checklist X2.2).
- An attribute bound with `=` never changes; one that an entry action or effect assigns is declared with `:=` (checklist X2.1 (c)).

## License & Attribution

This reference is released under **CC BY 4.0** - free to share and adapt with attribution. (To use a code-oriented license instead, replace the `license` field above with `MIT` and add a `LICENSE` file.)

SysML v2 and KerML are standards of the Object Management Group (OMG). Code examples follow the OMG SysML v2 / KerML specifications and the OMG "Introduction to the SysML v2 Language." SysML® is a registered trademark of OMG. This document is an independent reference and is not an OMG publication.

> Notation tracks the SysML v2 release train; for release-sensitive constructs, verify against the current OMG specification and monthly release.

---

**Skill version:** 1.1.0 · **Spec baseline:** SysML v2.0 / 2026-01 · **Last updated:** 2026-06-07
