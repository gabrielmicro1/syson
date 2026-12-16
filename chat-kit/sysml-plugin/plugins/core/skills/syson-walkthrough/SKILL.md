---
name: syson-walkthrough
description: Walk the engineer through a SysML v2 model opened in SysON with Claude in Chrome, level by level, opening the views that show each part and saying what to check. Read-only; edits come back through /sysml:model-review.
argument-hint: "[model name] [level: concept, logical or physical] [focus: an ID, element or view]"
---

# SysON walkthrough

Arguments: `$ARGUMENTS`. A first word naming a model in `project.yaml` picks it; then an optional level and focus. Talk to the engineer in their language; any file you write is in English.

Purpose: the engineer understands the model and reviews it in SysON. You drive the browser and explain; the engineer judges. SysON is for views only: the parse gate is the OMG Pilot (`${CLAUDE_PLUGIN_ROOT}/tools/pilot/pilot_check.py`), not SysON's import.

## Rules

- **Read-only.** Never create, rename, move, delete or edit a model element in the browser, and never use SysON's text edit, unless the engineer asks for that exact change in this conversation. In the explorer's `⋮` menu, New object, New objects from text, Duplicate object, Rename and Delete are all edits; the Details panel fields are live inputs, so never type with focus there. New representation is not a picture only: in v2026.11 it adds a `<name> [View]` element to the SysON model. Ask before each one and list it at the end.
- Findings and wanted changes are written down, not applied. The engineer edits the file or the tool; `/sysml:model-review` brings the edits back. Fixes to the model go through `/sysml:model`.
- The `.sysml` file is the source. When SysON and the file disagree, the file wins: say so and suspect the import.
- Pace: one view at a time. Explain, list what to check, then wait for the engineer before moving on.

## 0. Load

1. Read `project.yaml` (current folder or above, never elsewhere; missing: point to `/sysml:intake` and stop). Read `models/<m>/CLAUDE.md`, `decisions.md`, the newest `reviews/` files and the ConOps.
2. Read `${CLAUDE_PLUGIN_ROOT}/tools/syson/README.md`. Invoke the `sysml:sysml-v2-modeling` skill for the language.
3. Build a map of the model file with Grep (packages, `requirement`, `satisfy`, `#derivation`, `dependency`, `view`, `port def`, `interface`, `state`), then read only the line ranges you need.
4. Load the Chrome tools in one ToolSearch call: `select:mcp__claude-in-chrome__tabs_context_mcp,mcp__claude-in-chrome__tabs_create_mcp,mcp__claude-in-chrome__navigate,mcp__claude-in-chrome__computer,mcp__claude-in-chrome__read_page,mcp__claude-in-chrome__find`. If Claude in Chrome is not connected, say so and give the steps as text (the engineer clicks); do not switch to another browser without asking.

## 1. Open the project

1. Check SysON answers at `http://localhost:8080`. If not: `docker compose up -d` in `${CLAUDE_PLUGIN_ROOT}/tools/syson` (ask first; it starts containers), then wait until the page loads. If `syson-app-1` exits with `UnknownHostException: database`, the database container is down: the same command starts both.
2. Ask whether the model is already imported. If not, import the committed file, not a scratch copy:
   `python -I "${CLAUDE_PLUGIN_ROOT}/tools/syson/import_project.py" <model file> "<model> <short commit>" "<view name>|<type>" ...`
   Pass every textual `view`, so each gets a representation. `<type>` is one of General View, Interconnection View, Action Flow View, State Transition View, Requirements Table View (a view that exposes requirements only). Read the import report: a syntax error can drop the rest of the file silently. Compare element counts in the explorer with the Grep map before trusting it.
3. Open a new Chrome tab at the printed URL; a representation opens at `<URL>/<representation id>` (ids printed by the import). A diagram opens partly under its toolbar: click the toolbar's first icon (fit to screen). Show the three areas: explorer (left, the model tree), diagram (centre), Details (right).

## 2. Walk each level

Order: concept, then logical, then physical; only the levels that exist, or the one asked for. For each level, start with a two-line summary from the file, then go through the parts below that the level has. For every element you show: what it is (SysML kind and name, ID), why it is there (the ConOps line, decision row or requirement it comes from) and what the engineer should check.

| Part | Open | Explain | The engineer checks |
|---|---|---|---|
| Context and use cases (concept) | the use case's `view`, or a General View of the use case | subject, actors, objective, performed actions | the boundary matches the ConOps; every actor is outside the system; the objective is observable |
| Requirements and satisfiers | Requirements Table View (ID, name, text); for satisfiers, the unnamed `SatisfyRequirementUsage` items in the explorer under the owning package: Details shows the requirement under References, expand the item for the satisfier | text, subject, attributes with units, who satisfies it | each requirement is one testable "shall" with a value and unit; each has a satisfier at its level; the satisfier can really meet it |
| Derivation chain | General View exposing the `#derivation` connections and both ends of each (an end not exposed draws no edge) | concept requirement → system requirement → supplier requirement | no orphan at any level; values tighten or split sensibly from one level to the next; IDs match `decisions.md` |
| Structure | Interconnection View of the system usage (shows its ports; expose nested parts by name too) or General View | parts, their definitions, ports | each logical block has one job; nothing physical sneaks into the logical level |
| Interfaces / ICD | the ICD `view`s, Interconnection View for connections | ports, items and their directions, connections, who publishes each datum | directions agree at both ends; every item has a type; the bus and publisher match E/E and the D2 to D5 answers |
| Behaviour | State Transition View of each state machine; Action Flow View of actions | states, triggers, guards, actions | every state reachable and left; guards cover the C6 and C9 decisions; timings match the requirement values |

Name views by what they expose: expose elements by name. `X::*` renders nothing and `X::**` over a large package is unreadable. When no view exists for a part, prefer asking for a textual `view` in the file (through `/sysml:model`) and re-importing. If the engineer wants one now: explorer item → `⋮` → New representation → dialog "Create a new representation": Name, type (the five above), CREATE. It starts with no `expose` (a table shows nothing) and adds a `[View]` element (see Rules). Locate the dialog's name box with `find` ("Enter the name of the representation"): typing without it lands in the menu's Search Tool box.

Locate elements with `find` before clicking; screenshot and zoom on what you explain.

## 3. Traps to say aloud

- A textual `view` imports without a diagram; an empty view is usually a missing representation or an `X::*` expose (renders blank), not a missing element.
- `satisfy` never draws as an edge, neither from a package nor nested in a `part def`: read it in the explorer and Details.
- `dependency` statements draw as named dashed edges when both ends are exposed, but are lost on export; `//` comments do not show: read them from the file.
- Colours live in the diagram, not in the model.
- An element missing in SysON but present in the file: check the import report first.

## 4. Close

1. Write `reviews/walkthrough_<level>_r<N>.md` (N = the round of `/sysml:model` in progress, or the next one): views opened, what the engineer confirmed, each question or wanted change with element, ID and the engineer's words. Write nothing else in the project.
2. Tell the engineer what comes next: their changes go through `/sysml:model-review` (after they edit) or into the merge step of `/sysml:model`; nothing was changed in the model.
3. List the representations you created and their `[View]` elements: a later SysON export carries them, and `/sysml:model-review` must not apply them to the file.
