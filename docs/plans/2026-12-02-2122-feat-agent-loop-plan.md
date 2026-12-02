---
title: Agent Loop - Plan
type: feat
date: 2026-12-02
topic: agent-loop
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Agent Loop - Plan

## Goal Capsule

**Objective:** Leonard can pick a graded version of the public site and have that pick replace the live site, or leave the live site untouched when nothing clears.

**Means:** Fifty agents in three camps, each camp producing one version per round.

**Product authority:** This plan owns the loop. The new front end the loop produces is not active scope. The existing brief stays the content the camps start from.

**Open blockers:** None.

**Execution profile:** Prove the run states and the promote guard with fixtures before any camp is launched.

**Who finishes:** An implementer lands the units. Leonard sets the bar and picks. The loop opens the pull request. Only that pick merges it.

## Product Contract

### Summary

A run splits fifty agents into three camps. Each camp designs, desktop-tests, and grades one version of weekend, past, and how it works. Leonard sees the grade and what changed. A pick of a version that cleared a strong pass replaces the live site. Three rounds is the cap. A miss leaves the live site as it is.

### Problem Frame

The page should look and feel good, and every section should earn its place, without Leonard reviewing an unbounded set of drafts. The current site has no loop that produces competing versions, grades them for a hiring reader, and ships only a pick that cleared.

### Key Decisions

- **Three camps.** Governs R1, R2. Chosen over kill-and-replace and over one shared argument, because three versions need three owners.
- **Keep-reading is the strong pass.** Governs R6. Honesty, one job per section, and desktop feel are scored and may be weaker.
- **A pick ships.** Governs R11. A miss does not. Governs R12.
- **All fifty work every round.** Governs R1. Chosen over a pool that sits idle.
- **Desktop only.** Governs R5. Phone is a later pass.
- **Flashy motion is in.** (session-settled: user-directed — chosen over a short fade only: Leonard asked for flashy transitions.) Governs R4.
- **Colour chips, not crests.** (session-settled: user-directed — chosen over club badges: badges are not licensed.) Governs R4.

### Actors

- A1. Leonard. Sets the bar, picks, and can reject a version that cleared.
- A2. The hiring-manager reader. The audience the grade is for. Not a person in the run.
- A3. A camp. Designs, tests, and grades one version.

<!-- ce-section: work-relationships -->
### How This Work Fits Together

This plan covers the loop. The broader request also included a new front end. That area is the current understanding, not a roadmap.

- The new front end can proceed independently of this plan as content the camps start from. It shares the honesty rules and the brief. A later plan may revise it.

### Requirements

**Run**

- R1. Every round uses fifty agents, and every agent designs, tests, and grades.
- R2. The fifty split into three camps, and each camp produces one version.
- R3. A version covers weekend, past, and how it works.
- R4. A version may change layout, motion, and which sections show. The numbers stay honest, tipster language stays out, motion may be flashy and must not imply a win, and clubs are colour chips.
- R5. A version is tested on desktop before it is graded.

**Grade**

- R6. The grade's strong pass is that a hiring manager would keep reading. Honesty, one job per section, and desktop feel are scored and may be weaker and still pass.
- R7. A section stays only when it does a job no other section on that version does.
- R8. Leonard sees, beside each version, its grade and what changed from the version it beat.
- R9. Leonard sets the bar before the run. The default bar is a strong pass, and most versions should fail it.

**Stop and ship**

- R10. A run stops when a version clears the bar, or after three rounds, whichever comes first.
- R11. Leonard's pick of a version that cleared replaces the live site.
- R12. When nothing clears, the live site stays as it is and Leonard sees the best failures.
- R13. The next round keeps the highest-graded version and replaces the other two.

### Key Flows

```mermaid
flowchart TD
  start[Leonard sets the bar] --> round[Three camps each build one version]
  round --> gate[Desktop build and honesty gate]
  gate --> grade[Grade the versions that passed the gate]
  grade --> clear{Any shown version clears?}
  clear -->|yes| pick[Leonard picks or rejects]
  pick -->|pick| ship[Pull request replaces the three pages]
  pick -->|reject| left{Rounds left?}
  clear -->|no| left
  left -->|yes| keep[Freeze the highest, replace the other two]
  left -->|no| stay[Live site unchanged, show best failures]
  keep --> round
```

- F1. A clear
  - **Trigger:** A version's grade meets the bar.
  - **Actors:** A1, A3
  - **Steps:** Camps show three versions with grade and diff. Leonard picks one that cleared. That pick replaces the live site.
  - **Covered by:** R8, R10, R11
- F2. A reject
  - **Trigger:** Leonard rejects the version that cleared.
  - **Actors:** A1, A3
  - **Steps:** If this is not round 3, the next round keeps the highest grade and replaces the other two. If this is round 3, the run ends and the live site stays.
  - **Covered by:** R10, R12, R13
- F3. A miss
  - **Trigger:** Three rounds end with nothing at the bar.
  - **Actors:** A1
  - **Steps:** The live site is unchanged. Leonard sees the best failures.
  - **Covered by:** R12

### Acceptance Examples

- AE1. Clear and ship
  - **Covers R6, R11.**
  - **Given:** Round 1, and one version grades as a page a hiring manager would keep reading.
  - **When:** Leonard picks it.
  - **Then:** The live site becomes that version.
- AE2. Reject keeps the best
  - **Covers R13.**
  - **Given:** A version cleared and Leonard rejects it.
  - **When:** A round remains and the next round starts.
  - **Then:** That highest grade remains, frozen, and the other two versions are new.
- AE3. Three rounds, no clear
  - **Covers R12.**
  - **Given:** Rounds 1 to 3 produced no version at the bar.
  - **When:** The run ends.
  - **Then:** The live site is the one from before the run, and Leonard can see the best failures.
- AE4. A repeated job is cut
  - **Covers R7.**
  - **Given:** Two sections on a version do the same job.
  - **When:** The camp grades it.
  - **Then:** One of those sections is gone before the version is shown.
- AE5. Weaker scores can still pass
  - **Covers R6.**
  - **Given:** A version is one a hiring manager would keep reading, and its desktop feel is only adequate.
  - **When:** It is graded.
  - **Then:** It can still clear a strong pass.
- AE6. Reject on round 3
  - **Covers R10, R12.**
  - **Given:** Round 3, and a version cleared.
  - **When:** Leonard rejects it.
  - **Then:** The run ends. The live site is unchanged. Leonard sees the best failures, including the one he rejected.
- AE7. A gated failure is withheld
  - **Covers R4, R5.**
  - **Given:** One camp's version fails the desktop build, or its published numbers differ from the ledger.
  - **When:** The round is shown.
  - **Then:** That version is absent. The other camps are still shown. The round still counts.

### Success Criteria

- Leonard can tell, from the grade and the diff alone, which version beat which.
- A run never replaces the live site except by Leonard's pick of a version that cleared.

### Scope Boundaries

- Phone layout and phone motion.
- Club crests and badges.
- Shipping a failure without Leonard's pick.
- Changing the published probabilities, the ledger, or the model.
- A written verdict with no redesign. Versions are the output.

### Dependencies / Assumptions

- Camps start from the current public site and the existing brief for weekend, past, and how it works.
- "The version it beat" on round 1 is the live site. After that, a new version is diffed against the kept highest.
- Product Contract preservation: restructured, no scope change. F2 now ends on round 3. Remainder and grade words moved to KTD1 and KTD2.

### Outstanding Questions

None. Remainder placement and the grade words are KTD1 and KTD2.

## Planning Contract

Product Contract preservation: restructured, no scope change. F2 ends on round 3. Remainder and grade words are KTD1 and KTD2.

### Key Technical Decisions

- **KTD1. Camps of 17, 17, and 16.** Camp 3 has 16. On a later round the camp that owns the frozen version only re-tests and re-grades it. The other two camps build replacements. All fifty still work. Governs R1, R2, R13.
- **KTD2. Grade words are fail, pass, and strong pass.** Only strong pass clears the default bar. Leonard may set the bar to pass before a run, per R9.
- **KTD3. Round 3 reject is terminal.** No fourth round. The live site stays. Governs R10, R12.
- **KTD4. A gate failure withholds that version only.** Desktop build failure, or published numbers that differ from the ledger, keeps that version off the round. The other camps still show. Governs R4, R5.
- **KTD5. The kept version is frozen.** Its files do not change. A tie keeps the incumbent. If neither is the incumbent, the lower camp number wins. Governs R13.
- **KTD6. Ship is a pull request.** It may change the three page presentations under `web/src/pages/` and the styles and components they use. It may not change `data/ledger/`, the model, or `src/jobs/`. `npm run check:metrics` in `web/` must pass. The pull request merges only after Leonard's pick of a version that cleared. Governs R11, R12.

### High-Level Technical Design

```mermaid
stateDiagram-v2
  [*] --> building
  building --> awaiting_pick: at least one shown version
  building --> advancing: none cleared and rounds remain
  building --> missed: none cleared and round is 3
  awaiting_pick --> shipped: Leonard picks a version that cleared
  awaiting_pick --> advancing: Leonard rejects and rounds remain
  awaiting_pick --> missed: Leonard rejects on round 3
  advancing --> building
  shipped --> [*]
  missed --> [*]
```

Camps work on branches, not on the live `web/` tree. A run record holds the round, the bar, each version's grade, the diff target, and whether it was withheld. Promote reads that record and refuses to open the pull request without a pick of a cleared version.

### Assumptions

- The kept version's diff stays the one from the round it became highest. New versions diff against that kept version.
- A round may show fewer than three versions when one or more are withheld.
- External research was skipped. The page patterns in `web/` are enough, and the loop shape was already chosen.

### Sequencing

U1 before U2. U2 before U3 and U4. U5 after U1 through U4. U6 after U5. U7 after U6.

## Implementation Units

- U1. Run record
  - **Goal:** A run can be in building, awaiting pick, advancing, missed, or shipped, and can resume from the last completed round.
  - **Requirements:** R9, R10
  - **Files:** `loop/run_state.py`, `tests/test_loop_run_state.py`
  - **Approach:** One record per run. States match the diagram. Round 3 reject and a three-round miss both end as missed.
  - **Test scenarios:** A new run starts in building at round 1. A clear moves it to awaiting pick. A reject with rounds left moves it to advancing and then building at the next round. A reject on round 3 moves it to missed. A resume loads the same state and does not open a pull request.
  - **Verification:** `pytest tests/test_loop_run_state.py`
- U2. Camp branches
  - **Goal:** Three isolated branches, sized 17, 17, and 16, none of which is the live tree.
  - **Requirements:** R1, R2, R3
  - **Files:** `loop/camps.py`, `tests/test_loop_camps.py`
  - **Approach:** Assign agents to camps per KTD1. The frozen camp on a later round is marked re-grade only.
  - **Test scenarios:** Fifty assignments sum to 17, 17, and 16. The live branch name is not one of the camp branches. After a keep, the highest camp is re-grade only and the other two are build.
  - **Verification:** `pytest tests/test_loop_camps.py`
- U3. Desktop and honesty gate
  - **Goal:** A version that fails the build, or whose published numbers differ from the ledger, is withheld.
  - **Requirements:** R4, R5
  - **Files:** `loop/gate.py`, `tests/test_loop_gate.py`
  - **Approach:** Run `npm run build` and `npm run check:metrics` in `web/` for that camp's tree. Compare rendered probabilities to `web/src/data/ledger-*.json`. A failure marks the version withheld and does not stop the other camps.
  - **Test scenarios:** A fixture with a changed probability is withheld. A fixture that matches the ledger and is marked built is shown. One withheld camp does not withhold the other two.
  - **Verification:** `pytest tests/test_loop_gate.py`
- U4. Grade and diff
  - **Goal:** Each shown version has fail, pass, or strong pass, plus what changed from the version it beat.
  - **Requirements:** R6, R7, R8
  - **Files:** `loop/grade.py`, `tests/test_loop_grade.py`
  - **Approach:** Per KTD2. A duplicate section job is removed before the version is shown, per R7. Diff target is the live site on round 1 and the kept version after that.
  - **Test scenarios:** Strong pass clears the default bar. Pass does not, unless the bar was set to pass. Two sections with the same job yield one section. A round-2 diff names the kept version, not the live site.
  - **Verification:** `pytest tests/test_loop_grade.py`
- U5. Orchestrator
  - **Goal:** A round ends in awaiting pick, advancing, or missed, and the next round freezes the highest.
  - **Requirements:** R1, R10, R13
  - **Files:** `loop/orchestrate.py`, `tests/test_loop_orchestrate.py`
  - **Approach:** Use the U1 states. Tie-break per KTD5. Do not launch fifty live agents in the test. Feed fixture grades.
  - **Test scenarios:** Three fixture grades with one strong pass end awaiting pick. No strong pass before round 3 ends advancing and the highest is frozen. No strong pass on round 3 ends missed. A tie keeps the incumbent.
  - **Verification:** `pytest tests/test_loop_orchestrate.py`
- U6. Bar and pick
  - **Goal:** Only Leonard can set the bar, pick, or reject.
  - **Requirements:** R9, R11
  - **Files:** `loop/pick.py`, `tests/test_loop_pick.py`
  - **Approach:** The record stores the bar and the pick. No agent path writes them.
  - **Test scenarios:** A pick of a version that did not clear is refused. A pick of a withheld version is refused. A pick of a strong pass is stored. A reject stores no pick.
  - **Verification:** `pytest tests/test_loop_pick.py`
- U7. Promote
  - **Goal:** A valid pick opens a pull request that replaces the three pages and does not touch the ledger or the model.
  - **Requirements:** R11, R12
  - **Files:** `loop/promote.py`, `tests/test_loop_promote.py`
  - **Approach:** Per KTD6. Refuse when the state is not awaiting pick, when the pick is missing, or when the diff touches `data/ledger/`, `src/jobs/`, or model files. The test uses a fixture diff and does not push.
  - **Test scenarios:** Missing pick opens nothing. A pick plus a page-only diff is allowed. A diff that edits a ledger file is refused. A missed run opens nothing.
  - **Verification:** `pytest tests/test_loop_promote.py`

## Verification Contract

- `pytest tests/test_loop_run_state.py tests/test_loop_camps.py tests/test_loop_gate.py tests/test_loop_grade.py tests/test_loop_orchestrate.py tests/test_loop_pick.py tests/test_loop_promote.py`
- For a camp tree that is actually built: `npm run build` and `npm run check:metrics` in `web/`.
- `pytest tests/test_leakage.py` when a version's copy is in the diff, so tipster language stays out.

## Definition of Done

- U1 through U7 are landed, and each unit's pytest command passes.
- A fixture run can reach shipped only with a pick of a cleared version, and missed leaves the live tree untouched.
- Abandoned camp branches and experimental files from the run are not left in the diff that merges.
- The Product Contract's R-IDs still mean what they meant when this plan was confirmed.

## System-Wide Impact

The loop can open a pull request against the public site. It must not change published probabilities, the ledger, or the model. Camp work stays off the live tree until that pull request merges.

## Risks & Dependencies

- Fifty agents in one round is expensive. The tests use fixtures so the state machine can be proved without launching them.
- Flashy motion can make a desktop check flaky. The gate is the build and the numbers, not a pixel match of the motion.
- This checkout may lag `main`. Camps start from the `main` that contains the current public site, including colour chips once that merge is on the branch they fork.

## Sources / Research

- `web/src/pages/index.astro`, `web/src/pages/past.astro`, `web/src/pages/how-it-works.astro` are the three pages.
- `web/package.json` scripts `build` and `check:metrics` are the gate commands.
- `tests/test_leakage.py` is the copy gate.
