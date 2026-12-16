# SysON chat: architecture (draft, 2026-12-15)

Everything runs on one computer. Nothing is shared; each person runs it with their own Claude Code login.

## Pieces

| Piece | Where | Role |
|---|---|---|
| SysON with the Chat panel | Docker image `syson-chat:local` + postgres 15, port 8081 | The modeler. The Chat panel talks to the bridge only. |
| Bridge | `bridge/bridge.mjs`, Node, 127.0.0.1:8090 | One `claude -p` per SysON project; streams the turn to the panel; commits each turn that changed the model folder. Accepts only the SysON page as origin. |
| Claude Code | the user's own CLI and login | Works in the model folder. Loads the `sysml` plugin (`--plugin-dir`) and two MCP servers only (`--strict-mcp-config`). |
| `sysml` plugin | plugin folder | Skills, agents, checkers and commands of our workflow. |
| OpenSysML MCP | `sysml-mcp.exe` | Parse, check, query, render, simulate the `.sysml`. Also the parser of the sync (below). |
| SysON MCP | `mcp/syson_mcp.py`, Python stdlib | find elements, read and upload the walkthrough. Will carry the sync calls. |
| Workspace | `%USERPROFILE%\SysON-Chat\models\<model>\` | The model folder, a git repo: one commit per chat turn that changed it. |

## Live sync (built)

The `.sysml` text is the model of record; SysON holds the same elements with stable ids so diagrams, views and
walkthroughs survive. Changes travel as element deltas, never as a re-import.

### What SysON accepts (tested on the probe project, 2026-12-15)

| Change | API | Result |
|---|---|---|
| Rename, flags (isAbstract) | REST commit, DataVersion with identity + payload | OK in place, same id, diagrams kept |
| Retype a usage | REST commit on the FeatureTyping (`type`) | OK |
| Move an element to another package | REST commit on its OwningMembership (`owningRelatedElement`) | OK, same id |
| Delete | REST commit, identity without payload | OK; its membership and the typings that pointed at it go too |
| New def, new feature in an existing def, new usage + connection, new state | GraphQL `insertTextualSysMLv2(parent, text)` | OK, about 12 s each |
| Change a value expression | GraphQL `editExpression` | OK |
| New element by REST commit | - | Answers 201, creates nothing |
| New `doc` or `comment` in an existing element | `insertTextualSysMLv2` | OK after the fork fix (was: timeout) |
| New transition between existing states | `insertTextualSysMLv2` | OK after the fork fix (was: not converted) |

Fork fix (`SysideSysMLTextImporter`): a snippet inserted into a definition or usage is wrapped in a definition of the
same kind (`state def`, `action def`, `part def`...) before parsing, and the wrapper's relationships are moved into the
parent, so members only valid in a body parse and names resolve in the parent's scope.

### File to SysON (after each chat turn that committed)

1. OpenSysML parses the previous and the new text; elements are matched by qualified name.
2. Changed attributes: REST commit by SysON id (qualified name to id map from the REST element list).
3. New elements: `insertTextualSysMLv2` of their text into the parent.
4. Removed elements: REST commit without payload.
5. Anything the deltas cannot express: delete and re-insert the smallest element that contains it (only that element's
   diagram nodes are lost).

### SysON to file (edits made in SysON)

1. The sync keeps the last element snapshot of the project and reads SysON's changes (poll or editing-context events).
2. Changes by id are mapped to qualified names and written into the text with OpenSysML's model edits, which keep
   comments and layout of the rest of the file.
3. One git commit per batch: `syson: <summary>`.

### What is built (2026-12-15)

- SysON side (fork, `application/chat/sync`): GraphQL `EditingContext.chatSyncIndex` (every element of the project's own
  model: id, kind, name, qualified name, owner, a digest of its own attributes and references) and
  `EditingContext.chatSyncText(elementId)` (SysON's text of one element). The index of brake lights (50,898 entries) takes
  about 2 s; the REST element list took over 2 minutes.
- Bridge (`sync.mjs`, `sysmlmcp.mjs`): the file's outline comes from OpenSysML (`document_symbols`).
  - File to SysON, after each chat turn that committed a model file: the file at the previous commit and now are diffed by
    qualified name into rename, delete, docs, replace and insert operations, applied by REST commit (rename, delete) and
    `insertTextualSysMLv2` (docs, insert, replace). A rename keeps the id, so typings and diagrams follow.
  - SysON to file, every 4 s while no turn runs: the index is diffed by id with the last snapshot; renames and deletes go
    through OpenSysML `apply_model_edit`, new elements are inserted as SysON's text into their owner's body, a changed
    element is rewritten with SysON's text. One commit per batch: `syson: <what>`.
  - No echo: after the bridge changes SysON it takes a new snapshot, keeping the old entries of elements the engineer
    changed in SysON meanwhile, so those still reach the file.
  - On only for the projects named with `--sync <editing context id>,...`: brake lights and the probe project, as
    `syson-chat start` starts the bridge. Polling asks for the light index (id, owner, digest: about 0.5 s on brake
    lights) every 5 s and for the full one only when something changed.
  - Brake lights was checked before turning it on: nothing in SysON is missing from the file; the 340 named elements
    of the file SysON does not name are metadata fields (`asil = ...`) and `perform a.b;` usages. A change to one of
    those is reported as not synced.
- Tested on the probe project: both directions and a real chat turn (doc change and a new part reached SysON, nothing
  came back). On brake lights: a part added and then deleted in SysON came and went in the file, two `syson:` commits,
  the file's content unchanged at the end.

Two writers (tested with an engineer editing SysON in Chrome during a chat turn, 2026-12-15):
- SysON edits made while Claude works wait for the end of the turn; Claude's changes go to SysON first, then the SysON
  edits are written into the file. On different elements both survive.
- On the same element the engineer's SysON edit wins: Claude's change to it is not sent, the chat shows "Conflict on
  <name>", and the file follows SysON (a rename is applied to the name Claude gave it).
- A SysON change that cannot be written into the file is tried again at each poll; after 3 failures it is reported once
  ("Gave up ...") and left for the engineer. Failures never move the snapshot past the change.
- The snapshot is saved in `bridge/sync-state/`, so SysON edits made while the bridge was down reach the file at the
  next start.

Not handled yet, reported in the chat as "Not synced to SysON":
- an element at the top of the file (SysON inserts text only into an element, not into the document's root);
- a changed declaration of a definition (its usages would lose their type if it were replaced);
- an element rewritten from SysON loses the comments and layout it had in the file.

### Rules

- One writer at a time: SysON edits made while Claude is working wait until the turn ends.
- Changes applied by the sync are tagged so they are not sent back.
- The SysON export is not used: it drops comments, `dependency` and some expressions.

## Permission modes (built)

Chosen per project in the panel, next to Send: **Plan (read only)**, **Ask before edits** (default), **Edit
automatically**. The CLI asks the bridge before any tool the mode does not allow (`--permission-prompt-tool stdio`,
`can_use_tool`); the panel shows the request with a preview and Allow / Allow all edits / Deny.

| Mode | Model files (`.sysml`, `.kerml`) | Simulations, pages, other files | Terminal commands |
|---|---|---|---|
| Plan | refused by the bridge; Claude proposes the change with ExitPlanMode (plan card) | asked (Allow / Deny) | read-only ones run; others asked |
| Ask before edits | asked | asked | read-only ones run; others asked |
| Edit automatically | allowed | allowed | all allowed |

Plan is the bridge's own mode on the CLI's default one: the CLI's plan mode refuses every write, so it could not
write a simulation page. Approving a plan switches the mode; the CLI restarts with `--resume` after that turn so its
tools and prompt follow the new mode.

## Setup, start, stop, update, reimport (built; tried on Windows only)

One Node program, `setup/kit.mjs`, with two thin launchers, each as `.bat` (Windows) and `.command` (macOS): `setup`, and`nsyson-chat` (a menu, or `syson-chat start|stop|update|reimport`).

- `setup`, once per engineer. Each step checks first and installs only what is missing, so it is safe to run again;
  `setup --check` only reports. Steps: Docker Desktop; Git, Node.js, Python (winget or Homebrew); Claude Code and the
  engineer's own login (`claude auth login`); the `sysml` plugin (`sysml-plugin/` in this kit) and OpenSysML 0.13.0's
  MCP server (its GitHub release, per platform); the SysON image (loads `syson-chat-image.tar`, or builds it with
  `build/build.sh`); the model and task folders (the model folder becomes its own git repository if it is not one);
  a SysON project made from the model (`setup/import_model.py`), whose editing context turns on live sync. It writes
  `syson-chat.config.json` and, on Windows, a desktop shortcut.
- `start` reads the config: Docker, the containers, re-imports any project SysON no longer has, the bridge with live
  sync (detached; its process id in `bridge/bridge.pid`, its output appended to `bridge/bridge.log`), then SysON in the
  browser. `--dry-run` prints the bridge command.
- `stop` stops the bridge it started and the containers. `update` pulls this repository fast-forward only, gets a newer
  image (`.tar`, registry pull, or `--rebuild` when the SysON source changed since the image's `syson-chat.commit`
  label), and restarts. `reimport` rebuilds the SysON projects from the files.
- `new` makes a model folder (empty package, git tagged `baseline`), `fork` clones a model's git repository at a chosen
  version (remote `source`), keeps the `.sysml` files at the top and moves the rest to `reference/<source>/` in one
  commit (not with `--full`), and tags that commit `baseline`; both import it into a new SysON project, make a task
  folder unless `--no-task`, add the model to `extra`, rewrite `bridge/map.json` and POST `/reload` to a running bridge
  (from this computer only: it refuses a request with an Origin). The chat panel runs them as `/new-model` and
  `/fork-model`: the bridge spawns the kit, shows its steps as tool lines and ends with a link to the new project.
- The bridge knows the main model's project (`--project`) and the mapped ones (`--map`, each with its folder and task).
  Any other SysON project gets no Claude Code, only a note on `/new-model`, so it never works in another model's folder.
- SysON's database is the Docker volume `syson-gabe_pgdata`. The `.sysml` file is the model of record, so losing the
  volume loses only what lives in SysON alone: diagram layout and walkthroughs.
- Config: `plugin`, `opensysml`, `image`, `mode`, `model`, `task`, `workspace` (the panel opens only files under it),
  `project` (editing context of the model's SysON project), `projectId`, `extra` (the other models:
  `{folder, project, projectId, task}`, each with live sync).

## Packaging and licenses

| Part | License | In the package? |
|---|---|---|
| `sysml` plugin | MIT (ours) | Yes |
| OpenSysML (`sysml-mcp`) | Apache 2.0 (`LICENSE`, `LICENSE-NOTICES.md`) | Yes, with its license files |
| SysON fork + Chat panel | EPL-2.0 | As a Docker image (or built from the fork) |
| Bridge, SysON MCP, launcher | ours | Yes |
| Claude Code CLI | Anthropic's terms | No: each person installs it and signs in with their own account |
| Docker Desktop, Node 20+, Python 3.10+, Git | their own | No: README prerequisites, checked by the launcher |
