# Structure, interfaces and allocation

## Structure

### Attributes, items, parts

```sysml
attribute def Temperature :> ISQ::ThermodynamicTemperatureValue;

item def Fuel {
    attribute pressure :> ISQ::pressure;
    ref item impurities[0..*] : Material;
}

part def Vehicle {
    attribute mass :> ISQ::mass;
    part engine : Engine;
    part wheels[4] : Wheel;
    ref part driver[0..1] : Person;     // referenced, not owned
}
```

- **attribute** - data-valued feature (typed by an `attribute def` or library quantity).
- **item** - something acted on, stored, or flowing (matter, energy, data); can be continuous.
- **part** - a modular unit of structure (a kind of item). A part can be treated as an item when it flows (e.g., an engine moving down an assembly line).

### Quantities and unit literals

```sysml
attribute mass :> ISQ::mass = 1500 [SI::kg];
attribute thrust :> ISQ::force = 5000 [SI::N];
attribute wheelDiameter :> ISQ::diameter = 33 ['USCustomaryUnits::in'];
```

Unit literals use square brackets: `1500 [kg]`, `30 [mi / gallon]`, `48 [h]`. Quantity types live in the **ISQ**/**SI**/**Quantities** standard libraries.

## Ports, Interfaces, Connections, Flows

### Ports (replace v1 proxy ports / interface blocks)

```sysml
port def FuelPort {
    attribute temperature : Temperature;
    out item fuelSupply : Fuel;     // directed features
    in  item fuelReturn : Fuel;
}

part def FuelTankAssembly { port fuelTankPort : FuelPort; }
part def Engine          { port engineFuelPort : ~FuelPort; }  // ~ = conjugated port
```

`~PortDef` is the **conjugate** port - it reverses the direction of all directed features. Two ports connect compatibly when their directed features match with inverse directions. Directed features are always referential, so `ref` is implicit on them.

### Connections and interfaces

```sysml
connection def PressureSeat {
    end bead : TireBead;
    end mountingRim : TireMountingRim;
}

interface def FuelInterface {           // an interface is a connection whose ends are ports
    end port supplierPort : FuelPort;
    end port consumerPort : ~FuelPort;
}

part vehicle : Vehicle {
    part tankAssy : FuelTankAssembly;
    part eng : Engine;
    interface : FuelInterface
        connect supplierPort ::> tankAssy.fuelTankPort
             to consumerPort ::> eng.engineFuelPort;
}
```

Use `connect a to b;` for a generic connection. Feature chains (`tankAssy.fuelTankPort`) navigate nested features ("dot notation," the successor to v1 property paths).

### Flows

```sysml
part def Vehicle {
    part fuelTank : FuelTank { out fuelOut : Fuel; }
    part engine   : Engine   { in  fuelIn  : Fuel; }
    flow fuelTank.fuelOut to engine.fuelIn;   // transfers Fuel along the connection
}
```

## Allocation

Allocation relates elements across viewpoints (e.g., a logical function to a physical component) using a connection-style `allocate … to …`.

```sysml
allocation def FunctionToComponent {
    end function : Action;
    end component : Part;
}

allocation processOrderAlloc : FunctionToComponent
    allocate ProcessOrder to OrderProcessor;
```

| Function / Behavior | Allocated To (Part) |
|---------------------|---------------------|
| ProcessOrder | OrderProcessor |
| ValidatePayment | PaymentGateway |
| ShipOrder | FulfillmentSystem |

