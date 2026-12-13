# FUTSAL TACTICS WORLD — X1: Advanced gameplay (experimental branch)

Source spec: the user's "Master prompt: advanced gameplay enhancement, ball control refinement and protected
experimental development" (2026-12-13, 113 sections). This file adapts it to the repo as it is; read this,
not the source. Where the source and this file differ, this file wins; where this file and the project's
`CLAUDE.md` differ on working rules (one task per session, token use, checks), `CLAUDE.md` wins.

Not a numbered milestone. All work is on the branch `experiment/advanced-gameplay` in the worktree
`C:\koodaus\futsal-advanced-gameplay`. The user playtests and alone decides about a merge.

---

## 1. Isolation (done in X1.0)

- Stable: `C:\koodaus\futsal-tactics-world`, branch `main`, baseline `9a7ea03` (Tournaments ...). The
  untracked `docs/prompts/M10a-desktop-edition.md` there is the user's and is not touched.
- Experimental: worktree `C:\koodaus\futsal-advanced-gameplay`, branch `experiment/advanced-gameplay`
  from `9a7ea03`. Dev server `npm run dev -- --port 5174 --strictPort` (`.claude/launch.json`:
  `dev-experiment`); stable keeps 5173.
- Data: everything persisted is `localStorage` (`src/ui/store.ts`), per origin; port 5174 is another
  origin, so the experimental build cannot read or overwrite the stable settings, tactic slots or
  tournament state. No save format changes.
- Dependencies: `package-lock.json` is out of sync with `package.json` on `main` (pre-existing; `npm ci`
  refuses). The worktree was installed with `npm install --no-save` so the lock file stays unchanged.
- Never: commit on `main`, merge, rebase, push, force anything, `reset --hard`, `clean`, deploy.
  Local commits on the experimental branch are allowed.

## 2. Baseline (measured 2026-12-13 in the worktree)

- `npx tsc -b --noEmit`: clean. `npx vitest run`: 551 passed, 1 skipped (552), 103 s.
- E2E: not run (no UI or input change yet).
- Solo-run benchmark (`tests/tactical/soloRun.test.ts`, X1.1, on `9a7ea03`): the human's man 8 m inside
  his own half, the computer in its kick-off shape, 12 s, 6 seeds per pattern. Columns: chance = ball
  within 8 m of the goal still ours; prog = best metres gained; passed = defenders behind him at the
  end; sep = mean ball-player distance; exp = share of time the ball is over 1 m from him.

  | profile | pattern      | chance | lost | foul won | out | prog | passed | sep  | exp  |
  | ------- | ------------ | ------ | ---- | -------- | --- | ---- | ------ | ---- | ---- |
  | elite   | straight     | 0/6    | 4    | 2        | 0   | 6.4  | 0.0    | 0.65 | 0 %  |
  | elite   | diagonal     | 0/6    | 0    | 0        | 6   | 9.8  | 0.0    | 1.89 | 36 % |
  | elite   | zigzag       | 0/6    | 5    | 0        | 1   | 6.2  | 0.0    | 2.66 | 60 % |
  | elite   | stopGo       | 0/6    | 5    | 1        | 0   | 4.7  | 0.0    | 0.57 | 0 %  |
  | elite   | closeControl | 0/6    | 3    | 3        | 0   | 1.7  | 0.0    | 0.27 | 0 %  |
  | elite   | evasive      | 2/6    | 3    | 1        | 0   | 14.1 | 0.7    | 0.56 | 0 %  |
  | fast    | straight     | 0/6    | 5    | 1        | 0   | 5.8  | 0.0    | 0.68 | 0 %  |
  | fast    | diagonal     | 0/6    | 2    | 1        | 3   | 12.7 | 0.0    | 2.69 | 46 % |
  | fast    | zigzag       | 0/6    | 6    | 0        | 0   | 6.1  | 0.0    | 2.51 | 57 % |
  | fast    | stopGo       | 0/6    | 5    | 1        | 0   | 4.5  | 0.0    | 0.59 | 0 %  |
  | fast    | closeControl | 0/6    | 3    | 3        | 0   | 1.7  | 0.0    | 0.27 | 0 %  |
  | fast    | evasive      | 1/6    | 5    | 0        | 0   | 12.4 | 1.3    | 0.58 | 0 %  |
  | weak    | straight     | 0/6    | 4    | 2        | 0   | 5.6  | 0.0    | 0.68 | 0 %  |
  | weak    | diagonal     | 0/6    | 5    | 0        | 1   | 9.6  | 0.0    | 1.85 | 40 % |
  | weak    | zigzag       | 0/6    | 5    | 1        | 0   | 6.0  | 0.0    | 2.69 | 60 % |
  | weak    | stopGo       | 0/6    | 6    | 0        | 0   | 4.2  | 0.0    | 0.57 | 0 %  |
  | weak    | closeControl | 0/6    | 4    | 2        | 0   | 1.8  | 0.0    | 0.27 | 0 %  |
  | weak    | evasive      | 1/6    | 3    | 1        | 1   | 11.8 | 0.3    | 0.56 | 0 %  |

  Read: after the 2026-12-12/13 patches a scripted solo run rarely gets through (4 chances in 108),
  but the ball is still glued (0.27-0.68 m, never over 1 m out) except when the `SPRINT_TURN` break
  throws it off on a sprint turn (diagonal, zigzag: 1.9-2.7 m, 36-60 %, many out). The profiles hardly
  differ: elite, fast and weak lose about equally, so the attributes do little. Bots are not a skilled
  human: they do not read the defence, so these numbers say more about the model than about difficulty.

## 3. Where the attached-ball feel comes from (audit, `src/simulation/MatchSimulation.ts`)

The carrier's ball is `b.ownerId === p.id`; the update is the dribble block (search `Dribble: a limited
spring`) and the sprint block above it. Found:

1. **A per-tick spring below sprint pace.** Every tick the ball's velocity is pulled to the owner's
   velocity plus `(target - ball) * k` toward a point 0.34-0.6 m in front of his facing (`k` 11, sole 16;
   rate 12-24 /s by `ballControl`, sole 22-34). This is velocity overwriting, not touches: the ball
   follows every move and turn. It is the main "glued" cause.
2. **`keepBallInFront`.** Each tick, a ball more than `CONTROL.frontAngle` off his facing is teleported
   round to his side and given his velocity: a turning player rotates the ball with him.
3. **The human's sprint "redirect" touch.** Any time the ball is off his facing within reach it is
   re-aimed to a spot in front of where he will be in 0.2 s: instant direction change with the ball.
4. **Steering between sprint touches.** Within `touchSteerReach` 0.9 m the rolling ball's lateral
   velocity is pulled into his line and its pace to 0.93 x his: the ball tracks him between touches.
5. **The human's jog is excluded from touch dribbling** (the user, 2026-12-09) so he always gets 1.
6. **Losses are bolted-on probabilities, not exposure.** `stealRate` per second in contact,
   `HUMAN_CARRY` (more after 3 s), `HUMAN_DRIBBLE.sprintSteal`, `SPRINT_TURN` (turn load, random loss,
   forced break at a >= 81° sprint turn), `POKE`, `LIVELY_BALL` heavy touches. Each patched a symptom of
   1-4 on top of the others (several from 2026-12-12/13); they overlap and contradict ("ball never
   behind him" v. "a turn loses it").

Possession for the tactics is `state.possessionTeam` (stable, separate from the ball); 59 AI reads of
`ball.ownerId` mean "who is on the ball". Both stay as interfaces.

## 4. Target model (one ball, one interaction)

- The ball is always physics (`src/physics/`): position, velocity, rolling friction. While carried it is
  **not** steered per tick. `ownerId` stays set while the carrier is the last toucher and the ball is
  within his control reach (the "controlled" state); it is cleared when it is out of reach (free).
- A **touch** is a discrete impulse when the ball is within reach (`CONTROL.touchReach`-like, by
  attribute) and the touch timer allows. Its direction is the stick (human) or the AI's move target;
  its strength sets the separation: close control short, normal medium, sprint long. Touch interval
  by mode and `dribbling`; spread by `ballControl`. Sole (LT, `sole` action today): short touches,
  stop on stick release, lateral drag and pull-back, from `soleControl`.
- A sharp turn at pace is just physics: the ball keeps rolling the old way until the player reaches
  it for the next touch. No forced break, no turn-load lottery.
- Defenders win a ball by **reaching it**: an exposed (out of the carrier's reach, or between
  touches nearer the defender) ball is a free ball for the existing pickup / poke code. The
  per-second steal lottery shrinks to contact while the ball is at the carrier's feet (shielding
  stays: body between ball and opponent).
- Same code for human and computer carriers. The AI's carrier logic (`carrier.ts`) asks for a
  direction and pace as today; tune its pace so it does not lose the ball, before changing any AI.

Initial values (hypotheses, tune by playing): separation close 0.3-0.65 m, normal 0.55-0.95, sprint
1.0-2.0; touch interval close 0.12-0.25 s, normal 0.18-0.35, sprint 0.25-0.5.

## 5. What exists already (keep, extend, do not duplicate)

- Controls (`src/input/InputMapping.ts`): A pass, B shoot, X through ball, Y switch, RT sprint, LT sole,
  RB called run, LB line change, D-pad tactics, Start menu. Triggers are read as **digital** today.
  Free: right stick (axes 2-3), L3, R3, Back. Keyboard has equivalents for all; keep them.
- Already there: sole control and shielding facing, one-touch input buffer (`inputBufferTime`),
  first-touch quality by `firstTouch` with heavy touches, called runs (RB, `calledRun.ts`), pokes and
  tackles with fouls, AI lane keeper and pressing, two staminas, rolling substitutions, futsal rules
  2025-26, aftertouch: check before X1.6.
- Protected (no rewrites): everything tactical (roles, rotations, formations, pressing, marking,
  set pieces, passing choice in `passing.ts`), keeper AI, rules, clock, subs, tournaments, data,
  saves, replays, camera, rendering, audio, UI.

## 6. Conflicts with earlier user decisions (in `PROGRESS.md`)

These ball-control decisions were patches of the glued ball and are superseded on this branch only:
"the carrier's ball is never behind him" (2026-12-09, `keepBallInFront`), "no touches at a jog for the
human" (2026-12-09), the `SPRINT_TURN` break and turn load, `HUMAN_DRIBBLE`, `HUMAN_CARRY` (2026-12-13).
Record in `PROGRESS.md` on this branch which were removed. `main` keeps them.

## 7. Tasks (one per session; tick in `PROGRESS.md` on this branch)

- X1.0 Isolation, audit, baseline, this file. (done)
- X1.1 Benchmark first: `tests/tactical/soloRun.test.ts` (kept, not `zz_`): the human's man from his
  own half against an organised AI team, scripted inputs (straight sprint, diagonal, left-right
  zigzag, stop-and-go, slow close control), 3 attribute profiles, fixed seeds. Records progress,
  defenders passed, losses, time to the box. Baseline numbers into this file. Limits loose for now.
- X1.2 Independent ball: replace the spring, `keepBallInFront`, redirect touch and between-touch
  steering by touch impulses (section 4) for human and AI. Keep `ownerId` / `possessionTeam`.
  Remove `HUMAN_DRIBBLE`, `HUMAN_CARRY`, `SPRINT_TURN` break/load if the benchmark shows exposure
  does their job. Fix tests that asserted glued behaviour (say which and why). AI v AI balance
  (shots, goals, pass %) must stay in its tested ranges; Lab drills keep their timings or are retuned.
- X1.3 Modes: close (LT held) / normal / sprint (RT) on that one touch model; sole stop on release,
  lateral drag, pull-back.
- X1.4 Analog triggers: read `pad.buttons[6|7].value`; RT 0..1 scales speed and touch length, LT 0..1
  scales control; both: LT wins below 0.5 RT. Keyboard stays digital (full value).
- X1.5 Right stick touches: a flick pushes the ball that way (forward, side, drag-back) through the
  same touch function; L3 or R3 stop. Without the ball the right stick does nothing yet.
- X1.6 First touch: the left stick (and RT) at arrival sets the receiving touch direction and length;
  check what exists first.
- X1.7 Defending pass: rerun the benchmark; only then narrow corrections (poke reach on exposed
  balls, jockey on LT without the ball). No new defensive AI.
- X1.8 Optional, each only if the above plays well: vibration (`vibrationActuator`, an on/off setting
  with FI/EN texts), aftertouch, shot types, directed runs (RB + right stick).
- X1.9 Handover: playtest guide (stable 5173 v. experimental 5174), commit list, merge procedure
  proposal, known limits. No merge.

Feature flags: one `EXPERIMENT` object in `SimulationConfig.ts` (default on in this branch) only for
what is cheap to switch off (analog triggers, right stick, vibration); the ball model itself is not
flagged: the stable worktree is the comparison.

## 8. Checks and reporting

As `CLAUDE.md`. Report measured numbers only; say when a test limit changes and why. E2E only after
input / UI changes. The user judges the feel; automated numbers do not prove fun.
