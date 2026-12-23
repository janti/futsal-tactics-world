# Tactics Design

## Implemented

- **3-1** templates in normalised team-relative coordinates (`ai/positioning/Formation.ts`):
  `attack`, `defend`, `kickoffOwn`, `kickoffOpp`. Roles: GK, Fixo, Ala (left/right), Pivot.
- Ball-oriented blending: the block slides along the length (attack 55 %, defend 50 % of the ball's
  depth offset) and towards the ball laterally (30 % / 40 %); defending shapes are narrower.
- Anchors are reference positions only; players move to them with acceleration-limited steering
  and never teleport.

## Milestone 6, stage 1: tactics model, formations, pressing height

- `simulation/Tactics.ts`: `TeamTactics { formation, pressing }` in the match state
  (`state.teams[i].tactics`), set from the match setup, the team's own style (`TeamDefinition.tactics`)
  or defaults (3-1, mid), and changed during a match with the `SetTactics` command.
- **Formations** (attacking shapes; the roles keep their names):
  - `3-1`: fixo, two alas, a pivot up front who roams (middle / ball-side wing / far side).
  - `4-0`: the fixo and the pivot are the central pair of a flat four, alas wide; nobody fixed up front.
  - `2-2`: back pair fixo + ALA_R, front pair ALA_L + pivot. Defends in a box instead of the diamond.
- **Pressing height** (`PRESSING` table): the distance from the own goal at which the carrier is
  engaged tightly (low 15 m, mid 22 m, high everywhere), the highest point of the block (team-relative
  depth 0.42 / 0.68 / 0.82), a low block standing off further and not following men out of the block,
  a high press marking tight and following men further.
- Quick Match: the human team chooses formation and pressing; computer teams play their style (e.g.
  Spain 4-0 high press, Kazakhstan 2-2 low block).
- Measured (team 0 with the tactic vs default, 6 x 3 min): attacking top gap 3-1 7.8 m, 4-0 2.1 m,
  2-2 2.9 m; defensive depth low 13.9 m, mid 16.4 m, high 20.8 m from the own goal; a high press
  produced 39 shots against 18.

## Milestone 6, stage 2: pressing triggers

- `ai/team/pressing.ts`: the defending team waits for a cue and then jumps for 1.6 s
  (`state.pressTrigger[team]`): the presser goes in tight wherever the ball is, a second man comes to
  trap the carrier (also beyond the own half), everybody else marks tight, the pressers sprint in.
- Cues: a back pass towards their own goal (to the keeper or the deepest man — the press goes to the
  receiver while the ball travels), a carrier who has just received facing his own goal, a ball that
  got away from an opponent (poor touch), the carrier by the touch line (the trap: the second man
  shuts the line and the pass along it, the first the way inside).
- The pressing height gates the cues: within 21 m of the own goal for a low block, 30 m for the
  mid-block, 45 m for a high press.
- Measured AI vs AI (mid, 6 x 3 min, both teams): back to goal 210 cues (ball won within 3 s 45 %),
  back pass 112 (27 %), touch line 23 (70 %); a high press reacts to more cues and wins more, a low
  block to fewer.

## Milestone 6, stage 3: rotations and combinations

A **rotation** is the continuous off-ball movement of a formation: the ball is passed to a side, a
player moves up into space following the pattern and the receiver looks for him (or the pivot); if
nothing is on, the ball goes to a side again, the next cycle starts and the players end up back in
the shape. A **combination** is a two- or three-man move where space opens. (The first version of
stage 3 called the combinations "rotations" and had no continuous rotation; corrected after review.)

- `ai/team/rotations.ts`: both use one slot per team (`state.rotation[team]`) with named
  participants, each with a job (`run` into space — possibly via a first point, `carry` the ball
  inside, `switch` it on at once, `cover` a space, `drop` short, `wall` for a 1-2, `post` in front of
  goal) and a target. A move ends **completed** when the ball reaches a runner (a rotation also on a
  pass into the pivot; the wall pass when the passer has it back), and is **cancelled** when the time
  runs out, the ball goes to somebody outside the move, possession is lost or the ball goes dead. A
  rotation cycle ends with the carrier's pass and that pass starts the next cycle at once; a
  combination is followed by a 2 s pause. Runners who did not get the ball go back to the shape (the
  dynamic roles fill it from where everybody is).
- **Rotations** (between 12 and 36 m from the goal attacked; the carrier's "pass to a side" option is
  above plain circulation and below a forward pass, and a 1 v 1 there gives way to it):
  - **Pohjakasi** (`baseEight`, 3-1): the middle man of the back three passes to a wing and runs first
    up the middle and then out to that wing, ahead of the receiver. The wing carries the ball inside
    into the middle and looks for the pivot or the runner; if neither is on he passes to a side (the
    other wing, or back to the runner) and — now the middle man — makes the run himself.
  - **Pohjakasi from the wing** (`baseEightWing`, 3-1): a wing passes into the middle and runs
    diagonally up into the middle; the middle man switches the ball at once to the other wing and
    moves across into the wing the runner left. The far wing plays the runner (a 1-2), opens the play,
    or carries inside / passes on, and everybody is back in place.
  - **Perhonen** (`butterfly`, 4-0): a central player passes to his own wing, runs up through the
    centre and comes back out to that wing; the receiver carries inside into the central lane he left
    and passes to his neighbour or to a wing — next cycle, often on the other side (the two wings).
  - **4-player rotation** (`fourCircle`, 4-0, as described by futsal.tech): a pass from one central
    player to the other; the passer goes out to his wing to keep the width and the ala on his side
    moves in between the lines.
- **Combinations**:
  - **Wall pass (1-2)**, chosen by the carrier (more often by a creative player), also out of a
    rotation: a defender close in front, a free teammate 3.5–9 m away with a clear lane, space behind
    the defender and nobody beating the runner to it. He plays it in and runs past the defender on the
    wall's side; the wall returns it first time into his path.
  - **Overlap**: a wide carrier held up by his marker; the teammate 2–9 m behind on that side runs
    round the outside down the wing. In a 3-1 or 4-0 only from 22 m in (further back the rotation
    runs); in the 2-2 from 27 m.
  - **Pivot switch** (`pivot`, 3-1): the pivot marked tight comes short into the space in front of the
    ball (he gets it to feet when free); the far ala runs into the space he left and becomes the pivot.
  - **Back post**: the ball on a wing within 14 m of goal — one man attacks the back post (first-time
    finish), another the front of the area; after 1.5 s without the ball across they swap. It takes
    over from a rotation that reaches a wing near goal.
- **Balance**: one outfield player who is not a runner stays level with the ball or behind it (in
  the pohjakasi the far wing holds the base line; the pivot stays up).
- `TeamTactics.rotations` switches both families on or off (on by default). Started/completed counts
  per team and kind: `state.rotationStats`.
- Measured AI vs AI (8 × 3 min per formation, both teams; cycles or moves started / completed):
  - 3-1: pohjakasi 343 / 138, from the wing 158 / 54, wall pass 41 / 18, overlap 53 / 23, pivot
    switch 60 / 28, back post 179 / 52. Shots 225 → 209, goals 49 → 44 (about unchanged), turnovers
    578 → 648 (+12 %).
  - 4-0: perhonen 548 / 157, 4-player rotation 239 / 38, wall pass 64 / 27, overlap 87 / 29, back
    post 105 / 29. Shots 61 → 97, goals 10 → 21, turnovers 431 → 534 — the flat four needed the
    movement most.
  - 2-2 (combinations only): overlap 186 / 77, back post 203 / 75, wall pass 19 / 6; shots 188 → 209,
    goals 43 → 41.
- Side effect fixed on the way: with players up the court after a move the keeper's arced throws
  were cut out more often. The keeper now counts the throw's time in the air (a receiver already on
  the spot has to wait for it; the human player arriving as it drops takes it) and, with the ball in
  his hands and every throw risky, waits up to 2.5 s for somebody to get free.

### Passing: patient build-up, easy balls to a side

- The pass to a side keeps the rotation going and comes early (after 0.35 s on the ball, before the
  pressure arrives): to a man free by 2.5 m with a clear lane, safe from interception, about 8 m
  away. Plain circulation also comes sooner (after 1.1–1.6 s with space, not 1.6–2.4 s).
- Not too quickly vertical: in the build-up (more than 17 m from goal) a rotating team plays a ball
  forward only when it is clearly safe (receiver free by 2.6 m, lane 1.3 m, no extra risk allowed),
  and below the pass to a side. The ball into the pivot's feet needs a 1.4 m lane, a marker right
  behind him (one beside him steps in front) and no extra risk — until then the rotation goes on.
  A through ball needs 3 m of space at its end.
- Pressed tight (an opponent within 1.6 m), a pass past the presser counts as unsafe and the ball
  goes away from him at once (the pass he cannot get to). The quick switch to the far wing only
  when it is short (under 13 m) and the far wing free by 3 m with a clear lane.
- Measured AI vs AI (6 × 3 min per formation, both teams; before → after this and the rotation
  change): 3-1 pass completion 86.3 % → 90.1 %, turnovers 428 → 359, shots 163 → 171, goals
  34 → 36; 4-0 90.4 % → 92.2 %, turnovers 345 → 331, shots 60 → 98, goals 12 → 26. Passes into the
  pivot: fewer (3-1: 170 → 95) but 86 % arrive (was 62 % right after the rotation change).
  Regression test: `tests/tactical/passCompletion.test.ts`.
- Side support (`supportPosition`): in the build-up a wide player beside the ball gets free for the
  easy pass — extra spots 1.5–4.5 m below his place (and a touch wider) and 2.5–3 m away from his
  marker; an open lane counts most (×1.4), then being free (up to 5 m), and he stays level with the
  ball or just below it (high up the wing he is marked and the lane goes through his marker).
  Measured (support players beside a central carrier, 4 matches): 3-1 3.35 → 3.57 m from the nearest
  opponent, free by 2.5 m 61 % → 66 %, lane 0.99 → 1.11 m; 4-0 3.71 → 4.04 m, 73 % → 78 %, the
  easy pass to a side on 52 % → 59 % of the time. Pass completion 3-1 90.1 → 90.2 %, 4-0 92.2 →
  93.9 %, turnovers 359 → 343 and 331 → 298. In the 3-1 the diamond's ala follows the wing down (the
  easy pass is on about 23 % of the time either way).

### No forced passes

- The middle man of a rotating team (3-1 / 4-0) in the build-up waits for a lane instead of driving
  into the block: with space in front he walks it up (30 % pace, ball on the sole with an opponent
  near) while the others rotate and get free; the pass goes when it is on.
- A pass is not forced: the "best pass" under pressure and the escape pass away from a tight presser
  are played only if nobody can step into them even reacting at once (no read delay, the presser
  included) and the receiver has 1.6 m of room. Otherwise he keeps it — shields, waits, and only when
  pinned for long knocks it out for a kick-in. The escape pass no longer goes to a keeper who may not
  touch the ball again (the futsal second-possession rule): those balls rolled past him.
- Measured AI vs AI (6 × 3 min, both teams; before → after): 3-1 pass completion 90.2 → 93.7 %,
  turnovers 343 → 286, escape passes 60 → 92 % completed; 4-0 93.9 → 94.5 %, turnovers 298 → 281.
  Fewer turnovers also mean fewer counter-attacks: shots 3-1 161 → 121, 4-0 82 → 67 (shots per
  possession about the same).
- Test: the pohjakasi middle man with every lane shut (markers held tight) keeps the ball and walks
  (`tests/tactical/passCompletion.test.ts`).

## Milestone 6, stage 4: Tactical Lab and the AI view

- **Tactical Lab** (title screen → Tactical Lab): set situations placed straight into a running match
  (`lab/scenarios.ts`, headless, so the tests use the same scenarios): breakaway (1 v 0), two on the
  keeper (2 v 0), counter-attack 3 v 2, overlap, wall pass, pivot rotation (3-1), 4-0 rotation, back
  post, build-up against a high press. Positions are written from the attackers' point of view and
  mirrored onto either team.
- The panel: the situation, you (watch / attack — you have the carrier / defend — you get the defender
  nearest the ball), the attacking formation, the defenders' pressing height, rotations on/off, speed
  (0.25× / 0.5× / 1×), start again (R) and automatically after each attempt. Every attempt ends as
  goal, saved, out, ball lost or time up (per scenario limit, 6–10 s); the outcomes and, for the
  rotation scenarios, how often the rotation started and was completed are counted.
- **AI view** (key 7, also in the Lab panel) drawn over the main view: each computer player's state
  (run, support, press, to the ball, mark, intercept…) above his head — the carrier also his decision
  — and a dashed line to where he is going, a solid line from each defender to the man he marks, the
  rotation in progress (amber arrows with each participant's job), a ring round the target of a
  pressing jump, and a line per team with its phase, rotation (time left) and pressing cue. Pitch
  control stays on the radar.
- What the Lab showed, and fixed on the way: the pivot and 4-0 rotations hardly ever started because
  the run was "blocked" by the runner's own marker (or the pivot's) — markers now do not block the run
  they are being run away from; the wall pass was often played into a covering man who arrived at the
  end of the run with the ball — now the runner must not be beaten to the spot (the wall's own marker
  reacts 0.5 s late). Wall pass completion in play 30 % → 43 %.
- Lab results (20 attempts each, computer vs computer): breakaway 14 goals, 2 v 0 18 goals. The
  rotation scenarios start their rotation in every attempt and keep it going: pohjakasi 60 cycles
  (29 completed), from the wing 30 (8), perhonen 61 (13), 4-player rotation 64 (17); the combination
  scenarios start theirs in 14–20 attempts out of 20.
- Open finding: in the built-up situations (counter 3 v 2, rotations, build-up) the attackers lose the
  ball in 55–75 % of the attempts. One cause seen in the wall pass: the runner who has the ball back
  past his man passes it back under pursuit from behind instead of driving on (the chaser counts as
  pressure). To be worked on with the Lab.

## Milestone 6, continued: rotation and off-ball movement library

The rotations and combinations of stage 3 became a library of 26 movement families chosen by
utility against keeping the shape — full reference in **FUTSAL_ROTATIONS.md**.

- Existing kinds kept and upgraded: pohjakasi (and from the wing), perhonen (now the 4-0 oito: the
  other central player staggers his depth), the 4-player rotation (quatro), wall pass, overlap,
  pivot switch (now also a temporary pivot in 4-0 / 2-2), back post (now timed to the ball across).
- New: wing clearance (with branches on the marker's response), 3-player rotation, diagonal and
  parallel rotations, cross run (staggered), paralela, diagonal run, third man (runner starts before
  the link has the ball), underlap, pivot layoff, double cut, opposite movement, wide overload,
  switch of play, pisada (a rolled pass), isolation; individual V-cut and between-the-lines.
- Selection: normalised factors (space, penetration, lanes, defender displacement, suitability,
  support, numbers, scoring; minus interception, congestion, transition, stamina, repetition,
  coordination), weights from the settings, score and time and the opponent's observed defending
  (man-oriented vs zonal, block height), formation profiles, priorities; hysteresis.
- Space reservations, scored rest defence, defender-response reading, target reassignment, move
  states and statistics, rotation events, AI view details.
- Team settings (8 sliders, per-family priority, 6 presets) in Quick Match and the Lab; the Lab got
  13 new scenarios and a demonstration mode.
- Measured before/after (AI vs AI, 36 min per formation): see FUTSAL_ROTATIONS.md §7.
- Second round: keeper only as the last resort, carry before rotating, wait for the run, deeper
  runs, shots aimed from the ball, Lab drill defence (FUTSAL_ROTATIONS.md §8b).

### Flying goalkeeper (7.8, decided with the user 2026-12-07)

- The own keeper goes up as the fifth outfield player while the team has the ball in play (no keeper
  substitution, no outfield player in a keeper shirt); on a loss he sprints back to his goal.
- Setting `flyingKeeper`: `off` / `trailing` (behind, last 5 official minutes of the second half) /
  `always`, in the tactics menu and the pause menu. A computer team with no setting uses `trailing`.
- Shape 3-2: the keeper at the bottom on the left (away from the middle, for the back-pass rule), the
  other two of the back three in the middle and on the right, two men up by the posts
  (`src/ai/team/flyingKeeper.ts`). Opponents shoot at the empty net from up to 32 m (`EMPTY_NET`).
- The 5 v 4 is played on the floor (the user, 2026-12-08): no lifted ball, no chip or lob throw from the
  flying keeper.

### Power play (5 v 4 and 4 v 5) (the user, 2026-12-23)

The user: defend a power play with a diamond or a square, covering the middle and the side away from the
ball, stopping the ball across and the passes between the defenders; and find 5 v 4 attacking shapes.

Sources (read 2026-12-23):

- St. Mary's University Women's Futsal, "Defending Fly-Keeper" session (sportsessionplanner.com/s/XPzgi):
  diamond with the top man 10-12 m out and no higher (the space behind him), the sides narrow, the last
  man in front of goal; ball to the keeper: the diamond becomes a box seen from behind, one man blocks
  the keeper, one covers the diagonal, the far man covers the far bottom corner; ball in the corner: the
  near man closes, the top man drops in, the far man to the area's edge, the last man the far post; on a
  switch, move while the ball travels. Attack shapes named there: 3-2 "house" and 2-1-2 "dice".
- The FA, "Fly goalkeeping in futsal" (community.thefa.com, via search summary): drop off and engage
  10-12 m from goal in both the diamond and the box; the box is the usual answer to the dice, keeping the
  ball from its middle man.
- FIFA Training Centre, futsal power play (Jorge Braz) and defensive low block: 2 v 1s and a central
  overload in attack, circulate quickly, the keeper moving to draw a marker; in numerical inferiority a
  zone and anticipation of the ball's direction.
- futsal.tech, power play "box" (2-1-2: a 2-2 box with a man between the lines; 1-3-1 as the box turned
  45°; 1-2-2 the safe first shape) and the FIFA Futsal World Cup analysis (little advantage from 5 v 4).

Decisions:

- 4 v 5 is a zone of four, not man marking (`src/ai/team/powerPlayDefence.ts`): `diamond` 1-2-1 or
  `box` 2-2, setting `powerPlayDefence` (`auto`: the box against a 2-1-2, the diamond against a 3-2).
  Spots from the ball (or the man a pass is for): the top men at most `PP_DEFENCE.top` 11.5 m out; with
  the ball wide the ball-side man goes goal-side of it, the far men tuck into the middle and the far post
  (the far-post man half-way to goal-side of a man of theirs within 7 m). The men take the spots with the
  least walking; the human's own man is given the nearest spot and never moved. A loose ball is chased;
  a pass between them is not (the zone moves with it); a carrier within `PP_DEFENCE.press` 12 m of goal
  is pressed as usual; the flying keeper on the ball is left alone outside that.
- 5 v 4 shapes, setting `powerPlayShape`: `3-2` (as before) or `2-1-2` (the keeper and one man back at
  13 m, one in the middle at 8.5 m, two low out wide at 4.5 m). A computer team with no setting plays the
  2-1-2 against a diamond, the 3-2 against a box, and against `auto` one or the other by possession.
- Both in the tactics tab next to the flying keeper, in saved tactics and the pause menu; Lab scenario
  `powerPlay` with the two choices (the human can attack or defend it).
- Measured AI v AI, 8 x 5 min per shape, team 0 always 5 v 4 (goals and shots for the 5 v 4 team /
  against it): before (man marking) 3-2 14 / 20 goals, 51 / 88 shots; 2-1-2 16 / 21, 58 / 78. Zone,
  press at 10 m: 3-2 11 / 11, 79 / 46; 2-1-2 17 / 14, 100 / 63. Zone, press at 12 m (kept): 3-2 8 / 13,
  108 / 53; 2-1-2 23 / 16, 92 / 52. The zone wins the ball less often (fewer empty-net goals against the
  5 v 4 team) and gives up more shots from outside; goals for the 5 v 4 team about the same (noisy).

Redrawn the same day (the user, 2026-12-23: both were wrong; "the 3-2 means the top two in the corners,
the base and the wings make a V; then the ball goes round looking for a way in. The defending team COVERS
THE CENTRE, the ball does not come into the middle"; and: use the official books). Official material found
online: FIFA Training Centre's power-play practice (circulate quickly, overloads, the keeper drawing a
marker) and its mid-block (a compact block closing the gaps between the lines protects the central
channel and steers play wide); the FIFA coaching manual's PDF could not be read (over 10 MB). The St.
Mary's and FA notes above (a ball-side man out to a wide ball, top man at 10-12 m) are replaced by:

- 3-2 is a V: the base deepest in the middle (14 m), the wings lower and wide (x 7, 10 m), the two front
  men in the corners by the goal line (x 8.3, 1.8 m); the keeper is the left wing of the V (the
  2026-12-07 decision, keeper on the left). The 2-1-2's two low men go out towards the corners (x 7.5, 3 m).
- 4 v 5 shuts the centre: nobody more than 4 m off the middle or above `PP_DEFENCE.top` 10 m. Diamond: the
  top man in front of their base, the side men at x 3.2 / 6 m, the last man in front of goal; a ball on a
  wing: the side man there inside it (x 3.8), the far man into the middle; a ball in a corner: near post,
  far post, the top man to the penalty spot. Box: front pair at 7.5-9.5 m, back pair at 3.8 m, the same
  moves. The ball round the outside (the base, the V, the corners, the keeper) is let go round; pressed
  only inside the central channel (x within 4.5 m, within 11 m of goal) or within 6.5 m anywhere; a pass
  into that channel is gone for.
- Measured as before (8 x 5 min per shape, goals and shots for the 5 v 4 team / against it): man marking
  3-2 9 / 28 goals, 47 / 97 shots; 2-1-2 7 / 28, 64 / 85. Centre zone: 3-2 8 / 20, 159 / 59; 2-1-2 10 /
  14, 138 / 50. The 5 v 4 team keeps the ball and shoots from outside far more, but scores about the same.

Circulation and a tighter block (the user, 2026-12-23: "the ball has to go through every player before a
goal; in the corners the pass to the third man; the defending four close the centre properly"):

- `PP_CIRCULATION` (`flyingKeeper.ts`, counted in `rt.power` from `updateRotations`): no shot, first-time
  strike, breakaway finish or dribble shot until all five on the court (the keeper too) have had the ball
  in the possession (a kick-in keeps the count). Exceptions: a tap-in within 4 m of goal, and a
  circulation over 25 s. A pass to a man who has not had it is preferred (+0.12; the keeper's own pass
  +0.8 in his choice); a man in a corner (5.5 m or more off the middle, within 6 m of the goal line) does
  not play it back to the man who gave it (-0.3) and in the 3-2 the base comes across to the ball side
  (x 3.5, 11.5 m) as the third man. Our flying keeper is no longer a last resort in `bestPassOption`.
- The 4 v 5 block tighter: nobody more than 3.3 m off the middle, the top men at most 9 m out (side men
  x 2.6 at 5.5 m, inside a wing ball x 3.1; box front x 2.1, back x 2).
- Measured (8 x 5 min per shape, the tighter block both times; goals / shots for the 5 v 4 team and
  against it, passes per shot, possessions where all five had it): without the circulation rule 3-2 6 /
  13 goals, 195 / 57 shots, 4.5 passes, 8 of 126; 2-1-2 19 / 20, 167 / 54, 4.0, 21 of 142. With it (and
  the exceptions narrowed to 4 m): 3-2 2 / 22, 45 / 54, 17 passes, 11 of 116; 2-1-2 7 / 14, 50 / 55, 8
  passes, 35 of 127. The circle is rarely completed in the 3-2: the keeper on the left wing of the V is
  the man who does not get it (the carriers dribble or carry instead, the ball across to him counts as
  risky). Open, for the user: the keeper as the base of the V, or fewer dribbles in the 5 v 4.
- The user's choice (2026-12-23): fewer dribbles. Until the circle is done no challenge, spin, pisada or
  isolation and no carry-first; a pass along an open lane to a man who has not had the ball is an option
  of its own (`PP_CIRCULATION.freshPass` 0.82). Measured (same set-up): dribbles out only 3-2 2 / 21
  goals, 64 / 48 shots, 20.5 passes, all five in 9 of 96; 2-1-2 3 / 19, 64 / 53, 8.8, 50 of 138. With the
  fresh-man pass too: 3-2 3 / 15 goals, 156 / 41 shots, 9.6 passes per shot, all five in 65 of 105
  possessions (143 of 156 shots after all five); 2-1-2 7 / 19, 104 / 56, 7.5, 87 of 122. The 5 v 4 team
  now goes round and shoots from outside the block; it scores little against the shut centre.

No dribble through the middle (the user, 2026-12-23: "nobody carries through the shape from the middle to
score, not even in the Tactical Lab"). Causes found: the Lab's drill defence (on by default) never lets a
computer defender take the ball, so the Lab let every drive through; the box kept its two front men 4 m
apart with nobody stepping into a carrier coming down the middle (the press only from 11 m, and never on
the flying keeper). Now:

- `closeTheDrive` (`powerPlayDefence.ts`): a carrier inside the central channel (x within 4.5 m) within
  13.5 m of our goal line: the front man (diamond top, box ball-side front) a metre goal-side of him,
  the two beside him narrow behind him (1.7 m off his line; the box's other front man straight behind
  him), the back man / pair hold the shape's goal line at 3.2 m. The rest of the press only within 6.5 m;
  the flying keeper is not exempt.
- The Lab's power-play scenario plays with live defence (`labDrill`, the drill box shown off and greyed).
- The 5 v 4 attackers do not dribble at all (no challenge, spin, pisada, isolation, carry-first).
- Measured: the human's man driving straight at the middle from the base (10 seeds, Lab scenario, live
  defence): through to 8 m with the ball diamond 7 -> 0, box 10 -> 3 -> 0 (the box's second step: the other
  front man on the carrier's line); shots 0 / 10 -> 0 / 0; goals 0. With the drill defence 10 of 10 went
  through (now not used in that scenario). Not measured again: AI v AI power-play goals.

Back-post move and more passes (the user, 2026-12-23: "better power-play scoring with a back-post move from
the corner, and more passes"):

- The circle is done only with all five on the ball and `PP_CIRCULATION.minPasses` (10) passes in the
  possession (or after `maxTime`, 25 s): before that no shot from range.
- Once it is done and the ball is in a corner, the man low on the far side runs in to the back post
  (`backPostX` 2.1 m across, `backPostOut` 0.7 m off the line, outside the post; both shapes). The corner
  man plays the ball across the goal mouth into that space as he arrives (within `backPostRun` 8 m), on
  the floor (the 2026-12-08 decision holds), when no defender is within `backPostLane` 0.6 m of its line
  past the man on the carrier; the receiver strikes first time. The block is unchanged: its near-post
  and far-post men and the keeper can still cut it.
- A lifted ball over the near-post man was tried: more back-post goals (3-2 4 of 5 goals, 2-1-2 5 of 8),
  but it breaks the on-the-floor decision (flyingKeeper.test.ts), so it is not used. The user kept it on the floor (2026-12-23).
- Measured (AI v AI, 6 x 5 min per shape, team 0 always 5 v 4; goals for / against, shots for /
  against, passes per shot, back-post shots / goals): before 3-2 1 / 12, 132 / 24, 4.8, 0 / 0; 2-1-2
  10 / 12, 70 / 39, 9.1, 0 / 0. After (floor) 3-2 5 / 10, 60 / 32, 11.8, 1 / 1; 2-1-2 6 / 11, 23 / 42,
  28.1, 10 / 3. Three runs (the second, lifted, was dropped for the floor rule).

## Tactical editor (7.10)

- Editor tab (setup and pause menu): the shape on the court, formation, pressing, three saved tactics.
- Instructions are per outfield position (FIXO, ALA_L, ALA_R, PIVOT), not per profile: the man who plays
  the position in attack (`attackingRole`) follows it, as roles rotate (2026-12-09). Duties `stayBack` /
  `normal` / `getForward` (`Tactics.ts`, read in `offBall.ts`).
- Call a run (`CallRun`): the human's carrier calls the best-placed teammate into a run in behind.
- Custom shape: the attack positions drawn in the editor replace the formation's template for that
  formation (`customShape`); rotations, the ball and the context still move the players from there.
- Pressing fine-tuning (`pressTuning`) on top of the pressing height: block height +-4 m, press
  from +-6 m, triggers switched off one by one.
- Own set pieces (7.10e3a, `customRoutines`): drawn in the Tactical Lab's set-piece editor, up to three
  per set piece (Own 1-3). Four players: three men, each with a start spot, up to three moves run one
  after the other (the next once this one could be run at 5 m/s), a job (the same roles as the built-in
  routines) and a start time, plus up to three moves of the taker after he has played it (run exactly,
  the next once he is at this one). The taker waits, within the four seconds, until the men's moves are
  run.
- Own rotations (7.10e3b1, `customRotations`, `customRotations.ts`): drawn in the Tactical Lab's rotation
  editor, up to three per formation, picked in `rotation.patterns` like the library's (movement kind
  `custom`, family "own rotations"). The four men (slots in role order) have start spots and up to three
  moves each with a start time. It starts when its pass (slot to slot) is played in the rotation zone:
  the passer and receiver are the men of that pass, the other two go to the nearer remaining slots; the
  drawing is mirrored to the side that fits and moved up or down with the receiver. A drawn rotation
  goes before the planners' offers. The carrier keeps the ball (a shot still goes, real pressure frees
  him) until the next drawn pass is on: its man within 2.5 m of his last spot and the lane open. The
  Lab plays its opening pass first (`labOpening`, Lab only).
- Tweaks of the library rotations (7.10e3b2, `rotation.tweaks`): per pattern rotation, its runs end
  +-4 m deeper, +-3 m wider and start up to 1.5 s later (`tweakPlan` when the plan starts). The planner
  still decides when it fits and where from, so the rotation keeps adapting. "Copy as own rotation"
  draws it from fixed templates (`rotationTemplates.ts`): a drawing that no longer adapts.
  Spots are ball-relative (inward, back), so a routine works on either side; picked for matches in the
  tactics menu like the built-in routines and kept in saved tactics.
- Pohjakasi circulation (the user, 2026-12-22; `BASE_CIRCULATION`): once a pohjakasi (either form) starts,
  the computer plays the pivot only after four passes among the others this possession; not for the human's
  carrier, nor within 10 m of goal or after 10 s; a pressed carrier waits too (no pivot ball to escape).
- Pohjakasi from the wing (the user, 2026-12-22) is a built-in drawing (`BUILT_IN_ROTATIONS`), not a planner
  move: it starts where the planner's conditions hold and is then played as drawn, mirrored to either wing.
  The ball goes up the line into the pivot from the wide fixo. Edited, the player's version replaces it.
- Edited built-in patterns (the user, 2026-12-21; originals in `src/lab/drawings.ts`, which replaced
  `rotationTemplates.ts`), saved under the built-in's own id and played in its place; reset deletes them:
  - Rotation (per formation): its planner stands aside (`editedKind`), family setting and pick are kept. Up to
    five moves a man; a move with `after` n waits until n of the passes after the opening one are played.
  - Situation (`SITUATION_IDS`): starts when the play looks like the drawing (`SITUATION`: carrier within
    3.5 m, the others 4.5 m, as many opponents ahead of the ball as drawn, one either way above two), else the
    AI decides as before. The opponents' exact spots matter in the Lab only.
  - Set piece: also the taker's first receiver and the passes after it (`startRoutinePasses`).
  - The 2 v 1 has a built-in drawing every team plays (counted as `backPost`); not to a human receiver and not
    with a marker within 3 m of the carrier.

## Planned

- Formations: 4-0, 2-2, 1-2-1, 2-1-1, 5v4 flying-goalkeeper shapes (2-1-2, 3-2, 1-2-2), numerical
  disadvantage shapes.
- Separate templates for build-up, mid-court, final third, high press, mid-block, low block and
  transitions, blended by context.
- More on the same framework: false pivot, the 3-player 4-0 rotation with a fixed fixo (the 3-1
  circular rotation, third-man runs, underlap and overload-and-switch are in the library now).
- Pressing styles (low, mid, high, aggressive) with triggers; man-to-man, zonal and hybrid defending.
- Tactical editor (the rotation sliders, priorities and presets exist; the full editor with individual
  instructions, quick commands and the AI coach is M7).
