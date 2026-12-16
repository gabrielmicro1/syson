# Requirements, constraints and cases

## Requirements, Constraints, and Cases

### Constraints

```sysml
constraint def MassLimit {
    in massActual :> ISQ::mass;
    in massMax :> ISQ::mass;
    massActual <= massMax          // a Boolean expression
}
```

### Requirements (constraints with a subject)

A requirement is a **kind of constraint** evaluated against a **subject**, with optional **assumed** and **required** constraints. It is *satisfied* when, given true assumptions, all required constraints hold.

```sysml
requirement def MassRequirement {
    subject vehicle : Vehicle;
    attribute massRequired :> ISQ::mass;

    assume constraint { vehicle.fluidMass <= 40 [SI::kg] }
    require constraint { vehicle.mass <= massRequired }
}

requirement vehicleSpecification {
    subject v : Vehicle;
    requirement massReqt : MassRequirement;          // composite sub-requirement
    requirement fuelEconomyReqt : FuelEconomyRequirement;
}
```

Sub-requirements grouped by composition are treated as required constraints of the group and, by default, share the group's subject.

### Satisfy and verify

```sysml
part vehicle_c1 : Vehicle { /* ... */ }

satisfy vehicleSpecification by vehicle_c1;   // asserts the subject satisfies the requirement

verification def MassVerification {
    subject vehicle : Vehicle;
    objective {
        verify requirement vehicleSpecification.massReqt;
    }
    // ... test/analysis actions producing a verdict
}
```

### Analysis cases

```sysml
analysis def FuelEconomyAnalysis {
    subject vehicle : Vehicle;
    objective fuelEconomyObjective {
        assume constraint { vehicle.wheelDiameter == 33 ['in'] }
        require constraint { fuelEconomyResult > 30 [mi / gallon] }
    }
    // steps are actions that compute the result
    return fuelEconomyResult : ISQ::DistancePerVolumeValue;
}
```

### Concerns and stakeholders

```sysml
part def 'Systems Engineer';
concern modularity {
    doc /* Parts should have well-defined interfaces understandable individually. */
    subject system;
    stakeholder se : 'Systems Engineer';
}
requirement r {
    frame concern modularity;   // a requirement that frames a concern
}
```

