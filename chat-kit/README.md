# SysON chat kit: the SysML Co-pilot panel, run locally

This folder runs SysON with the **SysML Co-pilot** chat panel on your own computer. The panel talks to your own
Claude Code login through a small local program (the bridge). Nothing is hosted or shared: SysON answers on
`127.0.0.1:8081`, the bridge on `127.0.0.1:8090`, and only this computer can reach them.

```
Browser: SysON + Chat panel ──► bridge (Node, :8090) ──► your Claude Code CLI ──► sysml plugin + 2 MCP servers
        │                          │                                              ├─ OpenSysML: works on the .sysml file
        ▼                          └─ live sync: .sysml file ⇄ SysON project      └─ SysON MCP: talks to SysON's API
Docker: SysON app (:8081) + PostgreSQL
```

How the pieces fit is in [ARCHITECTURE.md](ARCHITECTURE.md); ideas set aside are in [BACKLOG.md](BACKLOG.md).

## Status

- **Windows**: tried on one Windows 11 computer.
- **macOS**: the scripts are written for it but **have not been run on a Mac yet**. Expect to be the first to try them.
- Linux: not targeted, though nothing in the kit is Windows-only except the launchers.

## What is in this folder

| | |
|---|---|
| `setup` | first-time setup (`.bat` on Windows, `.command` on macOS) |
| `syson-chat` | everything else: a menu with Start, Stop, New model, Fork a model, Update, Reimport; or `syson-chat start` and so on. Both run `setup/kit.mjs`. |
| `bridge/` | the bridge: chat relay, pages and task zip, live sync |
| `mcp/syson_mcp.py` | the SysON MCP server the chat uses (walkthroughs, finding elements) |
| `sysml-plugin/` | the `sysml` Claude Code plugin the chat loads: skills, agents, checkers (a copy of its own repository) |
| `build/build.sh` | builds the SysON image from this repository |
| `docker-compose.yml` | SysON and its database |

## What you need

| | Why | Notes |
|---|---|---|
| 16 GB RAM, ~10 GB free disk | SysON in Docker takes 2-4 GB of RAM | |
| Docker Desktop | runs SysON and its database | Windows: admin rights, WSL2 and a restart the first time. Open it once to accept its terms. Paid licence in companies over 250 people. |
| Node.js 20+ | runs the kit and the bridge | `setup.bat` installs it on Windows; on macOS `brew install node` first. |
| Git, Python 3.10+ | git: one commit per chat turn; Python: the SysON MCP server | setup installs them (winget on Windows, Homebrew on macOS). |
| Claude Code, logged in | the chat runs on **your own** Claude account (a paid plan or a Console account) | setup installs it and runs `claude auth login`. |
| The SysON image `syson-chat:local` | SysON with this branch's panel | setup builds it, or loads `syson-chat-image.tar` if you were given one. See below. |

Ports 8081 and 8090 must be free: stop any other SysON on 8081 first.

### The SysON image: build or download

The image is SysON with the chat panel, packed so Docker can run it. Two ways to get it:
- **Build it** from this repository (what setup offers today): 10-20 minutes, and it needs JDK 21, Maven, Node, Docker
  and `gh` logged in with the `read:packages` scope (SysON's packages come from GitHub Packages). JDK and Maven are
  taken from the PATH or from `JAVA_HOME` / `MAVEN_HOME`; a `build/build.env` file (not in git) can set them.
  Logs go to `build/logs/`. You can also run `build/build.sh` yourself in Git Bash or Terminal.
- **Download it** once it is published (not yet): nothing to install, a few minutes. Then `image` in
  `syson-chat.config.json` names it (for example `ghcr.io/<owner>/syson-chat:<tag>`) and setup and update pull it.

## Install

Run **`setup`** (`setup.bat` on Windows, `setup.command` on macOS). Each step checks whether its piece is there and
installs only what is missing, so it is safe to run again; `setup --check` only reports.

It asks for:
- the **model folder**: a folder with your `.sysml` file. To start a model from scratch, make a folder with an empty
  `model.sysml` (or a single `package MyModel;`). If the folder is not its own git repository, setup makes it one.
- the **task folder** (optional): a SysmlGym task (prompt, inputs, rubric). Leave it empty if you have none.

It then imports the model into a new SysON project, writes `syson-chat.config.json` (this computer's settings, not in
git) and, on Windows, puts a **SysON Chat** shortcut on the desktop.

## Use

1. Double-click the **SysON Chat** shortcut on the desktop (Windows), or `syson-chat` and choose **Start**. It starts
   Docker, SysON and the bridge, then opens http://localhost:8081. `syson-chat start --dry-run` prints what it would start.
2. Open your project. The **Chat** panel is in the right sidebar.
3. Pick a mode at the bottom of the panel:
   - **Ask**: Claude reads freely; every edit or command asks you first (Allow / Deny in the panel).
   - **Plan**: the model files are read only; Claude proposes changes as a plan.
   - **Auto**: edits and commands run without asking.
4. Try: *"Check the model and list the errors"*, *"Add a part def Battery with an attribute capacity"*, or
   *"Show me the state machines in SysON"* (it builds a walkthrough; **Show in SysON** opens it).

What to expect:
- Every chat turn that changed the model folder is one git commit (`chat: ...`), so any change can be undone with git.
- **Live sync**: a change Claude makes to the `.sysml` appears in SysON a few seconds later; an edit you make in SysON
  is written back into the `.sysml` and committed (`syson: ...`). On a conflict SysON wins.
- Pages Claude writes (simulation traces, plots, reports) get an **Open** button; the panel menu has **Download task
  bundle (.zip)** and **Open task review**.

## Several models: /new-model and /fork-model

Each model has its own folder, git repository, SysON project, live sync and conversation. Open a model's project in
SysON and the chat panel works on that model.

Type these in the chat panel (the bridge runs them itself, Claude does not):

- **`/new-model <name>`**: makes `<models>/<name>/<name>.sysml` with an empty package, a git repository tagged
  `baseline`, a SysON project with live sync, and a task folder `<tasks>/<name>/inputs/`. The answer has a link that
  opens the new project. From there, the plugin's `intake` and `model` skills build the model in the chat.
- **`/fork-model <name> [<tag or commit>]`**: copies the model of the project you are in, to make new tasks from it
  without touching it: at its latest version, or at the tag or commit you give. The fork is a git clone: it keeps the
  history, its remote `source` is the original, and the tag `baseline` marks the version it started from. It gets its
  own SysON project and task folder. Forking a large model takes as long as its first import (minutes).
  The fork starts from the model, not from the work that built it: only the `.sysml` files stay at the top. The rest
  of the source folder (reviews, notes, decisions, outputs) moves to `reference/<source>/` to read for background, and
  the source's `CLAUDE.md` is renamed there so the chat does not follow it; a new `CLAUDE.md` says where the fork came
  from. Add `--full` to keep the source folder exactly as it is.

Add `--no-task` to either to skip the task folder. New models go next to the main model's folder; task folders next to
its task folder. The same commands work in a terminal: `syson-chat new` and `syson-chat fork` (they ask, or take
`--name <name>`, `--task` / `--no-task`, `--no-browser`, and for fork `--from <model folder>`, `--ref <tag or commit>`, `--full`).

A SysON project made by hand (a blank project, an upload) has no model folder, so its chat panel only says so: make
models with `/new-model` instead.

To remove a model, delete its project in SysON and its folder; the kit forgets it at its next `start`, `new` or `fork`.
Its task folder is left for you to keep or delete.

## The file is the model; SysON's project can be rebuilt

The `.sysml` file (in git) is the model of record. SysON's project is built from it, so it can always be rebuilt:
**`syson-chat reimport`** deletes the SysON project and imports the file again. What lives only in SysON is lost: the layout of
diagrams you arranged by hand, and the walkthrough. `start` does this by itself when a project is missing (for
example after the database was reset).

SysON's database lives in the Docker volume `syson-gabe_pgdata`, so projects survive restarts and updates.

## Stop

Run **`syson-chat`** and choose **Stop** (or `syson-chat stop`): it stops the bridge and the SysON containers. Projects are kept.
Do not run `docker compose down -v`: it deletes the database (then `start` re-imports the models from their files).

## Update

Run **`syson-chat`** and choose **Update** (or `syson-chat update`). It pulls this repository (fast-forward only; local edits are never overwritten), gets a newer SysON
image if there is one, and restarts. `syson-chat update --check` shows what would change. When the image is built here and the
SysON code changed, `syson-chat update --rebuild` builds it again. OpenSysML stays on the version setup installed (0.13.0).

## When something goes wrong

| Where | What |
|---|---|
| `bridge/bridge.log` | the bridge and the sync (each start is appended) |
| `docker logs syson-gabe-app-1` | SysON |
| `build/logs/` | the image build |
| `syson-chat start --dry-run` | the exact bridge command |

## Known limits

- macOS not tried yet (see Status). The image is not published yet: it is built locally.
- Live sync: changes at the top level of the file and changed definition declarations are not synced; each inserted
  element takes 12-17 s in SysON.
- Security model: the bridge accepts only the SysON page on localhost, without a token; any program on this computer
  could still call it. In Ask mode the plugin's checkers (`python -I ...`) run without asking.
- `sysml-plugin/` is a copy of the plugin's own repository; changes to the plugin are made there and copied here.
