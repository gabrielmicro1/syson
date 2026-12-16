# Other constructs, library, extension, views

## Additional Language Constructs

### Enumerations

An `enum def` is a kind of attribute definition limited to a fixed set of values. It cannot specialize another enumeration.

```sysml
enum def TrafficLightColor { red; yellow; green; }   // the 'enum' keyword is optional inside the body

part def TrafficLight {
    attribute currentColor : TrafficLightColor = TrafficLightColor::red;
}

// With units, by specializing a quantity:
enum def DiameterChoices :> ISQ::LengthValue {
    enum = 60 [mm];
    enum = 80 [mm];
    enum = 100 [mm];
}
```

### Use Cases

A `use case def` specifies a required interaction between a `subject` and one or more external `actor`s, with an `objective`. Actors are referential part usages. The subject must be declared before any actors.

```sysml
use case def 'Provide Transportation' {
    subject vehicle : Vehicle;
    actor driver : Person;
    actor passengers : Person[0..4];
    objective {
        doc /* Transport driver and passengers to the destination. */
    }
}

use case 'provide transportation' : 'Provide Transportation' {
    subject vehicle;
    first start;
    then include use case 'enter vehicle';
    then include use case 'drive vehicle';
    then include use case 'exit vehicle';
    then done;
}
```

`include use case` (or just `include`) performs another use case as a step; the included use case shares the container's subject.

### Variation and Variant Modeling

Mark any definition as a `variation` to express product-line variability; its `variant` usages are the allowed choices.

```sysml
variation part def EngineChoices :> Engine {
    variant '4cylEngine';
    variant '6cylEngine';
}

variation attribute def DiameterChoices :> Diameter {
    variant attribute diameterSmall = 70 [mm];
    variant attribute diameterLarge = 100 [mm];
}
```

(An `enum def` is implicitly a variation whose variants are its enumerated values.)

### Occurrences, Individuals, Time Slices, and Snapshots

This is the v2 "4D" model of things that exist over time. Parts, items, and actions are all `occurrence`s; attributes are not. Reach for it when feature values change across a lifetime.

```sysml
occurrence def Flight {
    ref part aircraft : Aircraft;
    timeslice preflight;       // a portion of the lifetime (nonzero duration)
    timeslice inflight;
    snapshot takeoff;          // an instant (zero-duration time slice); 'start' and 'done' are predefined
}

individual occurrence def Flight_248 :> Flight;   // a single, uniquely identified occurrence

individual part def Vehicle_1 :> Vehicle {
    snapshot part vehicle_1_t0 : Vehicle_1 { :>> mass = 2000.0; }
    then snapshot part vehicle_1_t1 : Vehicle_1 { :>> mass = 1500.0; }
}
```

`first a then b;` (or the `then` shorthand) orders occurrences in time. An `event occurrence` references something that happens during another occurrence; `message m of T from a.x to b.y;` asserts a transfer between them.

### Expressions and Feature Values

A feature value (`= expr`) binds a feature to a computed result. The expression language has arithmetic and comparison operators, feature chains, indexing (`x#(i)`), and collection operations such as `sum`, `size`, `->forAll`, and `->select`.

```sysml
part compositeThing : MassedThing {
    part subcomponents : MassedThing[*];
    attribute :>> totalMass = simpleMass + sum(subcomponents.totalMass);
}

constraint allPositive {
    in values : Real[*];
    values->forAll { in v : Real; v > 0 }
}
```

## Standard Library

SysML v2 ships a rich standard library. Prefer it over hand-rolled types:

- **ScalarValues** - `Real`, `Integer`, `Boolean`, `String`, `Natural`, …
- **ISQ / SI / Quantities / UnitsAndScales** - quantities (`ISQ::mass`, `ISQ::force`, `ISQ::length`, …) and units. An attribute subsets the quantity (`:> ISQ::mass`); the value definitions (`MassValue`) are for defining new quantities only (book §24.1).
- **RequirementDerivation** - `#derivation connection` with `end #original` and `end #derive`: requirement derivation (book ch. 45). Not `dependency derivedFrom`.
- **ModelingMetadata, RiskMetadata, ParametersOfInterestMetadata** - metadata about the model: `StatusInfo`, `Rationale`, `Issue`, `Risk`, `#moe`, `#mop`. Metadata never holds a property of the system (book §36.1).
- **Items, Parts, Ports, Connections, Actions, States, Requirements, Cases, Metaobjects** - the base definitions/usages every element implicitly specializes.

```sysml
private import ScalarValues::*;
attribute efficiency : Real;
attribute power :> ISQ::power = 110 [SI::kW];

private import RequirementDerivation::*;
#derivation connection sr0001_derivation {
    end #original ::> FunctionalRequirements::'Level - Apply Selection';
    end #derive ::> SystemRequirements::levelResponseTime;
}
```

## Language Extension (the v2 way - NOT UML profiles)

To extend SysML v2 for a domain you do **not** define stereotypes. You:

1. Create a **library package** of domain concepts (base definitions + base usages).
2. Define **semantic metadata** binding each concept to its base usage.
3. Optionally expose **user-defined keywords** (`#name`) for ergonomic authoring.

```sysml
library package FailureModeling {
    abstract occurrence def Failure { attribute severity : Level; }
    abstract occurrence failures : Failure[*] nonunique;
}

library package FailureModelingMetadata {
    private import FailureModeling::*;
    private import Metaobjects::SemanticMetadata;
    metadata def failure :> SemanticMetadata {
        :>> baseType = failures meta SysML::Usage;
    }
}

// Usage: the #failure keyword implicitly specializes the library concept
private import FailureModelingMetadata::*;
#failure 'device shutoff' {
    :>> severity = LevelEnum::high;
}
```

Plain (non-semantic) metadata simply tags elements so tooling can group, filter, or carry tool-specific data:

```sysml
metadata def Safety { attribute isMandatory : Boolean; }

part seatBelt[2] {
    @Safety { isMandatory = true; }   // @ is shorthand for the 'metadata' keyword
}

package 'Mandatory Safety Features' {
    public import vehicle::**[@Safety and Safety::isMandatory];   // metadata-filtered import
}
```

## Views, Viewpoints, and Graphical Notation

Graphical notation is a **projection** of the model. Define `viewpoint`s (stakeholder concerns) and `view`s (what to render and how), then render. The same parts/connections appear in an interconnection view, a tree view, a state-transition view, etc. - there is no separate "BDD file" vs "IBD file." Author the model in text; produce diagrams as views over it.

## Model Interchange and the Systems Modeling API

SysML v2 standardizes interoperability rather than relying on tool-specific XMI:

- A standardized **Systems Modeling API and Services** (REST/HTTP and alternatives) for projects, commits, branches, queries, and element CRUD.
- A defined **JSON representation** of the (KerML/SysML) abstract syntax for interchange.

This is the integration surface for portability, programmatic generation, diffing, and tool integration - not the textual file format.

