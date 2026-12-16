# SysON chat: backlog

Items set aside while the architecture (edits, live sync, packaging) is closed first.

## Walkthrough UX from the chat

- **Show in SysON opens only the first step.** Asked for "the state machines", the agent built a 7-step walkthrough; the button
  opened one state machine and the engineer did not see that the other six were steps. (2026-12-15, user test)
- Ideas to weigh: show the step list in the chat card with a button per step; next/previous in the card; or open the
  Walkthrough panel on click instead of jumping to step 1.
- The agent's prompt for walkthroughs needs tuning: when to make one step per view vs. one overview, and how to say in the
  answer what each step shows.
- One walkthrough per SysON project: a chat walkthrough replaces the curated one. Consider keeping named walkthroughs.

## Chat panel

- New model from an attachment: attach a `.sysml` in the panel and offer "create a new SysON project from this model"
  (a folder, git, import, live sync), instead of running setup again. Today one model per setup; more go to `extra`
  in the config by hand.
- Publish the image from the fork's CI (multi-arch), so setup and update pull it instead of building it.
- A sample model in the kit, to try the chat without bringing one.

- Claude's multiple-choice questions (AskUserQuestion) are turned off; Claude asks in text with numbered options. A card
  with clickable options would be nicer.
- A results view inside SysON for OpenSysML runs (plots, traces, verdicts) instead of opening the files in a new tab.
- Text insertion takes about 12-17 s per call (SysON starts a Node parser each time): batch the sync's inserts.
