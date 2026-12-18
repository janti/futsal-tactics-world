# X1 handover: advanced gameplay (experimental branch)

Status on 2026-12-18. The branch is `experiment/advanced-gameplay` in the worktree
`C:\koodaus\futsal-advanced-gameplay`. It has 46 commits on top of `9a7ea03` (`main`) plus this
document. Nothing has been merged, pushed or deployed. The user alone decides about a merge. Plan and
rules: `docs/prompts/X1-advanced-gameplay.md`. Controls: `docs/X1-controls.md`.

## 1. State of the checks (measured on the last commit before this document, `84edd97`)

| Check                  | Result                                                                     |
| ---------------------- | -------------------------------------------------------------------------- |
| `npx tsc -b --noEmit`  | clean                                                                      |
| `npx vitest run`       | 591 passed, 1 skipped (592). Baseline on `9a7ea03`: 551 passed, 1 skipped. |
| `npx oxlint src tests` | 0 warnings, 0 errors                                                       |
| `npm run test:e2e`     | 16 passed (4.9 min)                                                        |

`difficulty.test.ts` sometimes times out at 30 s under the full run's load. It passes when run alone,
and no assertion fails.

## 2. Playtest guide: stable 5173 v. experimental 5174

### Starting both

Stable (`main`), in `C:\koodaus\futsal-tactics-world`:

```powershell
npm run dev -- --port 5173 --strictPort
```

Experimental, in `C:\koodaus\futsal-advanced-gameplay`:

```powershell
npm run dev -- --port 5174 --strictPort
```

Open http://localhost:5173/ and http://localhost:5174/ side by side.

Each port is its own origin, so settings, tactic slots and tournaments are kept apart. The
experimental build cannot change the stable data.

After code changes, reload the page (F5). A match already running may keep the old code.

To compare like with like, use the same teams, the same "player switching when defending" and
"passing assistance" settings, and the same camera. The controls are in the Controls tab, with
pictures, and in `docs/X1-controls.md`.

### What to compare

Play each item on both ports and judge the feel. The numbers in the tests do not prove fun.

| #   | Situation                       | Stable 5173            | Experimental 5174: what to look for                                                                                                                                                               |
| --- | ------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Dribbling at a jog and a sprint | Ball glued in front    | The ball is free. Each touch pushes it; the sprint touch rolls further. Is it controllable? Do you lose it when you should?                                                                       |
| 2   | Sharp turn at full sprint       | Ball stays             | The ball rolls on and you have to go back for it. A turn without the sprint keeps it.                                                                                                             |
| 3   | LT (analog) / sole              | –                      | Stop the ball dead, shield it from a near opponent, drag it sideways, pull it back. A half-pressed LT gives a touch between the normal and the close one.                                         |
| 4   | RT (analog)                     | Digital sprint         | The sprint pace and touch length follow how far RT is pressed.                                                                                                                                    |
| 5   | Right stick with the ball       | –                      | A flick pushes the ball that way; L3 or R3 stops it.                                                                                                                                              |
| 6   | First touch                     | Ball stops at the feet | The left stick held when the pass arrives takes it away that way; RT makes it longer.                                                                                                             |
| 7   | Defending                       | –                      | A poke at a ball the carrier has exposed; LT without the ball is a side-on jockey.                                                                                                                |
| 8   | Loose balls and contests        | –                      | Control goes to the man who gets there first. Two players racing for it fight for it; it does not roll past both.                                                                                 |
| 9   | Our keeper                      | –                      | He is yours only when your pass to him is arriving, at his restart (he walks to a goal clearance ball himself) and while he has the ball. Shots, rebounds and loose balls are the computer's.     |
| 10  | Hard pass back to the keeper    | –                      | Any button (plain, chip, through ball) goes along the floor to his feet, and his first touch takes the pace off. With the stick still held from the pass, he does not walk off it.                |
| 11  | Back-pass rule                  | Same                   | If the keeper has played it in his own half and no opponent has touched it since, playing it again gives the opponents an indirect free kick, with a HUD message. It is the player's job to know. |
| 12  | Keeper positioning              | On his line more       | With no defender in the shooting triangle, he comes out up to 5 m to narrow the angle.                                                                                                            |
| 13  | Through ball in behind          | –                      | The keeper sweeps it outside his area when he gets there first, and you get him for it.                                                                                                           |
| 14  | Computer through on your keeper | Chips him              | No chip: he goes round the keeper or carries the ball across to make him move.                                                                                                                    |
| 15  | Shot types                      | –                      | LT held while charging gives a chip shot; RB gives a curled finesse shot.                                                                                                                         |
| 16  | Aftertouch                      | –                      | The stick just after your shot: sideways curls it, back dips it.                                                                                                                                  |
| 17  | Directed runs                   | –                      | RB plus a right-stick flick sends a team-mate's run that way.                                                                                                                                     |
| 18  | Vibration                       | –                      | Gamepad rumble on kicks, tackles, posts and goals. Settings: "Ohjaimen värinä" / "Controller vibration".                                                                                          |

Notes to give back: what felt better, what felt worse, any situation that keeps going wrong (a short
screen recording helps), and whether items 15–18 should stay.

## 3. Commits (`9a7ea03..experiment/advanced-gameplay`)

| Task                                                                     | Commits                                                                         |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| X1.0 isolation, audit, plan                                              | `a779e18`                                                                       |
| X1.1 solo-run benchmark                                                  | `5ec1118`                                                                       |
| X1.2 independent ball (touch impulses)                                   | `dcc3361` `065dede` `6007300` `34016d3` `dfbf03d` `d77814b` `0dec0b8` `b8c2a85` |
| X1.3 close, normal and sprint modes (sole stop, shield, drag, pull-back) | `3349b89`                                                                       |
| Tuning after playtests                                                   | `c38951f` `e774bee` `770c07f`                                                   |
| X1.4 analog triggers                                                     | `6e81dab`                                                                       |
| Switching and keeper hand-over (early versions)                          | `bb22f22` `31d4e01` `e47c9c0`                                                   |
| X1.5 right stick touches                                                 | `2d1426d`                                                                       |
| Keeper claims a runaway ball; breakaway pace                             | `a9d3b32` `79f30e6`                                                             |
| X1.6 directional first touch                                             | `83da124`                                                                       |
| X1.7 benchmark rerun, poke, jockey                                       | `3a2469b`                                                                       |
| X1.2b fixes and test limits                                              | `e3fde4b` `0e70652` `c540098` `b46ff1d` `96b73f6`                               |
| X1.L keeper and loose-ball switching                                     | `54e4545` `02f2d54` `58bfc7f`                                                   |
| X1.8 vibration, aftertouch, shot types, directed runs                    | `6cdafcc` `1fb00cc` `776a025` `d651d51`                                         |
| X1.C contested loose balls                                               | `95d8fc3`                                                                       |
| X1.9 controls guide and pictures                                         | `37a97c4` `8ce1b92`                                                             |
| X1.G keeper narrows the angle                                            | `ca0bbc0`                                                                       |
| X1.S keeper as sweeper                                                   | `d02544f`                                                                       |
| X1.B passes back to the keeper                                           | `4a053f8` `d1ff946` `fdd57bc` `8e53a4b` `88f3335`                               |
| X1.F 1 v 0 finishing without the chip                                    | `84edd97`                                                                       |

The full list, oldest first:

```powershell
git -C C:\koodaus\futsal-advanced-gameplay log --reverse --oneline 9a7ea03..experiment/advanced-gameplay
```

50 files changed, +4536 / −538 (to `84edd97`).

- **Source:** `MatchSimulation.ts`, `SimulationConfig.ts`, `carrier.ts`, `goalkeeper.ts`, `BasicAI.ts`,
  `PlayerPhysics.ts`, `ShootingPhysics.ts`, `InputManager.ts`, `InputMapping.ts`, `Vibration.ts` (new),
  `Commands.ts`, `MatchState.ts`, `GameSession.ts`, `App.tsx`, `store.ts`, `styles.css`, `en.ts`,
  `fi.ts`.
- **Docs and tools:** `docs/X1-controls.md`, `docs/images/controls-*.svg`, `tools/controls_svg.py`,
  `.claude/launch.json` (the `dev-experiment` entry).
- **Tests:** tests and `PROGRESS.md` / `CHANGELOG.md`.

## 4. Test limits changed on this branch (each with its reason in the test)

All of these were agreed with the user.

| Test                                            | Was                             | Now                                                                   | Why                                                                   |
| ----------------------------------------------- | ------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------- |
| 8 dribbling tests that described the glued ball | glued-ball assertions           | rewritten for touches                                                 | X1.2: the ball model changed                                          |
| Sprint touch distance                           | ≥ 0.8 m                         | ≥ 0.7 m                                                               | Shorter sprint touches (the user)                                     |
| Sprint turn                                     | owned > 85 %                    | §4 rule: rolls on, not lost on the turn, back by the end of most legs | The branch rules                                                      |
| humanPress fouls                                | ≥ 6                             | ≥ 5                                                                   | Independent ball                                                      |
| customRoutines taker                            | –                               | done ≥ played − 4                                                     | Independent ball                                                      |
| Keeper, long shot                               | 0 goals                         | ≤ 1 goal in 20                                                        | Independent ball                                                      |
| Computer's jog touch out                        | –                               | > 2 %                                                                 | Independent ball                                                      |
| Computer's ball behind his run (both AI tests)  | < 12 %                          | < 22 %                                                                | A glued-ball measure; the turn touch applies to both sides (the user) |
| livelyBall, AI jog                              | seed 3                          | mean of seeds 1–4                                                     | Single seed swung 0.9–18 %                                            |
| tacticalLab pivotRotation                       | ≥ 9/10                          | ≥ 6/10                                                                | The computer's touchline handling (see §6)                            |
| recoveryAndShape                                | > 0.55                          | > 0.5                                                                 | Flips between 0.54 and 0.56                                           |
| Keeper loose-ball switching                     | the keeper given on loose balls | never on loose balls                                                  | The user's rule (X1.L)                                                |
| screening: keeper off his line                  | < 3 m                           | < 4.5 m                                                               | X1.G: he comes out further (measured 4.1)                             |
| Close-range powerful shots scored               | ≥ 3                             | ≥ 2                                                                   | X1.G                                                                  |
| Quick-tap low shots scored                      | ≥ 6                             | ≥ 5                                                                   | X1.G                                                                  |
| Lab 2 v 0 goals                                 | ≥ 17                            | ≥ 16                                                                  | X1.G                                                                  |
| finishing: chip over a keeper rushing out       | ≥ 3 chips in 6                  | no chip, ≥ 30 % scored                                                | X1.F, the user's request                                              |
| e2e smoke: pause step                           | one Escape                      | Escape until the pause menu shows                                     | A goal replay ate the first Escape                                    |

## 5. Merge procedure (proposal only; nothing is done without the user's word)

`main` has not moved since the branch was made (`9a7ea03` is still its tip), so a fast-forward is
possible and nothing has to be resolved.

1. Playtest per §2 and decide: everything, nothing, or parts.
2. In `C:\koodaus\futsal-tactics-world`, leave the untracked `docs/prompts/M10a-desktop-edition.md` as
   it is (the merge does not touch it). Check that `git status` shows nothing else.
3. Keep a way back. This makes a branch name only and changes nothing:

   ```powershell
   git branch backup/main-before-x1 main
   ```

4. Everything, with the history kept:

   ```powershell
   git merge --ff-only experiment/advanced-gameplay
   ```

   Or everything as one commit on `main`:

   ```powershell
   git merge --squash experiment/advanced-gameplay
   ```

   followed by a commit.

5. Run the checks in `main` (tsc, vitest, oxlint, e2e) and play one match.
6. Afterwards the worktree can be removed when the user wants. Removing it deletes no commits:

   ```powershell
   git worktree remove C:\koodaus\futsal-advanced-gameplay
   ```

Parts only: the ball model (X1.2–X1.7) is the base the rest stands on. Cherry-picking later commits
alone needs work and retesting. Most likely to stand alone:

- The keeper control rules (X1.L)
- The back-pass handling (X1.B), except the first-touch cushion fix, which concerns the free ball
- X1.G
- X1.F

Each would need its tests checked on `main`.

To undo after a merge, before anything is pushed: `main` can be pointed back at
`backup/main-before-x1`. That is a reset, so it is only done on the user's explicit word.

Merging also adds to `main`:

- The `dev-experiment` entry in `.claude/launch.json`. It can be dropped if not wanted.
- The X1 sections in `PROGRESS.md` and `CHANGELOG.md`.

## 6. Known limits and open points

- **Touchline handling:** the computer handles the rolling ball badly at the touchline. Its carrier
  sometimes dribbles the ball out over the line (the glued ball stopped there). A line guard fixed the
  Lab pivot rotation (10/10) but flipped 2–4 other AI tests at every setting tried. It was not kept,
  and the pivotRotation limit is 6/10 instead.
- **1 v 0 against a keeper already within 3 m:** the computer scores 6/20 with the new finish, against
  16/20 with the chip. Across five set-ups it is 45/100, against 48/100.
- **Keeper:**
  - The player gets the keeper on a pass back only about 0.6 s before it arrives (`KEEPER_HANDOVER`).
    A very hard short pass can arrive before the hand-over. The computer keeper then takes it.
  - The stick held from the pass is ignored until let go or turned 0.8 rad away. A player turning it
    only a little keeps it ignored.
- **Human dribbling:**
  - At a jog the ball drifts up to 0.26 m to the side.
  - A sharp sprint turn loses the ball by design (§4).
- **Shot types and aftertouch:** tuned on unit tests only (chip height, finesse curl, curl and dip
  rates). They need the user's feel.
- **Vibration:** only where the browser supports `vibrationActuator` (Chromium with a standard pad).
- **Flags:** `EXPERIMENT` in `SimulationConfig.ts` switches off vibration, aftertouch, shot types and
  directed runs. The ball model is not flagged; the stable build is the comparison.
- **`package-lock.json`:** out of sync with `package.json` on `main` (from before X1; `npm ci` refuses).
  The worktree was installed with `npm install --no-save`.
- **Test timeout:** `difficulty.test.ts` may time out under the full run's load (see §1).
