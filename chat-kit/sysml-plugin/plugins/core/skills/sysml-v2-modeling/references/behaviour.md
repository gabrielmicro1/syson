# Behaviour

## Behavior

### Actions

```sysml
action def Focus { in scene : Scene;  out image : Image; }
action def Shoot { in image : Image;  out picture : Picture; }

action def TakePicture {
    in scene : Scene;
    out picture : Picture;

    action focus : Focus { in scene = TakePicture::scene; out image; }   // bind inputs, or nothing reaches them
    action shoot : Shoot { in image; out picture; }
    bind picture = shoot.picture;

    flow focus.image to shoot.image;   // object flow between actions
    first focus then shoot;            // succession (ordering)
}
```

- `flow x to y;` transfers items between action outputs/inputs.
- `first a then b;` asserts `a` completes before `b` begins (succession).
- `succession flow x to y;` combines both: the output must be produced before it is consumed.

### States

```sysml
state def VehicleStates {
    in operatingVehicle : Vehicle;
    in controller : VehicleController;

    entry; then off;                  // initial transition into 'off'
    state off;

    accept VehicleStartSignal
        if operatingVehicle.brakePedalDepressed             // guard
        do send new ControllerStartSignal() to controller   // effect
        then starting;

    state starting;
    accept VehicleOnSignal then on;
    state on {
        entry performSelfTest;
        do action providePower;
        exit action applyParkingBrake;
    }
    accept VehicleOffSignal then off;
}
```

Each state may declare at most one `entry`, `do`, and `exit` action. Transitions use `accept <trigger> [if <guard>] [do <effect>] then <target>;`. Triggers can be:

- **Signal**: `accept SomeSignal`
- **Change**: `accept when expr > threshold`
- **Absolute time**: `accept at vehicle.maintenanceTime`
- **Relative time**: `accept after 48 [h]`

Add `parallel` to a state def for concurrent substates (no transitions allowed between concurrent substates).

### Calculations

```sysml
calc def StoppingDistance {
    in v :> ISQ::speed;
    in a :> ISQ::acceleration;
    return d :> ISQ::length = v^2 / (2 * a);
}
```

