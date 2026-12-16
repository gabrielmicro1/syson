---
name: retro
description: Record what this project taught, modelling first, and propose the general lessons to the shared plugin repository by pull request, after the engineer approves the draft.
disable-model-invocation: true
argument-hint: "[task or model name]"
---

# Lessons

Arguments: `$ARGUMENTS`. Work from the project root (`project.yaml` here or above; none: point to `/sysml:intake`). Talk to the engineer in their language.

## 1. Project lessons first

The retro is first about modelling. The engineer reviews the model while working on it, and what they pick up there (a checklist condition added or changed, a model rule, a recurring review finding, a construct the parser rejected) is what improves the next model. Go through these before anything else, for every level worked on:

- `models/<m>/CHANGELOG.md` and `decisions.md`, every round, not only the newest.
- The findings of every `reviews/review_<level>_r*.md`: which kinds came back in more than one round, and which a fix round introduced.
- Every change made to the checklist, the model rules or a skill during the project. Compare the installed plugin copy with the shared repository (`git log` and `git diff` against its `main`): a change that exists only locally goes into the draft as it is.

Lessons about the task platform (forms, gates, runs, QC) come second and stay short.

Read `playbook/lessons_log.md`, the newest `reviews/` of the models and tasks worked on, `tasks/<t>/gates.md` and this conversation. Write the project lessons first, newest first, in `playbook/lessons_log.md`: what happened, why, what to do next time. Show them, then commit that file. Stop here if none applies to other projects.

## 2. General draft

Keep only lessons that would help on any project. Rewrite each so that it carries no names (people, companies, products, systems), no model content (element names, IDs, requirement text, values), no run ids or scores, no client data and no local paths.

For each one name the target in the shared repo: `plugins/core/playbook/lessons_general.md`, a skill, the checklist, or a tool. A first sighting is marked `candidate`; a lesson already there as `candidate` and seen again is promoted to `rule`. Do not add a second line for an existing lesson.

Write the draft to a new folder outside the project and outside the plugin. Put a private deny list (one regular expression per line: model, package, task, company and people names of this project) in another folder, and run:

```bash
python -I "${CLAUDE_PLUGIN_ROOT}/tools/leak_scan.py" <draft folder> --source <project root> --deny <deny list file>
```

Fix every hit and run it again until it prints `leak scan: clean`. The scan does not understand meaning: also read the draft yourself for anything that identifies the project.

## 3. Approval

Show the full draft and the scan result. Nothing leaves the machine without the engineer's yes to that exact text.

## 4. Pull request

Never edit the installed plugin copy. With the engineer's yes: ask for their clone of the shared repository (or clone it into a new folder), create a branch, apply the draft, run the leak scan on the clone with `--deny` only, without `--source` (the plugin templates are what the project was made from, so they would always match), commit, push the branch and open the pull request with `gh`. The maintainer runs the test suite, decides and publishes a version.

If `gh` is missing, not signed in, or there is no access to the repository, say so, leave the draft as a file, and give its full path for the engineer to send to the maintainer.
