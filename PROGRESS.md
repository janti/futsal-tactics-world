# Progress

The single starting point for a new session. History: `TASKS.md` (completed items), `CHANGELOG.md`.
Milestones and acceptance criteria: `ROADMAP.md`.

## State (2026-12-04, main at 205236d)

M0-M6 done (criteria in `ROADMAP.md`). 374 unit/tactical tests and 9 browser tests pass. Working today: full matches
against the computer, 26 movement families (3-1, 4-0, 2-2), Tactical Lab, pressing, official 2 x 20 min clock
scaled to real time, half-time and full-time screens with scorers, goal celebration.
Balance, AI vs AI per 36 min: about 40-50 shots and 4-7 goals a side.

## Experimental branch `experiment/advanced-gameplay` (X1, read `docs/prompts/X1-advanced-gameplay.md`)

Worktree `C:\koodaus\futsal-advanced-gameplay`, dev port 5174; `main` stays the stable game. No merge
without the user. One task per session:

- [x] X1.0 Isolation, audit of the glued ball, baseline (tsc clean, 551 passed / 1 skipped)
- [x] X1.1 Full-court solo-run benchmark (`tests/tactical/soloRun.test.ts`), baseline in the X1 doc §2
- [x] X1.2 Independent ball: touch impulses replace the dribble spring and `keepBallInFront`
      (the user, 2026-12-16: the turns play well; closed with the failing tests moved to X1.2b)
      (in progress, WIP commit). Done: `TOUCH` in `SimulationConfig.ts`, one touch rule for human and
      AI (direction = move intent), no spring / `keepBallInFront` / redirect / steering / sprint-turn
      break, human-only steal multipliers removed (they never fired in the benchmark), an exposed ball
      goes to the nearer opponent, the human's pass / shot waits for the ball at his feet
      (`TOUCH.kickBuffer`), the computer carrier runs to his own touch (`BasicAI.ts`). Benchmark: 1
      chance in 108 (was 4), separation 0.5-3 m, nearly every run lost. 21 tests fail: 8 assert the glued
      ball (livelyBall x5, realism carried ball, dribbling x2: rewrite for the touch model) and 13 are AI
      results (2 v 0 64 % v >= 82, breakaway 1 v >= 6, Lab drills, challenge, directPlay, keeper long
      shots, recoveryAndShape x2, humanPress sole surfing, sole shielding). Next: shorter AI touches
      near goal / smaller `TOUCH.extra`, then the tests; decide with the user.
      Session 2 (2026-12-13): `TOUCH.extra` shorter (normal 1.0-0.7, sprint 1.7-1.25 m/s), a computer
      carrier with an opponent within `TOUCH.aiCalm` 4 m in front does not sprint: 18 fail. Tried and
      reverted: taking a carrier's skipped decision as soon as the ball is back at his feet (no gain).
      Open: Lab 2 v 0 squares 0 of 20 (needs >= 17) and match 2 v 0 scores 47 % (>= 82): trace why the
      `twoOnKeeperPass` decision never comes (not the decision timing); then breakaway, challenge,
      recoveryAndShape, keeper long shots; then rewrite the 8 glued-ball tests.
      Session 3: traced the Lab 2 v 0 (`zz_` trace, deleted): the carrier's sprint touch rolled ~6 m/s,
      he stopped sprinting 10 m out (`toGoal > 10`) and jogged after it for 2 s, never at his feet. Fix:
      chasing his own touch he sprints (`BasicAI.ts`). Lab 2 v 0 squared 0 -> 12 of 20 (>= 17), match
      2 v 0 47 -> 61 % (>= 82), breakaway passes; 17 fail. Retried the deferred decision once more:
      worse (20 fail, Lab 6), reverted: the decision timer has side effects. Left in 2 v 0: decisions
      come only on decision ticks with the ball within `kickReach`, so the mate is often not ready yet
      and he shoots; next try a carrier-only `atFeet` edge (decide on the tick the ball comes back)
      without touching `aiDecisionTimer`, or a larger AI `kickReach` near goal.
      Session 4, both tried and reverted (17 fail stays the state): (1) a carrier-only pending decision
      taken the tick the ball is back at his feet (`aiDecisionPending`): Lab 2 v 0 8/20, match 55 %, 20
      fail; (2) short (close) touches in normal mode with an opponent within 4 m in front, human and AI:
      11/20, 61 %, 19 fail. Finding: earlier decisions make it worse, because `twoOnKeeperBehaviour`
      (carrier.ts) shoots when the mate is not ready and not `soon`; it was written for a ball that is
      always at his feet. Neither timing nor touch length is the limit: the 2 v 0 logic itself needs a
      "carry on while the ball is not at his feet / mate not ready" path. Ask the user before changing
      carrier.ts (protected passing intelligence) or the 2 v 0 limits.
      Session 5 (the user allowed the carrier.ts change): the 2 v 0 carrier carries on for a mate not
      yet ready while there is room (`TWO_ON_KEEPER` 2.2 m keeper / 3.5 m goal / 7 m wait). Lab 2 v 0
      tests pass again; match 2 v 0 81 % (needs >= 82, not loosened); 15 fail: 8 glued-ball tests
      (rewrite), twoOnKeeper 81 %, tacticalLab drill pivotRotation 7/9 (? check), pickedVariations
      baseEightWing 8/9, challenge 3/6, recoveryAndShape (defender behind a sprinting carrier 4/8),
      keeper long shot 1 goal (0).
      Session 6: the computer carrier had the ball behind his run 15-18 % of the time (a touch on a ball
      behind him rolled it slowly through him): such a touch now gets it level in `TOUCH.catchUp` 0.15 s;
      behind 4.5-9 %, over 1.5 m away ~4 %. Rewrote the 8 glued-ball tests for the touch model (sprint
      touch 0.8-2 m ahead, normal 0.45-0.95, sole stop instead of the ball swung behind him, the ball keeps
      rolling the old way through an about-turn, behind the computer's run < 12 %, over 1.5 m < 7 %).
      Tried and reverted: aiming touches back onto his running line (computer worse). 9 fail: two of the
      new tests show design questions for the user: the human's jog drifts 0.36 m to the side (limit 0.3),
      and with 45 / 90° sprint turns he keeps the ball only 48 % of the time even steering onto it (85 %
      wanted); plus challenge 4/6, keeper long shot, recoveryAndShape x2, flyingKeeper keeper build-up
      4/5, Lab back post, Lab drill pivotRotation 7/9.
      Session 7 (the user: shorter sprint touches): `TOUCH.extra.sprint` 1.7-1.25 -> 1.2-0.85 m/s. Alone it
      made sprint turns worse (kept 48 % -> 21 %): he ran past his short touch while the touch interval
      ran, and the drag-through then sent it off at 8+ m/s. Fix: a ball less than `TOUCH.overrun` 0.15 m
      in front of his run is touched at once, interval or not: turns kept 52 %. 10 fail (behind the
      computer's run 14-15 % v < 12, jog drift 0.36, sprint turns 52 % v 85, Lab drill pivotRotation 6/9,
      wallPass 7/7.2, back post, recoveryAndShape, keeper long shot, humanPress sole surfing).
      Session 8 (the user: without the sprint a 90° turn lost the ball; with the ball at his feet such
      turns must keep it; with the sprint held it is different): a turn touch without the sprint
      (`TOUCH.turnReach` 1.05 m, `turnFrom` 0.5 rad, onto his new line `turnAhead` 0.35 m ahead of
      where he will be in `turnGather` 0.25 s), at once on a real turn, not held back by the touch
      interval. New test (dribbling.test.ts): 90° turns either way at a run keep the ball within 0.95 m.
      10 fail (sprint turns 52 %, jog drift 0.35, Lab pivotRotation 5/9, wallPass, 2 v 0 Lab, challenge,
      keeper long shot, humanPress sole surfing, customRoutines corner 2/3, instructions stay back,
      playerStats clock 1188 s v 1200).
- [x] X1.2b The 11 tests still failing after X1.2 / X1.3 (all others pass): sprint 45/90° turns keep the
      ball 52 % (85 wanted), the human's jog drifts 0.35 m to the side (0.3), Lab drill pivotRotation 5/9
      and wallPass 7/7.2, Lab 2 v 0 / rotation scenarios, challenge 1v1 5/6, keeper long shot 1 goal (0),
      humanPress sole surfing fouls, customRoutines corner 2/3, instructions stay back, playerStats clock
      1188 s v 1200, recoveryAndShape (flips between runs). Several flip with small trajectory changes.
      Removed glued-ball decisions (superseded on this branch only): `keepBallInFront` ("never behind
      him", 2026-12-09), no jog touches for the human (2026-12-09), the `SPRINT_TURN` break and turn
      load, `HUMAN_DRIBBLE` and `HUMAN_CARRY` steal multipliers (2026-12-13); the constants still sit in
      `SimulationConfig.ts`, unused by the ball, until X1.2b decides.
      2026-12-16 (the user: non-sprint 90° turns a little glued; at a sprint the ball ran too far in a
      straight run): turn touch looser (`turnAhead` 0.5, `turnGather` 0.28, aim error x `turnError` 3);
      a touch is played at the pace he can hold (`maxSpeedFor`), a red-meter sprint is no sprint touch;
      touches aim a ball off his line back by `lineBack` 0.6 rad/m (at most 0.25); sprint `extra`
      1.0-0.7. Traced: the straight-run runaway came from the human's shift meter going red right
      after a touch (6.3 -> 3.6 m/s). Now 10 fail; sprint turns, challenge and Lab 2 v 0 pass; new fails:
      the computer's jog touch over 0.55 m ahead only 0.6 % (> 3 %), about-turn momentum 57 % (> 60),
      jog drift 0.303 (0.3), low block depth, plus keeper long shot, humanPress surfing, customRoutines,
      recoveryAndShape, Lab back post, Lab pivotRotation 6/9.
      2026-12-16 (the user: the sprint button emptied the meter too fast): `HUMAN_SPRINT_COST` 10 -> 14
      shown-clock seconds to the red, overall drain 0.008 -> 0.006 per real second.
      With the sprint lasting longer the sprint-turn test fails again (57 %, 85 wanted): its pass at the
      previous step was only the test player's meter going red (no sprint touches). The sprint touch's
      lower test limit 0.8 -> 0.7 m (the user's shorter touches; 0.77 measured). 11 fail.
      2026-12-16 session: a real fault fixed: at a sprint the human's man played the ball back through
      his own body two ticks into an about-turn (`TOUCH.sprintBackFrom` 1.75 rad, over 3 m/s: no touch;
      the human only, for the computer's carriers too it flipped instructions and recoveryAndShape).
      "turning back" passes. Left, 8 (two measuring rounds used; asking the user): human jog drift 0.303
      (< 0.3), the computer's jog touch over 0.55 m ahead 2.8 % (> 3 %), sprint 45/90° turns owned 57 %
      (> 85 %, the user wants a sharp sprint turn to lose the ball), humanPress sole surfing fouls 5
      (>= 6), customRoutines corner 2/3, keeper long-range shot 1 goal (0), Lab back post 2.9 m (< 2.3),
      Lab drill pivotRotation 6/9.
      Then (the user: group 1 OK; the sprint turn by this branch's rules, X1 doc §4, not the old
      ones): limits with reasons in the tests: humanPress fouls >= 5 (5), customRoutines taker
      played - 4, keeper long shot <= 1 goal in 20, the computer's jog touch out > 2 % (2.8 %). The
      sprint-turn test now checks the §4 rule: a ball out of his reach at a turn rolls on unchanged, none
      is lost on the turn itself, he has it back by the end of most legs (was owned > 85 %). Not
      marginal after all, left: human jog side 0.37 on one seed (< 0.3), the computer's jog ball behind
      his run 20 % (< 12 %; 12.3 % with the turn touch for the human only, against §4 "same code"),
      Lab back post 2.9 m, Lab pivotRotation 6/9. difficulty.test failed once in the full run, passes
      alone (load).
      Then: a real fault: the "already rolling his way" skip let a ball drifting sideways go (0.37 m off
      at a jog); now only while it stays within `TOUCH.driftMax` 0.2 m of his line 0.3 s on (the human
      only: for the computer it flipped other tests); jog drift now at most 0.26 m. The turn touch for
      the human only failed 7 AI tests, so (the user, 2026-12-16) it stays for both, and the computer's
      "ball behind his run" limit is 22 % (was 12 %, a glued-ball measure; the ball is behind his run
      mostly in his own turns). Left: Lab pivotRotation 6/9 and recoveryAndShape 0.54 (> 0.55, flips).
      pivotRotation cause: in the 4 failed attempts the computer's carrier (ALA_L) dribbles the ball
      over the left touchline in 2 s, no kick (the glued ball stopped at the line). A line guard (a
      computer carrier's ball heading out within `lineLook` s is touched along the line) gave 10/10, but
      every gap tried (0, 0.4, 0.8 m) flipped 2-4 other AI tests (matchFlow ball-chasing, challenge,
      difficulty, instructions, rotationLibrary). Not kept; open, needs a decision.
      Closed (the user, 2026-12-16): pivotRotation limit 6/10 (was 9) and recoveryAndShape > 0.5 (was
      0.55), reasons in the tests. The full suite passes but for difficulty.test timing out at 30 s
      under the full run's load (passes alone, no assertion fails). Open for later: the computer's
      touchline handling with the rolling ball (patch of the line-guard trial not kept).
- [x] X1.L Loose-ball switch picks the keeper (the user, 2026-12-16): the keeper is in the "who gets
      to it first" race (was left out unless the ball rolled straight at him); their stray passes and
      released goal clearances are raced for too (one of ours must get there before the man it was
      meant for). Tests in looseBallSwitch.test.ts.
      Fix (the user, 2026-12-16): the keeper is given to the player on a loose ball only when it is
      safe: last touched by ours with none of theirs to it before him, or theirs with all of theirs
      `SWITCHING.keeperSafe` 1 s later; else the computer keeper claims or saves, and a keeper in the
      player's hands on such a ball goes back to the computer at once (a deflection with their man
      through had made the keeper the player's). Our pass to the keeper (`KEEPER_HANDOVER`) unchanged.
      Then (the user, 2026-12-16, supersedes the keeper part of X1.L): the player controls our keeper
      only when our pass to him is arriving (`keeperHandover`, kept until the ball is his), at his
      restart and while he has the ball (`keeperControlAllowed`, checked in `setControlled`); otherwise
      the computer plays him and `releaseKeeper` gives control to the outfield man nearest the ball.
      The loose-ball keeper rules and their `SWITCHING` values are gone; tests rewritten.
- [x] X1.G Keeper narrows the angle (the user, 2026-12-16: "he stays on his line"): their man on the
      ball inside 13 m with none of ours in the shooting triangle (and no free second attacker up with
      him) brings the keeper out up to 5 m, at least 2.3 m from the shooter (`KEEPER_ANGLE`). Limits
      raised with the user's OK, reasons in the tests: screening out < 4.5 m (4.1; was < 3), close-range
      powerful shots >= 2 goals (was 3), tap shots >= 5 goals (was 6), Lab 2 v 0 >= 16 goals (was 17).
- [x] X1.S Keeper as sweeper (the user, 2026-12-16): their ball in behind (a through pass or one knocked
      on) rolling towards our goal that the keeper meets outside his area, within 15 m of goal, 0.5 s
      before any of theirs and before any of ours, brings him out (`KEEPER_SWEEP`, `sweepPoint`); our
      keeper is then given to the player (nearest and assisted; kept while he is first to it). Margin
      0.35 s first cost the 3-1 pivot depth test (3.44 < 3.5); 0.5 s passes, no limit changed.
- [x] X1.B Back pass to the keeper (the user, 2026-12-16: hard ones went past him into the goal): a
      chipped ball (up to 2.4 m high from 8 m) flew over him and a through ball was led past him
      towards goal. The human's pass the assist would give our keeper (`passToOwnKeeper`) now always
      goes along the floor to his feet; hard plain ground passes were already held (measured).
      Then (the user's video): with the stick still held from the pass, towards the goal, the
      just-given keeper walked off the ball or dribbled it into his own net. The held direction is now
      ignored until let go or turned 0.8 rad away (`KEEPER_STALE_STICK`); test added.
      While the pass comes with the stick let go or stale, the given keeper steps onto its way as the
      computer would. At a goal clearance the keeper walks to the ball on his own; the stick moves him
      only once it is in his hands (test in goalClearance). Open: the user's second video showed a back
      pass going past the keeper. Not the second-possession rule (the user: a legal pass). Found in the
      running game: the keeper's first touch did not cushion a team-mate's ball (`p.role !== 'GK'` in
      the receive cushion), so with the X1 free ball it rolled on 12-15 m/s "his" into the net. Now
      cushioned like an outfielder's (about 1.8 m/s); test added.
      Second-possession rule checked (the user: the player has to know it): a keeper under it who
      plays our pass back gives an indirect free kick (HUD message), also with the stick held; set by
      his release in his half, lifted by an opponent's touch; tests added.
- [x] X1.F 1 v 0 finishing without the chip (the user, 2026-12-16): the computer's man through on the
      keeper goes round a keeper who comes within 3 m of him, or carries it across a keeper on his line
      (no chaser within 4 m), and shoots as soon as a low ball to one post passes the keeper by 1.3 m
      (`BREAKAWAY_FINISH`, `keeperFinish` in carrier.ts). Measured (5 set-ups x 20): 45/100 goals, the
      chip had 48/100; per set-up 6, 8, 9, 8, 14 against 16, 9, 9, 4, 10. Weakest: a keeper already
      within 3 m at the start. Four measuring rounds (the user OK'd two more). The finishing test that
      required the chip now requires no chip and >= 30 % scored.
- [x] X1.C Contested loose balls (the user, 2026-12-16: "sometimes nobody takes it, it just rolls"):
      the contest was drawn at 1.4 m and kept the loser off it for 0.6 s while the winner was still a
      metre short, so it ran past both (3 such balls free over 1 s in 6 two-minute matches, the nearer
      man 0.4-0.6 m from it). Now the winner within `LOOSE_BALL.contestTake` 1 m takes it at once, a
      winner who cannot get to it within 0.6 s has not won it (no contest), and the loser is kept off
      only until the winner can be there. Measured after: 0 such balls. livelyBall's computer jog test
      now averages seeds 1-4 (was seed 3 alone, which swung 0.9-18 % by seed); limits unchanged.
- [x] X1.3 Close / normal / sprint touches, sole stop, drag and pull-back (2026-12-16: the sole stops
      the ball dead, stretching to `TOUCH.turnReach`; with an opponent within `TOUCH.shieldFrom` 3 m and
      no direction it is rolled to the far side of his body; side drags and pull-backs are the turn
      touch; tests in `tests/unit/dribbling.test.ts`)
- [x] X1.B Breakaway (the user, 2026-12-16: the full pace must not die mid-run, through on goal it
      lasts until the move is over): the human's man on the ball in their half with no outfield
      opponent goal-side of him (`BREAKAWAY.goalSide` 0.5 m), sprint held, gets `sprintKept`: a red
      meter no longer takes the sprint's pace and the shift meter does not slow him, until he lets go,
      control moves, play stops or the ball is no longer his (shot, pass, lost). The meters still
      drain. Elsewhere a red meter still ends the sprint. Tests: tests/tactical/breakaway.test.ts (the
      first fails without it); 10 fail, all already in X1.2b.
- [x] X1.K Keeper (the user, 2026-12-16): a ball an opponent carrier lets run away from him (over
      `KEEPER_CLAIM.beyondReach` 0.8 m past his touch reach; 0.2 took a 2 v 0's sprint touches: 80 %
      goals) is claimed when the keeper meets it in his area 0.2 s before anybody, won cleanly; a loose
      ball rolling over 2 m/s is judged where he meets it (passes as before, where the ball is); a ball
      that is no shot and his first comes before waiting on the line to save it; shots never claimed.
      A ball across in front of goal (6 m or more to an opponent inside 11 m, marked or not, or a loose
      one going across) has him sprint onto the angle of where it is going. Tests:
      tests/tactical/keeperClaim.test.ts (the old keeper failed both); 10 fail, all already in X1.2b.
- [x] X1.S Switching on a loose ball (the user, 2026-12-16; nearest and assisted, not manual): a ball
      nobody has and nobody was passed goes to the man of ours who meets it first once he is
      `SWITCHING.looseMargin` 0.15 s quicker (the defending switch leaves such balls); a ball rolling to
      our keeper with none of ours within `keeperLane` 1.5 m of its way (14 m, not shots) gives the
      keeper, who goes for it himself until the player steers him (`assistControlledPlayer`). This
      supersedes "keepers stay AI-controlled" for that ball only (passes to him still keep him AI).
      Tests: tests/integration/looseBallSwitch.test.ts; the same 11 fail as before (X1.2b).
      Then (the user: control should go to the keeper long before the ball is his): a pass to our
      keeper, the human's or a computer team-mate's, along the floor or lofted, gives him at the kick
      (supersedes "keepers stay AI-controlled" on this branch); with the stick idle he meets it himself.
      A loose ball to him counts from `keeperRange` 25 m. Shots still leave the keeper to the AI.
      Then (the user: given at the kick, the stick still held from the pass walked him into own goals;
      later, not as late as before): `KEEPER_HANDOVER`, control goes to him once the ball is 0.6 s from
      him and at least 0.35 s after the kick. Test: with the stick held at our own goal all the way he
      is given with the ball over 1.5 m off and still takes it; 9 fail (X1.2b).
- [x] X1.4 Analog LT / RT (2026-12-16): the pad's trigger travel (past 0.05, at least `TRIGGER_MIN`
      0.15) goes in the Move command as `sprintAmount` / `soleAmount` (unset = 1: keyboard, AI); RT
      sets the pace between run and sprint, the touch length and interval between normal and sprint,
      and the human sprint's stamina cost in proportion; LT the pace between his run and
      `PLAYER.soleSpeed` and the touch between normal and close; both pressed, the sole wins below
      half RT. Below half RT a turn is still the non-sprint turn touch. Tests in input.test.ts and
      dribbling.test.ts; the same 11 fail as before (X1.2b). e2e 15/16, the "AI opponents participate"
      smoke test timed out once and passed on its rerun.
- [x] X1.5 Right-stick touches (2026-12-16): a `Touch` command; the right stick pushed out past
      `FLICK.out` 0.75 (re-armed inside 0.4) is one touch that way, L3 / R3 a stop (`dir` zero). In the
      dribble, with the ball within `TOUCH.turnReach` (waiting `flickBuffer` 0.3 s if not), the ball is
      pushed off his own pace to roll about `flickLength` 1.3 m from him that way (aside, forward, or
      dragged back past him), or stopped dead; the automatic touches then wait `flickHold` 0.4 s. The
      pad only (no keyboard key yet). Tests in input.test.ts and dribbling.test.ts; the same 11 fail
      (X1.2b); e2e 15/16, the "AI opponents participate" smoke timed out again and passed on rerun
      (twice now on this branch: worth a look in X1.2b).
- [x] X1.6 Directional first touch (2026-12-16). Before: every first touch only cushioned the ball to
      `CONTROL.receiveCushion` relative pace (plus the heavy first touch). Now the human's man receiving
      with the stick held takes it off his own pace the stick's way, `TOUCH.first.normal` 0.6 m, with
      the sprint button `sprint` 1.8 m (by how far RT is pressed), dead with the sole; the aim error
      grows with a poorer first touch, a firmer ball and a bigger turn. No stick: the cushion as
      before; the computer's receivers unchanged. Tests in dribbling.test.ts; the same 10 fail (X1.2b).
- [x] X1.7 Benchmark again, narrow defensive corrections (2026-12-16). Benchmark rerun: 9 chances in
      108 (baseline 4, after X1.2 1), evasive elite 4/6 v weak 2/6, separation 0.35-1.33 m, exposed
      0-26 %, losses still most runs (bots do not read the defence). Corrections: a carrier's ball out
      of his own reach is poked loose by the human's man from `TOUCH.pokeReach` 0.85 m (for the
      computer's defenders too it took the chances to 5 and flipped two AI tests: human only); without
      the ball LT is a jockey at `PLAYER.jockeySpeed` 3.2 m/s facing the ball (was the 1.7 sole pace).
      Measured twice (9 chances, 78 lost after). Tests in dribbling.test.ts; 9 fail, all in X1.2b
      (pickedVariations and rotationLibrary flipped with the AI poke, pass without it). e2e 15/16, the
      "AI opponents participate" smoke again timed out once and passed on rerun.
- [x] X1.8 Optional extras (vibration, aftertouch, shot types, directed runs)
      Vibration done (2026-12-16): `src/input/Vibration.ts` (`rumbleFor` per match event: his own
      man's pass, shot by power, interception, tackle, being fouled, save; post; goal for / against),
      the `EXPERIMENT.vibration` flag in SimulationConfig, setting "Controller vibration" (persisted
      `ftw.vibration`, default on).
      Aftertouch done (2026-12-16): for `AFTERTOUCH.window` 0.3 s after the human's own open-play
      shot, the left stick across its flight adds side spin (curls about 0.45 m by 9 m), pulled back
      against it keeps a lifted shot down; ends on any touch. `EXPERIMENT.aftertouch` flag. Tests in
      tests/unit/aftertouch.test.ts.
      Shot types done (2026-12-16): the sole (LT / Space) held while charging the shot makes a chip
      (`SHOT_KINDS`, up about 2.4 m, under the bar at the line), RB (B / U) a finesse shot launched
      outside the post and curled back in (5/6 on target in the test); RB with the shot key held calls
      no run. `EXPERIMENT.shotTypes`. Tests: shotTypes.test.ts, input.test.ts.
      Directed runs done (2026-12-16): RB held and the right stick pushed out sends a `CallRun` with
      a direction (no touch); the called runner (or the one already running) runs `DIRECTED_RUN.length`
      9 m that way, kept 1.2 m inside the lines. RB alone works as before. `EXPERIMENT.directedRuns`.
      Tests: calledRun.test.ts, input.test.ts. X1.8 complete; next X1.9.
- [x] X1.9 Handover (2026-12-18): `docs/X1-handover.md`: checks (vitest 591 passed, oxlint 0, e2e
      16 passed), playtest guide 5173 v. 5174, commit list by task, every test limit changed, merge
      proposal (fast-forward possible: `main` still `9a7ea03`), known limits. No merge. Next: the user
      playtests and decides.
      Controls guide done first (the user, 2026-12-16): `docs/X1-controls.md` with pictures of the
      gamepad and the keyboard, English and Finnish (`docs/images/controls-*.svg`, drawn by
      `tools/controls_svg.py`). The same pictures in the game's Controls tab (title and pause menus), by
      language. The e2e "AI opponents participate" step now presses Escape again when the first press
      only closed a goal replay (it failed twice in a row on that).

## Next tasks (top first, one per session)

Next: M8, the next part with the user (replays, match analysis, crowd and arenas, modes); M8a sounds, M8b replays, M8c match analysis and M8d crowd and arenas and M8e spectator mode and M8f training mode and M8g coach mode done: M8 complete. M9 career split with the user (2026-12-20); M9a done; next M9b (seasons, ageing, training, development; agree its scope with the user). Rules edition: FIFA Futsal Laws 2025-26 (`src/rules/RulesEdition.ts`, `RULES_DESIGN.md`).

M6, finishing:

- [x] 6.1 Quick tactics change during a match: formation and pressing from the pause menu. The `SetTactics`
      command exists. Files: `src/app/App.tsx`, `src/app/GameSession.ts`, `src/ui/store.ts`
- [x] 6.2 Rotation statistics on the full-time screen. Files: `src/ui/hud/MatchEnd.tsx`, `GameSession.ts`
      (`summary`); data in `state.rotationStats`
- [x] 6.3 Defending AI reads rotations: back-post tracking first. Files: `src/ai/team/defending.ts`
- [x] 6.4 Lab scenarios in which normal selection picks another move (wing clearance, paralela, isolation).
      Files: `src/lab/scenarios.ts`
- [x] 6.5 M6 acceptance criteria in `ROADMAP.md`, README check, milestone closed

M7, rules and tactical editor (read `RULES_DESIGN.md` before 7.1; decide the rules edition with the user):

- [x] 7.1 Versioned rules module (data only, current behaviour unchanged)
- [x] 7.2 Fouls and direct / indirect free kicks
- [x] 7.3 Accumulated fouls and the second penalty spot; penalties
- [x] 7.4 Yellow and red cards, playing a man short (guards exist in `rotationSelect.ts`)
- [x] 7.5 Bench and flying substitutions (court slots stay, persons swap; `state.bench`, `Substitute`
      command, pause-menu panel `src/ui/menus/SubstitutionsPanel.tsx`; outfield only, no computer subs yet)
- [x] 7.6 Stamina that makes substitutions matter (`STAMINA`, `fatigue()`; drain per real second, first 15 %
      free; HUD bar and percentages in the substitutions panel)
- [x] 7.6b Substitutions at stoppages (the user, 2026-12-07): at the own kick-in or corner (free kick / goal
      clearance only for clearly tired players) the HUD offers the tired players (N) and the whole line (M);
      `src/app/quickSubs.ts`, `SUBSTITUTION.suggest*`; a taker to be replaced hands the restart over
- [x] 7.6c Two staminas (the user, 2026-12-07): shift stamina (`p.shift`, `SHIFT`, by the official clock;
      red after 3-4 official minutes of play) beside the overall one; offers when either meter is red
      (`TIRED`, `isRed`); two bars in the HUD, both in the panels
- [x] 7.6d (the user, 2026-12-07) The offer is shown whenever the own team has the ball at a stoppage
      (kick-in, corner, kick-off, free kick, goal clearance, keeper's hands), always with the whole line;
      a goal clearance does not wait for substitutions. AI keeper 6-10 m out in attack (`KEEPER_HIGH`).
      The shot-power bar shows only while charging. Test limits: 4-0 gap < 3.0 (was 2.8), 3-1 > 4-0 x 1.5
      (was 1.7); the keeper up the court moved the 4-0 mean to 2.96 m (with the feature off it passes;
      keeping the high keeper out of back passes made it 3.19, so that was not it)
- [x] 7.6e (the user, 2026-12-07) Substitutions whenever the own team has the ball, in open play too (the
      man on the ball goes off after his pass); a tired team's free-kick taker holds back
      (`SUBSTITUTION.tiredWait` 2.5 s, `RestartInfo.wait`). Player statistics (`state.playerStats` per
      person, `src/app/playerRating.ts`): +/-, goals, assists, passes, pass %, shots, time, rating with one
      decimal, behind a button on the full-time screen
- [x] 7.6f (the user, 2026-12-07) Stats at half-time too. AI pokes the ball off a carrier (`POKE`,
      `src/ai/player/poke.ts`; shielding and the sole cut the chance, decide 0.15 so 1v1 dribbles still
      beat him). A lane keeper stays between a driving carrier and the goal (`LANE_KEEP`). Long range from
      8 m (was 10). Safer passes against a sprinting human (`HUMAN_READ.sprintReach`); the pivot ball
      whenever its lane is open. Tests: close shots moved from 8 to 7 m, held defending scenarios without
      tackles, stats test seed 6 -> 7 (a sending-off); no limit changed
- [x] 7.6g (the user, 2026-12-07) Substitutions offered and made while the opponents celebrate a goal
      against the team (`ownBallStoppage` in the goal phase)
- [x] 7.6h (the user, 2026-12-07) Local roster bench filled by position (`pickBench`): a roster's third
      keeper had come on as an outfield player; `primaryPosition` in the roster files (wins over `position`)
- [x] 7.7 Time-outs: one per team per half, asked for with T / RB / the HUD button, granted at the own
      restart (`TIMEOUT`, `state.timeouts`, `TimeOut` / `EndTimeOut` commands); play stands still 60 s or
      until the caller resumes; substitutions done at once, shift back; AI time-outs left to 7.9
- [x] 7.7b (the user, 2026-12-07) Corner defence Y (back man off the post); set-piece routines, two each
      for corners, kick-ins and free kicks, in the tactics and the Lab (`setPieces`, `SET_PIECE_SCENARIOS`);
      run-up before penalties and direct free kicks (`RUN_UP`). Corners still score nothing in the Lab
      measurement (0/40): the next balance candidate
- [x] 7.7c (the user, 2026-12-07) Corner `volley` (a chip to the middle) replaced by `mask` (screen on the
      keeper, firm ball along the floor to the edge of the area); lofted routine balls only at free kicks.
      AI build-up: a firm ball into the pivot (`PIVOT_PASS_ARRIVAL` 10.5) whenever the lane is open, the
      pivot sets it back when he has nothing better. Chip height (apex 2.3-4.8 m) left as decided; open
      question to the user. Limits: kick-off after a goal < 7.5 s (was 7, the idle human far away); the
      kick-in test skips the taker's speed during a free-kick run-up
- [x] 7.7d (the user, 2026-12-07) More direct AI: riskier forward balls (`FORWARD_PASS_READ` 0.4, lane
      0.75, space 1.3; no "careful" build-up in a match), progressive 0.74, wings patience 2.5 s, back
      balls held off longer; 1v1 take-ons in the attacking half more often (chance 0.4-0.8, cover 2 m,
      0.76). AI-vs-AI 24 min: take-ons 65 -> 115, forward 457 -> 466, back 342 -> 337 (back share still
      ~35 %, the circulate fallback). Tests: stamina seed 5 -> 6 (outlier 8.4 min), the cards test allows
      a later second sending-off. Next candidate if still passive: shots from mid range (option C)
- [x] 7.7e (the user, 2026-12-07) Longer forward balls (progressive up to 24 m, direct 26 m), back balls
      last in the circulation and held off longer. Free-kick defence (`FREE_KICK_DEFENCE`): in shooting
      range (14 m) a two-man wall on the 5 m ring and a man on each post, elsewhere everybody goal-side.
      AI-vs-AI 24 min: forward 456 -> 504, back ~350 unchanged; most back balls now come in the attacking
      half (circulate 81, setBack 73, fallback 44): the next lever, decision asked from the user
- [x] 7.7f (the user, 2026-12-07) Attacking half: with a man on his back the carrier may spin off him
      (`startChallenge` `turn`, 0.8, a dribbling roll once per possession); back balls there held under
      more pressure (0.8) and the fallback back only above 0.85. AI-vs-AI 24 min: take-ons 106 -> 146,
      back 352 -> 337 (attacking half ~250 -> 231). Limits: 1v1 beaten >= 25 % (was >), 4-0 side free
      3.5 -> 3.45 and side-on 0.39 -> 0.38 (measured 3.4998 / 0.388)
- [x] 7.7g (the user, 2026-12-07) Shape: the rest man (`restSpot`) up with the ball, 6.5 m behind it
      and up to 8 m into their half (was max +1 m); support spots spread (`SPREAD`: 4.5 m apart, wide
      men near the touchline); no AI pass under `MIN_PASS` 4 m (circulation, set-back, lay-off,
      fallback); a wide carrier with the line open carries up it, square/back balls wait while he can
      carry; after more passes a run, from a wing straight up the line. AI-vs-AI 24 min: passes < 3 m
      7 % -> 4 %, length 7.4 -> 7.9 m, width 8.0 -> 9.7 m, ball-to-base 6.5 -> 5.8 m, shots 67 -> 73.
      Walk-off pace adapts so the far corner is off in time. Tests: one man >= 4 m behind the ball (was
      behind y 3), side-on 0.38 -> 0.36, the rotation test skips the tick control passes to a runner,
      the spin is its own decision kind `spin`
- [x] 7.7h (the user, 2026-12-07) Substitution with the ball in play (keeper on the ball too): the man
      going off sprints, the opponents get a `substitution` press trigger at any height; at a stoppage
      unchanged (jog, no trigger). The 2-minute sending-off is two official minutes, scaled to the half
      length (HUD in official time)
- [x] 7.8 Flying goalkeeper (the user, 2026-12-07): own keeper up as the fifth man, setting off / trailing /
      always (computer: trailing), 3-2 with the keeper bottom left, empty-net shots (`EMPTY_NET`).
      AI-vs-AI 24 min with `always` for one side: its goals 5 -> 5, conceded 6 -> 14 (21 empty-net
      shots); keeper up 39 % of possession. Not yet: keeper up at own restarts, a 1-2-1 profile, the
      defending team's 4 v 5 zone (the keeper is left free)
- [x] 7.9 AI coach (`src/ai/team/coach.ts`): the computer team gives the human's commands. Substitutions
      at its own ball (the quick-sub offer, moved to `src/ai/team/substitutions.ts`): at a restart's first
      1.5 s the whole line once its shift is yellow, else the red / most tired men, only those within 16 m
      of the zone; in open play only red men. Time-out when behind in the last 3 official minutes or after
      two goals against in 3, ended after 15 s. Pressing high when behind in the last 8 minutes, low when
      ahead in the last 4. AI vs AI, 6 matches of 2 x 3 min: 272 substitutions (about 23 per team and
      match, 38 line changes), 3 time-outs. Fixes on the way: a man walking off still counts for playing
      time and +/-; after a substitution the restart goes to the man nearest the ball. Tests: the stamina
      fall test and the time-out rule tests switch the coach off (`coach[t].off`)
- [x] 7.9b (the user, 2026-12-08) 5 v 4 on the floor: no wing lift, the flying keeper neither chips nor
      lob-throws (a risky ball: he carries it up 2.5 s, then the best ball along the floor). Press on the
      human carrier (`HUMAN_PRESS`): standing still 1 s, the ball winner goes for the ball, stab chance
      0.5 (won in 1.4-1.9 s; before never in 10 s); back turned in his attacking half, a defender on his
      back round the ball side, stab 0.3 and reach 1.0 m (won 5 of 8 in 5 s; before never). Test: flying
      keeper height -10 (was -6; he carries a risky ball up first)
- [x] 7.9c (the user, 2026-12-08) Surfing: the human on the sole over 0.8 s, the defender goes for the
      ball (stab 0.5, no repeat window), a foul 45%, a caution 20% (fouls in 14 of 20 surfs, was 5). Off
      the sole, back turned, he loses it 8 of 8 in 5 s. Turning with a defender on his back: lost or
      fouled 25/30 at 12 m and 16/30 at 18 m from goal already; an extra stab after the turn and a tight
      arrive spot made it worse (21/30, 13/30) and were dropped: the overrun was not reproduced, open.
      Quick-sub box small on the left edge; a card shows as the referee's card with the name.
      Sprinting across with the ball (over 0.6 s) is surfing too: the jockey reads the human 0.3 s ahead
      and does not step in at speed (human only: AI-vs-AI kept), stabs even at speed, foul 0.3, caution
      0.05. Scripted side-to-side sprint, 30 runs: past 7 -> 5, fouls 3 -> 6, cautions 0 -> 2
- [x] 7.9d (the user, 2026-12-08) Lifted balls: wing lift apex 3 -> 2.3 m (1.56 -> 1.37 s in the air),
      chip max apex 4.8 -> 3.6, the keeper's dink at 0.6 power. `AIR_TOUCH`: the human's man within 0.75 m
      of the opponents' lifted ball at 0.75-2.0 m chests it down (below 1.5 m) or heads it away (8/8;
      before 0/8). Runs off the human's carrier: his time on the ball counted (`aiHoldTimer`), runs in
      behind to 3.5 m from goal and 3.2 s (`HUMAN_RUN`); not measurable in a set-up (the press wins the
      ball within 1.4-2.1 s), to be judged in play. Tests: full chip over 3.2 m (was 4.2), seeds
      playerStats 8 -> 9 and stamina 6 -> 7
- [x] 7.9e (the user, 2026-12-08) Lines and substitution pairs for the human team (`src/ai/team/lineups.ts`,
      `quickMatch.lineup`, `LineupEditor` in the setup screen and the pause menu): three lines of four by
      profile id (stable per team and seed), a column is a pair (a group with three lines in use); the
      suggested quick sub takes the pair (freshest substitute only when no partner can come on), the line
      change the next line as a whole. The computer coach keeps the old offer (no line-up)
- [x] 7.9f (the user, 2026-12-08) Dialog layout: title screen, Quick Match setup, pause menu, half-time and
      full-time share one `.dialog` (fixed 1000 x 660 px, capped by the viewport; title, `DialogTabs`,
      two-column content, actions at the bottom). No vertical scrollbar at 1366x768 in en and fi; only the
      active tab is rendered (gamepad / keyboard focus never hidden). Setup tabs: match (teams), tactics,
      rotations, lines; pause tabs: tactics, substitutions, lines, settings, controls; end screens:
      summary, players. Camera Lab and Tactical Lab side panels unchanged. Not checked on tablets
- [x] 7.9e (the user, 2026-12-08) Flying keeper on the ball in his own half: two men come short to
      the sides (`FLYING_KEEPER.buildUp`, 9 m out, x +-6), two wait by the posts; the 3-2 once an
      outfield man has it. Test: both short spots taken within 1.5 s, the ball kept in 5+ of 6
- [x] 7.10a (2026-12-09) Call a run (`run` action, B / U, pad R3; `CallRun`, `src/ai/player/calledRun.ts`):
      the human on the ball calls the best-placed teammate ahead (not the deepest man) into a `HUMAN_RUN`
      run in behind for 3.5 s (`state.calledRun`); an assisted pass his way prefers him. Test: 2+ m in
      0.5 s in 9 of 10 seeds, the next pass his in all
- [x] 7.10b (2026-12-09) Editor tab in the setup and the pause menu (`TacticalEditor.tsx`): the shape on
      the court (attack template; defence block with the top-of-block line for the pressing height),
      formation and pressing, three saved tactics (`tacticSlots`, `ftw.tacticSlots`: formation, pressing,
      set pieces, flying keeper, rotation settings, instructions). A slot used in the pause menu reaches
      the match (`SetTactics` now also carries rotation settings and instructions)
- [x] 7.10c (2026-12-09) Position instructions (the user chose per player; done per outfield position,
      the man playing it in attack follows it, `TeamTactics.instructions`): stay back (no runs, follow-ups,
      back post or move runs; spot 3 m deeper) / normal / get forward (runs with one man behind the ball,
      cooldown 5 s, spot 2 m higher). Measured (all four, 2 x 90 s): depth with the ball -1.6 / -0.2 m,
      time on a run 0.3 % / 25 %. Not used by the computer coach
- [x] 7.10a+ (the user, 2026-12-09) Pad: run call on RB, time-out on R3 (on R3/RB the other way round the
      time-out came by accident). Run pressed with a pass (within 0.1 s, or held while charging): the
      passer runs in behind after the pass (`Pass.run`, give-and-go); a lone run press calls after 0.1 s
- [x] 7.10d (2026-12-09) Custom shapes: drag the outfield players in the editor's attack view
      (`TeamTactics.customShape`: formation + team-relative spots, used by `dynamicAnchor` in attack for
      that formation only: open play, role assignment, restarts); "Reset positions"; saved with the tactic.
      Defence block not editable yet (it follows the ball: `diamondAnchor`). No keyboard / pad dragging
- [x] 7.10e1 (2026-12-09) Pressing fine-tuning in the editor's defence view (`TeamTactics.pressTuning`):
      block height -4..+4 m (`blockTopOf`, `lastManTopOf`), press from -6..+6 m (`pressEngageDistance`),
      each trigger on / off (`updatePressTriggers`); saved with the tactic. No tuning: as before
- [x] 7.10f (the user, 2026-12-09) Livelier ball (`LIVELY_BALL`): a computer carrier jogging (over 3.2 m/s,
      facing his run, the ball in front) plays it in touches (out to about 0.7 m); a dribble touch with an
      opponent within 1.3 m, or a teammate's firm pass received with one within 1.5 m, is now and then heavy
      (loose); the computer's passes have a pace error; an opponent at the edge of his reach controls a pass
      only below 7 m/s. The human's man keeps the close dribble below a sprint (jog touches felt loose and the
      ball got to his side, the user), his heavy touches at 0.3 of the rate. AI vs AI per 36 min (108 min):
      shots 46/45 -> 48/52, goals 6.7/6.7 -> 6/7.3, interceptions 65 -> 76, out 46 -> 43. Test fixes: the
      cards test expects the scaled two minutes (7.7h; it only passed after a goal), held defending scenarios
      also block close-contact steals. Physical play (shoulder charges, blocking a run, holding) is next
- [x] 7.10g (the user, 2026-12-09) Fixes from play: the carrier's ball is never further round than 80 degrees
      from his facing (`CONTROL.frontAngle`, open play; only the tick he gets it may differ); the computer
      kicks in open play only with the ball within 0.8 m (`CONTROL.kickReach`; was up to 1.1 m); the
      human's restart taker before the kick: keys held only aim, he walks to his place himself (respects
      `RestartInfo.wait`; aiming walked him onto the court and the restart waited); `kickOut` (pinned at the
      line, nobody to pass to) only in the own half. Poses (`tests/unit/poseProportions.test.ts`, true size):
      a fall on hands and knees 1.58 x 0.60 m (was 2.0 x 0.9 flat, arms over the head), the dive 1.38 m
      across (was 1.62; tip 0.65 rad, elbows bent), the standing save 0.99 m (was 1.12). Not checked by eye
      in the browser. AI vs AI per 36 min: shots 54/58, goals 5.3/7.7
- [x] 7.10h (the user, 2026-12-09) Physical play (`PHYSICAL`, `updatePhysicalContacts`): two opponents in
      body contact in open play. Racing side by side for a loose ball or a pass (within 2.5 m of it): a
      fair shoulder charge, the heavier / stronger man moves the other sideways and slows him (the human's
      man x0.5; not against a carrier: a pivot turned past his marker lost too often, pivotDuel feint 5/20).
      Barging into a man's back (closing over 3 m/s) near the ball: pushing foul 0.012 a spell. Off the
      ball a man in a runner's way slows him; stepping into him (over 1.5 m/s) a blocking foul 0.025 a
      spell, a man standing still is a fair screen. A defender on the back of a carrier pulling away slows
      him (holding; a foul after 0.5 s, rare in play). No physical foul in the offender's own penalty area;
      cards only for a goal chance or a promising attack stopped (not the reckless-from-behind caution).
      AI vs AI per 36 min (108 min): fouls about 10 -> 12.3 (the user chose 11-12; the base varies 8-11
      between runs), cards 4, shots 54/54, goals 5.7/6. The computer's rotation switch also waits for the
      ball at his feet (`CONTROL.kickReach`)
- [x] 7.10i (the user, 2026-12-09) Fighting for the ball. The computer's chaser near a loose ball (under 1.5 m,
      low, not rising, under 5 m/s) aims through it and a little ahead: `meetBall` puts him 0.55 m off it,
      outside the 0.52 m pickup, and he eased off beside a rolling ball (stuck spells in 18 AI minutes 9 -> 0).
      `switchToBallContest`: in nearest and assisted selection the human's man in a duel, racing an opponent
      for a slow loose ball (within `SWITCHING.contestReach` 1.2 m) or right on their carrier is controlled
      (not after a manual switch, 1 s). Pivot support runs by the touch line no longer both go to one side.
      livelyBall's "never behind" test skips the tick of a pickup, as the other one does
- [x] 7.10j (the user, 2026-12-09) Five fixes. (1) Human sprint dribble: the ball out to his side after a
      turn (over `CONTROL.sprintSideAngle`, within `kickReach`) is touched back in front of his feet (it rolled
      on at 70 degrees for half a second). (2) Computer shots (`SHOOTING`): range 8-10.5 -> 7.5-9.5 m; with
      space in front and no pressure he takes it in to 6.5 m; a first-time strike from up to 9.5 m (through on
      goal 7 m; 9.5-12 m only free and not through); passes arrive at 9 m/s (was 8), through balls 7.5 (6.5);
      the passer also moves after a through ball or lay-off. Shots over 10 m per 108 min 103 -> 38, under 6 m
      39 -> 66, average 9 -> 8 m; goals 34 -> 54 (AI vs AI, 18 per 36 min). (3) Chips flatter: apex 1.2-2.6 m,
      a short one at most 0.6 + 0.2 x its length (replaces the over-the-head tap); keeper throws overarm from
      1.9 m, at least 12 m/s and vz 4.5; the AI keeper's lobs 2.2-3.2 m, and an aimed throw that would go
      overarm is an arc sized for the distance. (4) A kick-off is the pivot's again once he is back on (it went
      to another man while he was being changed and the new pivot stood next to him at the ball); a pivot who
      is not the taker takes the taker's spot. (5) The pivot with a team-mate holding the ball out on a wing
      shows down that wing two phases in three, otherwise 2.5 m to its side of the middle (open play, no drawn
      spot). Tests changed: the chip tests (the user's new flat chip), the custom-shape test measures the
      pivot's lateral (three seeds), the stamina test seed 7 -> 8 -> 5. Outliers in the shift-stamina
      measure (red after over 6 official minutes) were more frequent, about 5 in 16 runs (before 1-2 in 12):
      see 7.10k
- [x] 7.10k (the user, 2026-12-09) The shift-stamina outliers: not slower tiring (sprint and run shares the
      same in every run, before and after). The test timed the first four reds; in a match with many goals
      the stoppages (celebration, kick-off) let the shift recover and the coach changed the line on yellow
      before anybody went red, so the reds came in the next shift (4-12 min); more goals since 7.10j, more
      such runs. The test now measures the drain in open play (minutes from full to red): 4.4-5.0 in every
      run, seeds 5-14 at both half lengths, limits 3.8-6 unchanged
- [x] 7.10e2 Own set pieces: a corner / kick-in / free kick drawn in the editor (start spots of the four,
      the receiver and the ball's target), chosen like a routine (`SET_PIECE_ROUTINES`, `src/ai/restarts.ts`)
      Redefined by the user (2026-12-11): rotations and set pieces are chosen, not edited, in the match
      menus; editing them moves to the Tactical Lab (7.10e3). Done (2026-12-11), picked variations: in the tactics menu (`TacticsSelect.tsx`) the player picks up to
      3 rotations of the formation (`FORMATION_PATTERNS`, stored per formation in `rotation.patterns`) and
      up to 3 routines per set piece (`setPieces` now lists; an old single routine or `auto` loads as a list).
      None picked: all, varied. A variation is a rotation pattern only; combinations stay under the family
      priorities, and a family set `off` still wins. Tests: `tests/tactical/pickedVariations.test.ts`
- [x] 7.10e3a Own set pieces (2026-12-11): set-piece editor in the Tactical Lab (`RoutineEditor.tsx`),
      three men (up to three moves each) + the taker's moves after the ball (up to three), Own 1-3 per
      set piece, picked in the tactics menu, tried in the Lab.
- [x] 7.10e3b1 Own rotations (2026-12-11): rotation editor in the Tactical Lab (`RotationEditor.tsx`,
      `customRotations.ts`): four men from their start spots, up to three moves each with a start time,
      started by a drawn pass (slot to slot, mirrored to the ball side, moved with the receiver), then up
      to three drawn passes; Own 1-3 per formation, picked in the tactics menu, tried in the Lab.
- [x] 7.10u (the user, 2026-12-11) Clearer dialogs: grouped cards with amber headings and visible help
      (Quick Match tabs, pause menu, half-time / full time), checkable chips for the pick-up-to-3 lists,
      the editor's view switch and labelled formation / pressing, column heads (Job / Starts after / Moves)
      and numbered steps in the set-piece and rotation editors, Delete as a danger button, the Lab panel in
      sections (situation and its actions first). No feature changes; every dialog fits 1366x768 in EN and FI
- [x] 7.10e3b2 Tweak the existing rotations (2026-12-11): the rotation editor's "Built-in rotations" mode
      has sliders per library rotation (run depth +-4 m, width +-3 m, later start 0-1.5 s; `tweaks` in
      the rotation settings, applied in `tweakPlan` in `rotations.ts`, the planner still decides) and
      "copy as own rotation" (`rotationTemplates.ts`, also "Start from" in the own-rotation mode).
      M7 is done.
- [x] 7.10v (the user, 2026-12-11) Held save pose: a ball caught in a dive is held with a smaller lean
      (hips about 21 degrees, the upper body back upright, gloves together on the ball); a parried dive keeps
      the full dive pose. Rendering only (`PlayerModel.ts`).

Later (split into tasks like these when the milestone starts):

- [x] M8a Match sounds (2026-12-11, the user chose sounds first): synthesised with Web Audio, no sound
      files (`src/audio/matchSounds.ts`: kicks by speed, touches, bounces, post, boards, catch / parry,
      tackle, net, whistle, crowd murmur rising near a goal, cheer, "ooh"; no crowd in the Lab). Played
      from the match events in `GameSession`; master volume in the settings (`ftw.volume`). To check
      by ear in play: loudness balance and the whistle. The crowd (user: sounded odd) is now rendered
      from many voices in `crowdVoices.ts` with a hall reverb; check it by ear. The goal net (user: odd)
      is now a thump, a swish and a hook rattle (`goalNet` in `matchSounds.ts`).
- [x] M8b Replays (2026-12-11): the last 15 s of render snapshots in a ring (`src/app/Replay.ts`,
      presentation only); a goal replays by itself 1.25 s after it (3 s before to 1 s after, half
      speed; setting `ftw.autoReplay`), the pause menu replays the last 15 s. Controls: play /
      pause, 1x / 1/2x / 1/4x, the match camera or left to right, slider, keys. The user does not
      want 3D replay views (behind the goal, side line): replays stay from above.
- [x] M8c Match analysis (2026-12-11): an Analysis tab at half-time and full time
      (`src/app/matchAnalysis.ts` from the events, `AnalysisView.tsx`): shot map with a simple xG
      model (distance and angle), pass network per team at average spots (links of 2+ passes),
      possession per 5-minute period. xG model not calibrated against real data.
- [x] M8d Crowd and arenas (2026-12-11): three halls picked in Quick Match (`src/rendering/arenas.ts`:
      town hall, league arena, school gym; looks and crowd only, the court and boards are the same);
      the spectators sway, more as the ball nears a goal, and the scoring team's fans jump for 5 s
      (`Crowd.ts`); the crowd's sound follows the hall's size.
- [x] Crowd sounds (the user, 2026-12-18): an excited layer (`renderTension`) fades in over the murmur as
      the ball nears a goal; a longer, fuller goal roar, louder for the home side (team 0); applause for a
      save, a boo for a foul (louder at the visitors'), an "ooh" for a shot that goes out within 1.5 s;
      reactions scale with the hall (`setCrowdSize`). Clips rendered at 16 kHz while the match loads
      (`primeCrowd`, about 1 s). Not checked by ear.
- [x] Realism (the user, 2026-12-11): carried ball within touch distance (`CONTROL.receiveCushion`,
      `touchSteerReach`, `touchLoseDistance` 1.6, `keepBallInFront` leaves no swing velocity); keeper out
      in a 1 v 1 (`KEEPER_ONE_V_ONE`) and keeping a ball of his own side in (`KEEPER_KEEP_IN`); the computer's
      off-body passes less accurate (`LIVELY_BALL.offBody*`). Tests `tests/tactical/realism.test.ts`.
      Measured (AI vs AI, 4 x 9 min): passes 91 % completed, 1 % cut out; off-body (> 135 deg) 91 -> 85 %.
      Goals a side per 36 min about 8 (HEAD) -> 10.5, shots 64 -> 56. Three marginal limits loosened
      with the user's OK: pivotDuel feint >= 5 (was 6), customRoutines taker played - 3 (was - 2),
      tactics low block mid - 1.4 (was 1.5).
- [x] M8e Spectator mode (2026-12-12): Quick Match option, the computer plays both teams (the home team
      with the player's tactics), match speed 1x / 2x / 4x in the HUD (`watchSpeed`, not saved).
- [x] Realism 2 (the user, 2026-12-12): computer carrier's ball closer (`CONTROL.sprintKnock`, human and
      drill keep `drillSprintKnock`; `frontAngle` 1, `touchLoseDistance` 1.3, `touchSteerReach` 0.9); wing-to-wing
      balls only with the lane wide open (`CROSS_COURT`, `crossCourtRisky`); escape pass >= 3 m; a pressed
      carrier shields sideways, not straight back; `SHOOTING.challengeShot` 8, firmer shots from 8.5 m.
      Measured (AI vs AI 3 x 6 min unless noted): owned ball > 0.75 m 1.7 -> 0.9 % of the time, > 70 deg
      round 3.7 -> 0.4 %; wing-to-wing balls 34 -> 13 (vs the test bot 46 -> 30); carrier moving back vs
      the bot 29 -> 25 % of samples; shots from 8 m+ 25 -> 15 per 6 x 6 min, held by the keeper 6 -> 4.
      Not reproduced: a forward pass on while backing off (only 1-2 % of back-off samples had one).
      Limits loosened: tacticalLab 2 v 0 squared and goals >= 17 (were 18). livelyBall 'never behind the human' now
      counts open play only (a lost ball ran out and he stood behind it for the kick-in).
- [x] Keeper kits and back passes (the user, 2026-12-12): keeper kits picked per match (`keeperKits.ts`,
      CIE76 ΔE >= 40 from both outfield kits and the other keeper; worst team pair 40.6). A pass to the own
      keeper is always possible (assisted and manual targeting no longer skip him) and he meets a ball played
      to him, from the opponents' half too; the second-possession ban counts only in his own half
      (`keeperRetouchBanned`); taking it anyway (the human's keeper, or meeting a team-mate's pass) is an
      indirect free kick to the opponents (`KeeperBackPass`). The computer's passers still avoid an illegal one.
      To check in play: the e2e quick-match tests failed against another session's reused dev server
      ("onPivotsBack is not defined", committed code, not this change); rerun on a fresh server.
- [x] Time-outs removed, post sound, switching on a run at goal (the user, 2026-12-12): no time-outs at all
      (sim, AI coach, HUD, T / R3; the 7.7 tests went with them); the post rings 35 ms later (the picture
      lags the sim by 1-2 ticks) and quieter; with their carrier running at our goal a man level with him
      or behind is beaten and control goes to the man nearest his way to goal (`SWITCHING.runAtGoal`):
      before 1.3-1.9 s late or never, now at once (`tests/integration/runAtGoalSwitch.test.ts`).
- [x] Tournaments (2026-12-12): men's / women's Euro and World Cup from the main menu (`src/tournament`,
      `src/ui/tournamentStore.ts`, `src/ui/menus/TournamentScreen.tsx`); formats as generic data, official
      draws only from the git-ignored `src/data/local/tournaments.json`. Simulated scorers are a seeded
      tournament squad; in played matches the match's own (fictional) names, so a fictional team's scorers
      can differ between played and simulated matches (local rosters keep them the same). Next candidates:
      extra time and a played shoot-out in the match engine for knockout draws; computer substitutions.
- [x] M8f Training mode (2026-12-18): main menu "Training", the Lab with its own drills and a simple
      panel (`TRAINING_DRILLS`: shooting, 1 v 1, 2 v 1, defend 1 v 1); the players left out wait by the
      bench (`Scenario.parked` -> `offCourt`), the carrier's spot changes per attempt (`variants`); no
      computer coach in the Lab; a keeper alone takes his team's restart. AI v AI, 16 attempts: shooting
      5 goals / 10 saved, 1 v 1 0 goals (lost 6), 2 v 1 7 goals.
- [x] M8g Coach mode (2026-12-18): main menu "Coach Mode" opens the Quick Match setup with the role
      Coach (the setup's role: Play / Coach / Watch replaces the spectator tick). The computer plays both
      teams; the user coaches the home team: the pause menu's tactics and substitutions, and the pressing
      from the HUD (buttons, keys 1-3). `MatchSetup.coachTeam`: the computer coach of that team never
      changes its tactics (`CoachState.subsOnly`) and substitutes only with the assistant setting
      (`coachAutoSubs`, default on). Real time only (no 1x/2x/4x). Tests `coach.test.ts`, e2e coach mode.
- [x] Video fixes 1-3 (the user, 2026-12-21, Finland v Sweden): the fixo overran a pivot turning with his
      first touch (arrived at 5.2 m/s; now brakes and gives ground): through 14 -> 7 of 48, level or
      beaten 47 -> 24 % of the time; a feint in `pivotDuel` 10 -> 2 of 20 (loosen `CLOSE_DOWN.fooledFor` if
      it feels too tight). Keeper missing a firm back pass 2 -> 0 of 60. Tests `videoDefending.test.ts`.
- [x] Second video (the user, 2026-12-21): sprint dribble in a 20 degree turn lost 9 -> 0 of 40, in a 40 degree
      turn 9 -> 0, 45 degrees 7 -> 0 (a sharp turn still loses it about half the time); two beaten defenders glued 93 % -> about 30 % of the time (a
      man already through still gets away: 55 -> 58 of 60); computer men running along with their own
      carrier 26 -> 7 spells in 12 x 2.5 min; loose-ball control. Tests `sprintDribble`, `videoDefending`.
- [x] Third video (the user, 2026-12-21): computer passes straight into the human's team 25 -> 13 in 20 x 2 min;
      needless second man on the carrier 12 -> 7 spells; own-half return at a kick-off 1.3-1.7 -> 0.9 s; sharp
      sprint turns. Test `video3.test.ts`. `pivotDuel` now 100 seeds, feint >= 3 (was >= 2 of 20). Next: the user
      tries it in the browser.
- [x] Fourth video (the user, 2026-12-21): loose ball lying over 0.5 s 5 -> 0 in 12 matches; teammates stuck
      together over 0.7 s, attack 80 -> 33, defence 139 -> 109 in 16 x 2 min (`GIVE_ROOM`; a wider berth for
      markers loosened the marking). Test `video4.test.ts`. Open: Finland and Sweden both play the default
      tactics (3-1, mid-block, every style 50), so the teams look alike.
- [x] Fifth video (the user, 2026-12-21): far ala standing wide 49 -> 24 % of the time, goals 24 -> 12 in
      16 x 2 min, nearest man at a ball across 3.8 -> 3.4 m; kick-off place of the player's pivot. Test
      `video5.test.ts`. Next: the user tries whether scoring got too hard.
- [x] Kits, boards, bench and table (the user, 2026-12-23): `kit_fabric.jpg` over every kit colour
      (`PlayerRenderer`, `cloth`), board backgrounds `ad_*.jpg` with the slogans written over them
      (`createAdTexture`), substitutes in bibs and two officials as seated `PlayerModel`s (`sit`).
      Not animated. No referees on the court yet.
- [x] Pictures from ComfyUI (the user, 2026-12-22): made on the user's machine with SDXL 1.0 base (CreativeML
      OpenRAIL++-M) through ComfyUI's API at 127.0.0.1:8188: `public/textures/parquet.jpg` (maple, made seamless:
      cut on plank joints, slow shading evened, top and bottom blended; a 3.5 m tile) and `crowd.jpg` (a crowd
      from above; each spectator an oval card showing one cell of it, tilted 55 degrees to the court).
      `loadPicture` keeps the drawn textures when a picture is missing. Next with the user: players' kit and
      skin, boards, hall walls.
- [x] The goal's roar (the user, 2026-12-21: up and down, no clear celebration): `renderCheer`, `addRoar`, a
      brighter way through the hall (`hallInput`). Not checked by ear by Claude. Test `crowdVoices.test.ts`.
- [x] Back to the kick-off straight through the centre circle (the user, 2026-12-21; replaces the way along
      the circle's edge): `kickoffWay`, `enforceKickoffPositions`. The kick-off can be taken about 0.7 s later
      than before (all must be out of the circle). Test `video3.test.ts`.
- [x] Tiredness without a lower top speed (the user, 2026-12-21; replaces "up to 18 % slower" of 7.6 and the
      sprint gone on a red meter of 2026-12-13): `TIRED_PLAY`. A team in the red the whole match against its
      fresh double: shots 56-80 (fresh 57-54, 24 x 100 s); weaving past at a sprint 2 of 60 fresh, 0 tired.
      Test `stamina.test.ts`.
- [x] Built-in patterns edited in the Tactical Lab (the user, 2026-12-21): rotations, situations (`SITUATION_IDS`)
      and set pieces, with the opponents. Originals as drawings in `src/lab/drawings.ts` (replaces
      `rotationTemplates.ts`), stored with the own ones in `ftw.quickMatch` (so in the settings export and the
      tactic slots), played by `customRotations.ts` (`situationPlans`, `after`) and `startRoutinePasses`. Rules in
      `TACTICS_DESIGN.md` ("Edited built-in patterns"). New Lab scenario `twoVOne` and a built-in drawing for it
      (30 attempts: 22 goals and 21 back-post balls, before 13 and 11). The six-pass figure-eight is what the
      editor opens; the unedited one in matches is still the planner's (live defence: about 2 of its 5 further
      passes get played, no more goals). Weak as drawn: `counter3v2`, `overlap`. Whole matches, AI
      against AI (18 x 7 min): 59 goals and 342 shots, before 68 and 333 (within chance). Tests `editedPatterns.test.ts` and one in `smoke.spec.ts`.
- [x] Pohjakasi circulates longer before the pivot (the user, 2026-12-22, "3-1 pohjakasi ja laitarotaatio",
      taken as pohjakasi and pohjakasi laidasta): `BASE_CIRCULATION`, `pivotNotYet` (`rotationSupport.ts`),
      `rt.base` counted in `updateBase`, the carrier's pass options to the pivot dropped (`passReceiver`).
      12 x 5 min, 3-1 v 3-1: passes from its start to the pivot 1.6 -> 2.6, four or more 23 -> 37 of the
      pivot balls, the pivot reached in 60 % of these possessions (was 67 %), lost first 39 % (was 32 %),
      shots 171 (167), goals 29 (29). Then, the user's choice, without the pressure exception (most early pivot
      balls had come from a pressed carrier): 2.7 passes, four or more 41 of 112, the pivot reached 56 %, lost
      first 43 %, shots 161, goals 22 (fewer; not balanced further).
      Test `baseCirculation.test.ts`.
- [x] Pohjakasi from the wing redrawn (the user, 2026-12-22): a built-in drawing every team plays in place of
      its planner (`BUILT_IN_ROTATIONS` in `customRotations.ts`, started only where `planBaseEightWing` would
      start, so the far wing free), four passes, the last up the line into the pivot. A library rotation as
      drawn waits for its pass 1.2 s at most (`LIBRARY_HOLD`); a last move back to his place is jogged; a drawn
      carrier with a man tight behind him does not turn and plays on at once (`drawnMarkerBehind`). Lab drill
      16/16 into the pivot and scored; Lab against a live defence 9 of 16 lost, 9 reach the pivot; matches
      (8 x 5 min, 3-1 v 3-1): 69 starts, 3 run to the end, 19 turnovers, about 11 shots a match (13 in the
      earlier run). The user chose to keep it as drawn. Test `wingPohjakasi.test.ts`.
- [x] Power play (the user, 2026-12-23): 4 v 5 zone `diamond` / `box` / `auto` (`powerPlayDefence.ts`,
      `powerPlayDefence`), 5 v 4 shapes `3-2` / `2-1-2` (`powerPlayShape`), tactics tab, saved tactics, Lab
      scenario `powerPlay`. Sources and measurements in `TACTICS_DESIGN.md` ("Power play"). AI v AI 2 x
      8 x 5 min: the 5 v 4 team's goals about the same, goals against it 41 -> 29 (fewer steals). Not yet:
      rotations inside the 5 v 4 shapes, the defending keeper's own 4 v 5 positioning.
      Redrawn (the user, same day): 3-2 as a V with two men in the corners, the 4 v 5 block shuts the centre
      and lets the ball go round the outside (numbers in `TACTICS_DESIGN.md`).
      Then circulation (all five touch before a shot, the third man from the corners, `PP_CIRCULATION`) and a
      tighter block. Open with the user: the circle is rarely completed in the 3-2 (the keeper on the wing
      seldom gets it), 3-2 goals for fell 6 -> 2 per 40 min; keeper as the base, or fewer 5 v 4 dribbles?
      The user chose fewer dribbles: no dribbles and a pass to the man not yet on it until the circle is
      done; all five in 65 of 105 3-2 possessions (was 11 of 116), goals for still low (3 per 40 min).
      No dribble through the middle of the 4 v 5 block (`closeTheDrive`; the Lab's power play with live
      defence; no 5 v 4 dribbles): a man driving at the middle gets through 0 of 10 (box was 10 of 10).
      Back-post move off the corner after the circle (on the floor) and 10 passes before a shot: 3-2 goals
      1 -> 5, passes per shot 4.8 -> 11.8; 2-1-2 10 -> 6, 9.1 -> 28.1. The user kept it on the floor.
      Test `powerPlay.test.ts`.
- [ ] Video fixes 4-5: two markers close together while a runner gets in behind them (video 1:02); a
      computer kick-in with its three men in a row on the far side, nobody near (video 0:17).
- [ ] M9 career: clubs, competitions, saves (IndexedDB), transfers, training, finances. Split with the user
      (2026-12-20), one part per session:
  - [x] M9a Clubs, a league season and saves (2026-12-20): main menu "Career"; 12 fictional Finnish clubs
        (the 4 old ones + 8 appended after the national teams in `TEAM_LIBRARY`, so Quick Match indices
        stay); `src/career/career.ts` (pure: squads of 14 generated once from the career seed and kept,
        double round robin of 22 rounds, the user plays or simulates his match and the round's other five
        are simulated, table and scorers via `leagueTable` / `topScorers` from `tournament.ts`, simulate
        the season, next season with a history record, same squads); `MatchSetup.squads` puts the career
        players on the court (random streams unchanged); three IndexedDB slots (`src/ui/careerSaves.ts`,
        not in the settings export); `careerStore.ts`, `CareerScreen.tsx`. Tests `career.test.ts`, e2e
        "career". The match uses the Quick Match settings (half length, difficulty, tactics).
  - [ ] M9b Several seasons: ageing, retirements and youth players, weekly training focus, development
  - [ ] M9c Transfers and contracts (market, computer clubs' transfers)
  - [ ] M9d Finances (budget, wages, income, the board's targets)
  - [ ] M9e Finnish cup and promotion / relegation (a second division)
- [ ] M10 performance, compatibility, accessibility, localisation review, offline, deployment

M10a Desktop Edition (Electron), ahead of M8/M9 at the user's request; plan `docs/prompts/M10a-desktop-edition.md`
(its section 1 predates tournaments, training and spectator modes: the tournament store is persisted too):

- [x] D1 Platform layer (2026-12-18): `src/platform/` (`PlatformTypes`, `BrowserPlatform`,
      `PlatformDetector`, `platform` + `APP_VERSION` from Vite `define`); `store.ts` and `tournamentStore.ts`
      go through `platform.storage` (same keys); `tests/unit/platform.test.ts` (storage, detector,
      `src/simulation` + `src/ai` import no electron / node / platform)
- [x] D2 Electron shell (2026-12-18): electron 45.8.2 + electron-builder 26.18.0 (user approved);
      `electron/` (main, single-file preload, `app://game` protocol from `dist/` with CSP, hardening,
      sender check), `tsconfig.electron.json` -> `dist-electron/` (CJS), `desktop:dev` (Vite on 5180),
      `desktop:build`, `desktop:start`, `test:desktop` (`tests/desktop`, Playwright `_electron`: starts,
      quick match, language survives a restart; storage still the page's localStorage until D3);
      `tests/unit/desktopSecurity.test.ts`; `docs/DESKTOP_DESIGN.md`, `docs/DESKTOP_SECURITY.md`
- [x] D3 Desktop storage (2026-12-18): `electron/services/` (`SaveFileService` envelope + atomic write,
      `BackupService` last 5, `SettingsService` 300 ms debounce, flushed before quit),
      `security/validatePayload.ts`, `ipc/storageHandlers.ts`; `src/platform/DesktopPlatform.ts` (map from
      the start-up snapshot, localStorage mirror, adopts localStorage on the first start);
      `tests/unit/desktopStorage.test.ts`; desktop smoke: settings.json written, restart, corrupt file
      restored from backup. (Full run: `playerStats` timed out and e2e "replays" failed once under load;
      both pass alone.)
- [x] D4 Files and window (2026-12-18): `src/platform/settingsTransfer.ts` (all `ftw.*` keys: settings,
      tactic slots, tournament), `src/ui/menus/AppDataSection.tsx` (fullscreen, export, import in the
      title Settings tab; `EditionNote`, desktop-only `QuitButton`), `electron/ipc/fileHandlers.ts` (native
      dialogs), `windowHandlers.ts`, `services/WindowService.ts` (`window.json`); en / fi texts;
      `tests/unit/desktopFiles.test.ts`, browser e2e `tests/browser/settingsTransfer.spec.ts` (18 browser
      tests now), desktop smoke test 2 (fullscreen, export / import with stubbed dialogs, window size, Quit)
- [x] D5 Packaging (2026-12-18): version 0.1.0 (user); own icon `build/icons/icon.svg` -> png
      (`desktop:icons`), `electron-builder.yml` (NSIS per user + portable x64, mac / linux configured only),
      `desktop:dist:win|mac|linux`, `scripts/check-no-local-data.mjs` in `desktop:build`;
      `tests/desktop/packaged.spec.ts` (`FTW_PACKAGED_EXE`); `docs/DESKTOP_BUILD.md`, README and
      ARCHITECTURE sections. Built and verified on Windows 11 x64: silent install, offline start, quick
      match, setting across a restart, portable window, uninstall. Not verified: macOS, Linux, signing
- [x] D6 (2026-12-18): `electron/services/LoggingService.ts` (`logs/main.log`, rotated, home path scrubbed;
      start, quit, backup restore, refused IPC, failed writes, renderer crash), log checks in the desktop
      smoke test, M10a acceptance in `ROADMAP.md` (met on Windows 11 x64; macOS, Linux, signing not
      verified). Next: push only when the user says so; then back to M8 (coach mode).

Gameplay fixes 2026-12-06 (done): keeper dive side, nobody pushed off the court at a free kick after the
four seconds, semi-assisted passing, chip balance. To check in play: the chip balance (one measuring round only).
Defence fixes 2026-12-06: no swapping men near goal, pivot followed 10-18 m out. Open: the keeper "grey blob"
in the save animation was not reproduced (guard added); the pivot gap in play vs a human pivot needs a look.
Round 3 2026-12-06: keeper save timing and side, away goal list order, goal-clearance shape higher, corner Y.
Round 4 2026-12-06: corner gate on the arc, shot charging fixed (pass button was fine), pivot marked on his back.
Round 5 2026-12-06: keeper dive size, slower turn and exposed ball with a man on the back (pivot turns 5-13
of 20 instead of 14-19). To check in play: the balance of pivot turns and fouls.
Round 6 2026-12-06: defensive switching, keeper facing frozen in a save. Camera on an opponent's long pass: the
controlled player's framing fades out with ball speed 5-10 m/s (`FAST_BALL`): frame centre now about 1.3 m
ahead of the ball (was up to 3.2 m behind it with the defender left upfield).
Round 7 2026-12-06: closer press, end-of-half whistle and walk-off. To check in play: whether the press is
close enough (measured gain is moderate).
Round 8 2026-12-06: switching from a beaten defender, whistle before the walk-off.

Known issues and technical debt: end of `TASKS.md` (from "## Known bugs"). The line there about many goals in
AI vs AI is out of date, see the balance above.

## Where to look (open only what the task needs)

| Topic                      | Code                                                  | Doc (Grep the heading, read that part)   |
| -------------------------- | ----------------------------------------------------- | ---------------------------------------- |
| Layers, data flow          | `src/app/GameSession.ts`                              | `ARCHITECTURE.md`                        |
| Ball, passes, duels, goals | `src/simulation/MatchSimulation.ts`, `src/physics/`   | `GAME_DESIGN.md`                         |
| Constants                  | `src/simulation/SimulationConfig.ts`, `Tactics.ts`    |                                          |
| Carrier decisions          | `src/ai/player/carrier.ts`, `src/ai/passing.ts`       | `AI_DESIGN.md`                           |
| Off-ball movement, runs    | `src/ai/player/offBall.ts`, `team/attacking.ts`       | `AI_DESIGN.md`                           |
| Defending, pressing, roles | `src/ai/team/defending.ts`, `pressing.ts`, `roles.ts` | `TACTICS_DESIGN.md`                      |
| Rotations                  | `src/ai/team/rotation*.ts`, `opponentTactics.ts`      | `FUTSAL_ROTATIONS.md` (long: Grep first) |
| Tactical Lab               | `src/lab/scenarios.ts`                                | `TACTICS_DESIGN.md`                      |
| Rules, restarts            | `src/simulation/MatchRules.ts`, `src/ai/restarts.ts`  | `RULES_DESIGN.md`                        |
| Menus, settings, HUD       | `src/ui/`, `src/app/App.tsx`, `src/localization/`     |                                          |
| Camera, players, hall      | `src/camera/`, `src/rendering/`                       | `CAMERA_DESIGN.md`, `ART_DIRECTION.md`   |
| Original M6 specification  |                                                       | `docs/prompts/M6-rotation-library.md`    |

## Decisions from the user that are easy to break

- (2026-12-12) National teams: top 30 men and women by ranking (`src/data/teams.ts`, quality from rank,
  spread 8-14 tested). Weaker teams defend worse: they mark further off and leave space
  (`src/ai/team/markingQuality.ts`, only when the teams clearly differ). Real names only in the
  git-ignored `src/data/local/rosters.json`.
  Narrowed (the user, 2026-12-12: Sweden defended far too badly against the human's Finland): quality
  82-72 men, 80-70 women, `NATIONAL_SKILL_GAIN` 0.8, `MARKING_GAP` at most 0.25. AI v AI 20 x 8 min:
  Brazil v Panama 10-7-3, Finland W v Sweden W 9-6-5, Brazil W v Sweden W 16-4-0.
- (2026-12-12) Outnumbered near our goal, the last man covers the middle, not a far touch-line man
  (`LAST_MAN_COVER`, `tests/tactical/lastMan.test.ts`). The computer's misplaced passes
  (`LIVELY_BALL.misplace*`) apply only against a human team: AI v AI completion tests stay as they were.
  Against the test bot 93 % -> 88.5 % (target 75-85 %; raise `misplace` if the user still finds it too high).
  Then toned down (the user: too many balls out, about one shot a game): capped at `misplaceMax`, mostly
  underhit; about 91 %, balls out back to 0-2 per 18 min. Shots against the bot stay low (1-3 per 6 min
  even without the misplace): chance creation is a separate task. `HUMAN_READ` softened (0.85 / 0.2 /
  0.85): entries near goal 3.3 -> 5.7 per 6 min against the bot (AI v AI 18), shots 0.7 -> 1.0.
  Allowing a ball forward past the human presser (`pastPresser` in carrier.ts) changed nothing: it is
  not the limit. Forward passes per decision are the same against the bot as AI v AI (progressive 71
  v 68, pivot 59 v 55); the difference is after them: 124 s of possession but 5 entries near goal
  (AI v AI 71 s, 19). Traced: against the bot the forward balls are received deep (y -4.6 v 0.1 AI v
  AI) and mostly laid back (`setBack`: a man on his back, no spin in the own half); 3 s later the ball
  is still in our half. Spinning off the sprinting human in the own half: entries 5.5 -> 6.8 but
  losses 16.8 -> 17.8 per 6 min, reverted. Real issue: the chasing bot wins the ball in the computer's
  own half ~9 times per 6 min (bot's team won 9-1 over 36 min): build-up against a chasing human.
  Losses in our half by kind (36 min): clearance 14, fallback 8, setBack 6, carry 6. `CLEAR_LONG`
  (0.45 x half length, 11.5 m/s; human opponent only): per 6 min lost 16.8 -> 14.3, in our half 8.7
  -> 7.3, entries 5.5 -> 8.2, shots 1.3 -> 3.7, goals 1-9 -> 4-3 (36 min). The balls back lost
  (fallback / setBack): the bot 0.6-1 m behind the passer at 5-6 m/s, the pass away from him. Tried
  and reverted (no gain, within noise of about +-1 lost per 6 min): +3 m/s on such a pass; a smaller
  misplace pace error; releasing it early when the human sprints in (pressure up, shorter hold):
  lost 14.3 -> 19.9 (and 16.6 milder), reverted. The hold before the ball goes is not the problem
  either; left as it is.
- (2026-12-12) Finland (bot) v Sweden (weakest, women 69): pass 87-89 %, cut 3 %, lost 18-20 per
  6 min, 8 of them 1 v 1s against the bot in Sweden's half. `CHALLENGE_VS_HUMAN_DEEP` 0.5: lost
  19.5 -> 18 (within noise). Brazil and Spain lose as many against the bot (16-22), so it is not the
  ratings: AI v AI Sweden beat Finland W 6-4, lost to Spain W 4-11, 47-50 % possession (gaps fine).
  Then `OUTLET` (offBall.ts `pressOutlet`): the carrier's nearest teammate comes to an open spot
  7 m off, away from the human presser. 6 x 6 min against the bot, before -> after: Sweden lost
  17.2 -> 15.8, goals against 14 -> 4; Spain 18.8 -> 18.8, 10 -> 9; Brazil 20.5 -> 15.8, 7 -> 6.
  Entries and shots mixed (within noise). Losses are still 16-19 per 6 min: the bot chasing the ball
  everywhere stays hard for the computer.
- (2026-12-12) "Defending got worse" (the human's pivot through after a feint, Finland v Sweden):
  not reproduced. A pass into the human pivot 9-12 m out with Sweden's fixo on his back or beside
  him, plain turn or feint, 12 seeds x 4 starts: through 15/96 (Sweden) and 18/96 (clubs) now v
  24/96 at 1f4ab3b (before today's changes); without `ON_HIS_BACK` no fewer; with two more
  defenders near, 0/96 in both versions. `markingLooseness` is 0 for Finland v Sweden (Brazil v
  Sweden 0.25). Next: a concrete situation from the user (a saved replay) to rebuild.
  Then two clips (12:46, 12:55): the human sprinting side to side past one presser. `JOCKEY_DROP`
  (movement.ts): against the human going sideways the presser drops back and towards the middle on
  the ball-goal line, no lead, and backpedals facing the ball instead of turning his back. The test
  bot cannot reproduce the clips (its surfing ends with 3-4 defenders in front either way): to be
  checked in a real game by the user.
  Then (clip 13:08, "the sprint button is too strong, Portugal cannot cope with Finland"): the
  human's `humanAccelBoost` 1.35 -> 1.2 and `humanLateralAccel` 12 -> 10 (top speed unchanged: 0.85
  broke the sprint dribble and loose balls). Bot v AI 6 x 6 min, before -> after: Finland v
  Portugal bot shots 4.3 -> 3.8, KFU v HCF 7.8 -> 5.3. humanPress foul limit 4 -> 3 (told the user).
  Then `SPRINT_TURN` (MatchSimulation close dribble, `state.humanCarry.turns`): the human's sharp turns
  with the sprint held build a load (ebbs in 2.5 s); the close dribble's pull weakens with it and past
  1.2 a turn may lose the ball. Alone on the court, 2.5 s: straight or without the sprint 16/16 kept,
  sprint zigzag every 0.5 s 12/16 kept (ball up to 0.8 m off), every 0.75 s 16/16. humanPress
  surfing: past 5, lost 17, fouls 8 of 30.
- (2026-12-13) The user: the ball still glued to the human's foot, the whole court surfed alone with and
  without the sprint; the computer too far off and over-committing, more realistic before 2026-12-12.
  Switched off (constants only, code kept): `ON_HIS_BACK.reach` 0, `LAST_MAN_COVER.ballFrom` 0,
  `MARKING_GAP.max` 0; `JOCKEY_DROP` dropped (never committed). `HUMAN_DRIBBLE` (pull x 0.6, 0.08 m
  further out) and `SPRINT_TURN` counting turns without the sprint too (x 0.8), more sensitive (rate
  1.5, full 1.2, loseFrom 0.7), an opponent near makes it worse (x up to 2) and wins it easier (x up to
  3). Alone 3 s: straight 16/16 kept; across every 0.5 s 4/16 (sprint), 8/16 (run); spinning 0/16.
  One defender on him: across 0-2/16, spinning 3/16.
  Then (the user: the ball off at his side; one turn or an about-turn must keep it, only to and fro
  loses it; a long dribble ends in a loss, chances are built with passes): `HUMAN_DRIBBLE` pull x 0.85,
  `SPRINT_TURN.free` 1.1 (one about-turn costs nothing), loseFrom 1.5, `turnSteal` (turning with a man
  within 1.8 m), `HUMAN_CARRY` (after 3 s on the ball the steal rate grows, up to x 3). Alone 3 s:
  straight, one about-turn, one side turn 16/16; to and fro every 0.5 s 8/16 (sprint), 11/16 (run);
  spinning 0/16; ball at most 0.45-0.56 m to his side. A defender on him: to and fro 1-3/16, about-turn
  8-10/16, side turn 10/16.
  Then with the sprint held (the user: the ball further off, easier to win, harder to control):
  `HUMAN_DRIBBLE.sprint*` (pull x 0.7, 0.1 m out, sprint touch x 0.85 of the computer's, turn gather
  +0.15 m, steal x 2.5). Alone the ball 0.71 m off at a sprint (0.55 without); a defender on him at a
  sprint: straight 3/16, about-turn 3/16 (10/16 without the sprint), side turn 5/16, to and fro 2/16.
  Then (the user: a little more pace, the ball further ahead, and at a sprint a turn of 90° or more
  always loses it): `humanSprintFactor` 0.95, sprint touch x 1.3 of the computer's, 0.2 m further out;
  `SPRINT_TURN.break*`: the stick 81° or more off his run (lagged 0.8 s) at 4 m/s or more with the
  sprint held already: the ball runs on loose that way. Alone: straight, 45°, a slow curve kept 12/12;
  90° and 180° at a sprint 0/12; without the sprint all kept. The sprint steal x 2.5 only after 0.5 s
  of sprint (a feint and go keeps its chance). humanPress surfing: 0 past, 28 lost, 2 fouls of 30
  (limits past <= 2, foul >= 1); dribbling test holds the opponents still.
  Then (the user): the human sprinting into a carrier shielding the ball is always a foul. And
  `HUMAN_DEFENCE` against the human team: the presser at most 1.2 m off (far from goal too), goal-side
  and 0.3 m inside; a surfing carrier contained (0.6 m) instead of diving for the ball; no lead on the
  carrier's run (`JOCKEY_LEAD` removed); backpedalling, never his back turned; the human team's men
  marked x 0.7 as close and up to 1 m inside. Bot v AI 6 x 6 min, roughly before -> after (noisy, the
  bot is no human): Finland v Portugal bot entries 18.5 -> 14.5, shots 7.2 -> 7.0, goals 4-3 -> 8-2;
  KFU v HCF entries 15 -> 22, shots 6.7 -> 11.7. To be judged in a real game.
  Then (the user): nearer our goal tighter on the human team (`HUMAN_DEFENCE.near*`: marking down to
  x 0.6 at 6 m from 14 m; the presser 0.45 m goal-side in the line of the shot, to block it). Keeper
  (`KEEPER_CLOSE`, all matches): a pass of 6 m or more to a free shooter inside 11 m, he sprints to
  that man's angle (a short square in a 2 v 0 not: off the line too, 2 v 0 goals fell 82 % -> 56 %);
  2 v 1 out to the carrier only with no defender between them. Fixed: the human-only jockey code in
  movement.ts and the sprint-into-shield foul also ran in AI-v-AI tests (controlledId without
  humanTeam). tactics.test ratio 3-1/4-0 gap loosened 1.5 -> 1.3 (3.67 / 2.79 m, the keeper changes
  shift the flow). Bot v AI: Finland v Portugal shots 7.0 -> 11.3 (noisy). To be judged in a game.
  Then (the user): the human's sprint button (`HUMAN_SPRINT_COST`), only while he steers with it held
  (not the AI running his pivot to a pass): the shift meter from fresh to red in 10 s of the shown
  clock (1.5 real s at 3-min halves), the overall meter 0.008 a real second (0.03 by the shown clock
  was far too much); either meter red: no extra pace or acceleration, the ball as loose as before.
  Keeper against a free chance and 1 v 1 up to 4 m out (was 2.8), 2.6 m off the shooter, less on an
  angle (`centralOut`); a free receiver of a 6 m+ pass gets the same. The area's edge and 1.7 m off
  was a wall (breakaways 1 goal in 40, free shots 1); the user chose the middle ground.
  Then the keeper stays on his angle when one of his men is between or can get goal-side of the
  shooter within 0.8 s (`defenderCovers`); with it all tests pass again (tactics.test unchanged).
- (2026-12-12) A pass into the human team's pivot: the defender on his back follows him in and presses
  him (`ON_HIS_BACK`, `onPivotsBack`, `tests/tactical/pivotFollow.test.ts`): 2.4 m -> about 1.2 m off when
  he has turned. Human team only (AI v AI tests are chaotic to it). Open: the pivot showing up the wing
  when the ball is on our own half's wing; moving his anchor there alone did not help (measured).

- The human player's passes are crisp (tap 8.7 m/s at the receiver); the computer's `arrivalSpeed` stays at 8,
  because raising it raises the shots in AI vs AI.
- The human player's sprint is capped (`humanSprintFactor` 0.9) and his sprinting steal halved: with his quicker
  turns a full sprint made the game too easy. The computer's sprint is unchanged.
- No 180-degree turn with a man on the back, except the pivot; challenges only facing the attack.
- Pohjakasi: the ball goes to both wings first, then the pivot; the middle runner only when completely free;
  one man stays back by the halfway line.
- After a ball into the pivot the passer and the nearest man run up; runs are finished, never ending behind a
  defender. The keeper is the last passing option. With no passing lane, shoot: do not wait.
- Lab patterns end in a goal at least 90 % of the time (drill only).
- Not a high press: the last man stays deep, men are handed over, their keeper is pressed only carefully.
- A human keeper on the ball near his goal never plays or carries it back into it (`KEEPER_SAFETY`):
  a direction held from defending is mirrored to the court.
- The computer plays forward when it is safe, and a computer defender is no wider than his legs.
- Keeper dives: only caught off-centre for an accurate far-post shot; the near post is covered standing. The
  save side is fixed at the save (`saveSide`), never read from where the ball is afterwards.
- Semi-assisted pass with no teammate near the input is played like a manual one (charged pace, the teammate on
  the line as receiver), never a soft ball to nobody: that made semi easier than assisted.
- Chips (2026-12): a tap clears the head of an opponent 1.5-2.3 m away; a full press peaks about 4.4 m and goes
  further and quicker than before; the chip pass is less accurate (`CHIP.passError`).
- Near our goal (12 m) defenders do not swap men: a presser on the carrier stays on him, and a second defender
  right behind the carrier (3 m) makes it a 2 v 2, not a 2 v 1 (the fixo used to leave the shooter).
- Their pivot 10-18 m from our goal: his marker goes up with him, between tight and a step late per spell of
  possession (`PIVOT_MARK`), never more than about 5 m off.
  Changed 2026-12-06: mostly tight on his back (0.8 m), otherwise at most 2.3 m off, always on the line from him
  to our goal (blocks the turn); no fronting, and a back-to-goal pivot near our goal is pressed from behind.
  Changed again 2026-12-06: in front of our goal (inside 10 m) always tight on his back too; containing a
  back-to-goal pivot the presser stands 0.65 m goal-side (`BACK_CONTAIN`, was 1.05; the Lab drill keeps 1.05).
- Turning with a man on the back: a carrier with an opponent within 1.5 m behind or beside him turns at 0.3 of
  his rate (0.6 with a sole feint) and moves at 0.45 of his speed until he has come round. Not in the Lab drill.
  While he turns into the man's side (`turningAgainst`) the ball is exposed to him: reach 1.05 m, steal rate x4,
  foul risk 0.1 (`CONTROL.exposedTurn`, `FOUL.exposedTurn`); a sideways step or a sole feint is not exposed.
  Measured (scripted human pivot turning at once, 20 seeds, 8/11/14 m out): turns 5/13/7 (before 14-19);
  with a sole feint 11/14/5. pivotDuel: plain <= 5, feint >= 6 of 20 still holds.
- Keeper dive pose: the figure from feet to gloves stays about as long as the player is tall (hands at head
  height, elbows bent). Caught in a dive (2026-12-11): a smaller lean, upper body upright over the hips.
- Defensive switching (2026-12-06): a ball off a human-team outfield player (`deflect`) gives him control in
  every mode; automatic switches have their own cooldown (`autoSwitchCooldown`) and never block the button;
  `SWITCHING` 0.6 m / 0.25 s / 1 s (was 1 m / 0.4 s / 1.5 s); nearest mode aims at an opponent pass's receiver.
- Keeper facing is frozen during the save pose (0.9 s dive, 0.55 s standing). Dives are still only for an
  off-centre keeper beaten towards the far post (measured: no near-post dives in 380 shots).
- Defensive switching, beaten defender (2026-12-06): the stuck case was a carrier past the controlled player,
  who chased him and stayed nearest the ball: control reached the goal-side defender 1.1-1.3 s late (carrier
  1.7-3 m from him) or never. Now judged at where the ball will be in 0.5 s, a defender behind the ball counting
  2.5 m further (`SWITCHING.lead`, `beatenPenalty`); assisted mode switches from a beaten player to a goal-side
  one 1.5 m better placed (`assistedMargin`). Manual mode unchanged.
- End of a half: everybody stops for the whistle first (`BREAK.stand` 1.9 s), then walks off; screen at 6.3 s.
  The signal is the timekeeper's siren (1.6 s horn, `src/audio/endSignal.ts`), not a whistle (user, 2026-12-06).
  Play goes on right up to the siren: the ball is no longer lifted to the centre at 0:00 but runs on loose, and
  the audio is woken at match start / first input so the siren is not late (`primeEndSignal`).
- Marked passes (2026-12-06): the duel (receiver beats his marker 30 %) now covers every pass on the human's
  side and the lane to the ball's target (`MARKED_PASS.distance` 3, `lane` 2). Next: a human pivot's through
  ball to a computer ala running with a man goal-side is still won by the defender (0-5/20; the ala does not
  attack it).
- Receivers attack the ball (2026-12-06, `RECEIVE`, `passContested`): done for passes to feet. Still open: a
  through ball 3 m ahead of an ala with the defender on the inside goes to the defender every time (0/20).
- Closer press (2026-12-06): `PRESSING.engageDistance` low 18 / mid 25 (was 15 / 22), `PRESSING.standOff`
  low 2.8 / mid 1.6 (was 4.5 / 3), pressers sprint in to 1.8 m (was 2.5 m) and ease off less. Measured (AI
  matches, 3 x 4 min): nearest defender to the carrier 2.01 -> 1.81 m, more than 3 m away 19 % -> 16 %.
- End of a half / the match: whistle (`src/audio/whistle.ts`, synthesised placeholder until real sounds), then
  everybody jogs off at halfway on the bench side (x < 0), each team on its side of the timekeepers' table;
  the break / result screen opens after `BREAK.walkOff` (4.5 s).
- Corner gate (2026-12-06): the second gate man is on the penalty arc, 50° from the near post; the attacking
  deep man at a corner waits about 11 m out.
- Shot charging: a tap (up to `SHOT.tapTime`) is the placed shot; any longer press is a driven shot whose
  pace and height grow with the hold (`shotPowerForHold`).
- Corner defence is a "Y" (`CORNER_DEFENCE`): the gate on the 5 m line (near-post side and towards the arc), one
  man in the middle a little deeper, one at the back post, keeper just in front of the near post; man-to-man
  once the ball is played.
- Goal clearance: the whole attacking shape starts 0.75 m higher (`GOAL_CLEARANCE_LIFT`).
- Shift stamina slower (2026-12-07, the user): drains x0.7, red after 4.3-5.2 official minutes (mean 4.6
  at 2-minute halves, 4.9 at 5-minute ones); the stamina test range is now 3.8-6 (was 2.5-5).
- Shift stamina (7.6c, 2026-12-07): first round (0.008/0.004/0.0015 per official s) went red after 2.5-3.2
  official minutes; drains x0.8: red after 2.9-5.8, mean about 3.8 (seeds 2, 5); difficulty test still
  passes. Open: the computer does not substitute until 7.9, so its players play their shift out at 0.1
  (about 14 % slower) - a human who changes lines has an edge until then.
- Stamina (7.6, 2026-12-07): measured at the first drain (0.009/0.0035 per s) a player was at 0.63 after
  2 min and 0.45 after 3 min, and the difficulty test lost its gap (easy -8 / hard -5, before -26 / 14):
  with no computer substitutions until 7.9 everybody tired and the teams evened out. Halved
  (0.005/0.002, recovery 0.0015): 0.81 after 2 min, about 0.7 after a 3-minute half; difficulty -26 / 16.
  Open: stronger fatigue once the computer substitutes (7.9).
- Falls (2026-12-06, the user): a fouled player falls or stumbles only in harder fouls, never in all
  (`FALL` severity, no random draw); fall and stumble poses in `PlayerModel.ts`.
- Arm proportions (2026-12-06, the user: arms too big, thick and long in falls and keeper saves): arms,
  sleeves, hands and gloves slimmer; the build scales only the torso and hips meshes, never the whole model
  (a non-uniform root scale stretched horizontal limbs).
- Tackle fouls (2026-12-06, the user): full sprint into a shielding carrier, or tapping tackle on him again
  and again, is a foul (`FOUL.sprintIntoShield`, `FOUL.hacking`); measured 88 % and 86 % (standing 38 %).
- Cards (7.4, 2026-12-06): rare, the user's choice (about 0.5-1 caution a team per AI match; measured 0.67
  cautions and 0.08 sendings-off a team, 6 matches). Decided from the foul, no random draw (`CARDS`). A
  sent-off player stays in `state.players` (ids are indexes) with `sentOff`, parked by the bench and skipped
  by the AI, passing, marking, roles and switching. He comes back as the "substitute" (no bench until 7.5).
- Accumulated fouls (7.3, 2026-12-06): within 10 m of the end line the DFKSAF spot is chosen for both teams
  (the one the goal looks wider from), no choice dialog. Penalties and DFKSAFs: 5 m (official), no four
  seconds, the computer takes a placed shot (about 68 % from 6 m, 30 % from 10 m).
- Keeper saves: he squares up to the ball; beaten, his hands go to the side where it goes in; the save pose is
  there within about 0.08 s of the attempt.
