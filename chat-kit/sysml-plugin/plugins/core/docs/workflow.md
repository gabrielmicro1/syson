# Workflow

```mermaid
flowchart TD
  subgraph I["/sysml:intake"]
    I1[Questions] --> I2[Draft ConOps and E/E]
    I2 --> I3{Engineer approves}
  end
  subgraph M["/sysml:model  (skill: sysml-v2-modeling)"]
    M1[Write one level + mechanical checks]
    M1 --> M2[[model-reviewer agent<br/>checklist + weakness catalogue]]
    M1 --> M3[Engineer reviews in SysON or other tool]
    M3 -. optional .-> MW["/sysml:syson-walkthrough<br/>Claude in Chrome guides, read-only"]
    M2 --> M4[Merge and fix]
    M3 --> MR["/sysml:model-review<br/>engineer edits"]
    MR --> M4
    M4 --> M5{Engineer: continue?}
    M4 -. third round, or same finding twice .-> MP[[pragmatist agent<br/>fix now / record / drop + verdict]]
    MP -.-> M5
    M5 -- yes --> M1
  end
  subgraph P["/sysml:prompt-generation  (skill: sysmlgym-prompt-and-files)"]
    P1[Resync ConOps and E/E] --> P2{Engineer approves diff}
    P2 --> P3[Freeze golden, write prompt] --> P4[[task-qc-reviewer: checks 1-5]]
  end
  subgraph R["/sysml:rubric-generation  (skill: sysmlgym-rubric-builder)"]
    R1[Write rubric] --> R2[[task-qc-reviewer: 14 checks + Gate 1]]
    R2 --> R3{Engineer approves task}
  end
  X["/sysml:retro<br/>project lessons, then PR to this repo"]
  I3 --> M1
  M5 -- no, levels done --> P1
  P4 --> R1
  R3 --> X
  X -. maintainer merges, new version .-> M
```

Rules that hold across the diagram: whoever writes does not review; the engineer decides when a loop stops; nothing is published without an explicit yes.
