# SysON helpers

SysML language and parser traps are in the `sysml-v2-modeling` skill. This file holds only what is specific to SysON.

## Run it
- `docker compose up -d` in this folder starts SysON.
- `python -I import_project.py <model.sysml> <project name> [view names]` imports a model.
- `python -I syside_check.py <before.sysml> <after.sysml>` reports new syntax and name errors using the container's parser. It is not the platform's parse gate.
- `export.js` downloads the project from the browser; `edit_lib.py` makes whole-statement edits.

## What to know
- A syntax error can make the import silently drop the rest of the file: read the import report.
- A textual `view` imports without a diagram; create the representation in the tool. Expose elements by name: `X::*` renders nothing and `X::**` over a large package is unreadable.
- Downloads are lossy: `//` comments and `dependency` statements are dropped and metadata can change form. Use exports only to compare two states, after `normalise_syson_export.py` on both sides.
- Colours are stored in the diagram, not in the model.
- New representation (explorer `⋮` menu) adds a `<name> [View]` element to the model, with no `expose`: a Requirements Table View made this way is empty. Prefer textual views, imported with their type (`"<view>|Requirements Table View"`).
- `satisfy` draws no edge in a General View; find it as an unnamed `SatisfyRequirementUsage` in the explorer. `dependency` and `#derivation` connections draw when both ends are exposed.
