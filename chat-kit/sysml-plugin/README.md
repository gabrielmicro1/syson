# sysml-taskforge

A Claude Code workflow for systems engineers: build SysML v2 golden models with an independent AI review, turn them into SysmlGym tasks (prompt, inputs, rubric), and keep what was learned. Diagram: [plugins/core/docs/workflow.md](plugins/core/docs/workflow.md).

One plugin, `sysml`: commands, two reviewer agents, a pragmatist agent, reference skills, checklist, tools, templates.

Scope: road-vehicle systems. The checklist assumes automotive practice (ISO 26262 integrity levels, ECUs, vehicle buses).

## Requirements
- Claude Code (built with 2.1.334), git, Python 3.10+.
- The OMG Pilot implementation, the parser the platform uses, and a JDK 17+ for it: `python -I plugins/core/tools/pilot/pilot_check.py --install` (into `PILOT_HOME`, default `~/Tools/Pilot`). It is the parse gate.
- OpenSysML (`sysml` on the PATH, or `OPENSYSML_CLI`): runs the scenarios.
- Optional: Graphviz `dot` (E/E diagram render); SysON through Docker (review views, see `plugins/core/tools/syson/README.md`). Any other SysML v2 tool works for review.

## Install

Clone `https://github.com/ftpiovano/SysML---Modeling-Workflow---Micro1`, then:

```bash
claude plugin marketplace add <path to your clone>
claude plugin install sysml@sysml-taskforge
```

Restart Claude Code after installing. The commands call `python`; where only `python3` exists, add a `python` alias.

Update: pull the repository, then `claude plugin marketplace update sysml-taskforge` and `claude plugin update sysml@sysml-taskforge`.

## Use

Open Claude Code in an empty folder for your project and run, in order:

Start a new session for each command: the files carry the state, and a long session costs more.

| Command | Does |
|---|---|
| `/sysml:intake` | questions, project setup, draft ConOps and E/E |
| `/sysml:model` | write or fix the model one level at a time; independent AI review |
| `/sysml:model-review` | explain and apply the changes you made in your tool |
| `/sysml:syson-walkthrough` | guided, read-only tour of the model in SysON with Claude in Chrome |
| `/sysml:prompt-generation <task>` | resync inputs, freeze the golden, write the prompt, QC |
| `/sysml:rubric-generation <task>` | rubric, QC, Gate 1, your approval |
| `/sysml:retro` | record lessons; propose general ones by pull request |

Use the full names: a bare `/model` is Claude Code's model picker.

Your project folder holds `project.yaml`, `models/`, `tasks/` and `playbook/lessons_log.md`. This repository holds only the workflow.

## Contribute
Run `/sysml:retro` from your project, or open a pull request. This repository holds only the plugin; the maintainer keeps the test suite and runs it on every pull request before merging. Never add a real task, golden, rubric, solver answer or client material. The maintainer merges and publishes a version.

## Status
- Run once end to end on an invented toy system, with simulated engineer answers: intake, model (concept level), prompt, rubric and retro. The fixes that followed have not been run live.
- Not run yet: `/sysml:model-review`, the logical and physical levels, extension tasks.

## Licence
[MIT](LICENSE). `sysml-v2-modeling` is adapted from CC BY 4.0 material and stays under CC BY 4.0: see [LICENSE-NOTICES.md](LICENSE-NOTICES.md).
