# Rules Design

## Rules edition

**Not yet selected.** Before the rules engine (Milestone 7) the current edition of the official FIFA
Futsal Laws of the Game must be verified from the official source and recorded here, including the
exact penalty-area geometry, accumulated-foul thresholds, timeout and four-second rules.

**Selected (2026-12-04, the user: "the 2026 rules"):** FIFA Futsal Laws of the Game 2025-26, effective
from 5 September 2025, the edition in force in 2026 (no futsal 2026-27 edition was found). Verified from
the official booklet and its summary of changes. Data in `src/rules/RulesEdition.ts`
(`FIFA_FUTSAL_2025_26`); the game plays `GAME_RULES` = the edition with the deviations in
`GAME_DEVIATIONS`, which `tests/unit/rulesEdition.test.ts` keeps complete.

- Penalty area: two 6 m lines from the outside of each post, quarter circles of 6 m radius joined by a
  3.16 m line. Penalty mark 6 m, 10 m mark (DFKSAF) 10 m; centre circle 3 m; corner arc 25 cm, corner
  distance mark 5 m from it. Goals 3 x 2 m, lines 8 cm. International court 38-42 x 20-25 m.
- Five players (at least three), up to nine substitutes; substitution zones 5 m from the halfway line,
  5 m long, in the own half.
- 2 x 20 min playing time, half-time at most 15 min; one 1-minute timeout per team per period (none
  unused carried over, none in extra time).
- Accumulated fouls: the direct-free-kick fouls; from the sixth in a period a DFKSAF (no wall, from the
  10 m mark or, within 10 m of the end line, from the foul spot; in the area a penalty). Second-period
  fouls count on in extra time.
- Restarts: opponents 5 m away; kick-ins, corners, free kicks and goal clearances within 4 s (kick-off:
  no limit). Direct goals: kick-off, corner, direct free kick yes; kick-in, goal clearance, indirect free
  kick and the keeper's throw no. The goal clearance is in play once thrown and clearly moving (it need
  not leave the area).
- Keeper: 4 s control in the own half; no second touch in the own half after a team-mate's deliberate
  pass until an opponent plays it; no hands for a team-mate's deliberate kick (kick-in included).
- Sending-off: the team plays short for 2 min of playing time unless a goal is scored (Law 3).
- Game deviations (kept from the prototype): opponents 4 m away; the goal clearance must leave the area.

## Implemented (prototype simplifications)

| Rule                                                                | Status                                                                                                                                                                            |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Court 40 × 20 m, goals 3 × 2 m                                      | Implemented (geometry shared by physics and rendering)                                                                                                                            |
| Five players per team incl. goalkeeper                              | Implemented                                                                                                                                                                       |
| No offside                                                          | Implemented (there is none)                                                                                                                                                       |
| Goal: ball wholly over the line between the posts and under the bar | Implemented                                                                                                                                                                       |
| Ball out: wholly over touch line / goal line                        | Implemented, no wall rebounds                                                                                                                                                     |
| Kick-off after a goal (conceding team)                              | Implemented; opponents stay in their half/outside the circle via AI                                                                                                               |
| Kick-in to the team that did not touch last                         | Implemented; opponents kept 4 m away by AI (game setting; the official distance is 5 m)                                                                                           |
| Corner / goal clearance by last touch on goal line                  | Implemented: the keeper throws from his area; the ball must leave the penalty area before anybody touches it (else retaken); players not under human control stay out of the area |
| Clock                                                               | Two halves, countdown; effective time (default) or running clock; half-time ends switch; second-half kick-off by the other team                                                   |

### Goalkeeper rules

- No goal straight from the keeper's throw (or any release from the hands) at either end: into his own
  goal a corner to the opponents, into theirs a goal clearance to them; a touch by anybody else on the
  way makes it count. A keeper who gathers the ball in his hands turns to face the court.

- Four seconds: the keeper may control the ball (hands or feet) in the own half for 4 s; after that
  the opponents get an indirect free kick where the ball is, or on the nearest point of the penalty
  area line if the offence was inside the area.
- Second possession: after releasing the ball in the own half the keeper may not play it again there
  until an opponent has touched it (involuntary rebounds off the body are allowed). Teammates and
  assisted passing avoid passing back to him meanwhile.
- Saves: catch only inside the own penalty area; otherwise / for hard shots parry or block wide.

### Goalkeeper hands

- Hands only inside the own penalty area, and not for a ball deliberately kicked to the keeper by a
  teammate (back pass, kick-in). Shots, saves, the rebound of his own parry and deflections off
  teammates may be handled. Such a ball cannot be challenged. A back pass from a teammate must be played
  with the feet. A human keeper holding the ball gets a 4-second countdown, after which an indirect free kick is given (see above).
  The keeper may walk with the ball in his hands inside the area; while charging a throw the
  direction keys only aim.

### Ball out of play (presentation)

- The ball keeps flying after crossing a line and can hit the advertising boards / hall walls; the
  restart begins when it is placed on the spot (after 1–3.2 s). This is visual only: the ball is dead
  and no player can touch it.

### Kick-ins, corners and kick-offs

- The taker stands behind the ball along the aim (outside the court at kick-ins and corners) with
  the ball on the line in front of him; aiming walks him round the ball. Kick-ins and corners can only
  be aimed into the court.

- Kick-off: every player must be in their own half and the defending team outside the centre
  circle before the kick-off can be taken; crossing the halfway line is blocked while it is pending.

- The ball must be **kicked**: once the taker reaches the ball they cannot move (only turn to aim),
  the ball stays on the spot and play (and the effective clock) restarts with the pass or shot.
- **No double touch**: the taker may not touch the ball again until another player has touched it.
- **Four-second rule** (kick-ins and corners): if the ready taker does not kick within 4 s, a kick-in
  goes to the opponents from the same spot; a late corner becomes a goal clearance for the defenders.
  The HUD shows the countdown. Kick-offs have no time limit in the prototype.
- Opponents stay 4 m away until the kick (game choice; official Laws: 5 m) (kick-off: own half /
  outside the centre circle).

### Match length

- Official: 2 × 20 min effective time. Quick Match offers 2/3/5/10/20-minute halves and a running-clock
  option. A half ends the instant the clock reaches zero (a ball in flight does not count after the
  signal in this prototype). No extra time or penalties in Quick Match (draws stand).

### Fouls and free kicks (7.2)

- A failed tackle is a foul now and then, a ball won in close contact more rarely, and the loser of an
  even race for a loose ball now and then fouls the winner; all far more often from behind and for a
  poor tackler (`FOUL` in `SimulationConfig.ts`). About 3-5 fouls a
  team in an AI match (the user's choice; the computer never tackles, so most come from contact).
- A foul gives the fouled team a direct free kick where it happened (`restart.direct`): a goal straight
  from it counts; opponents 4 m away; 4 s to take it, late: an indirect free kick to the opponents. The
  computer shoots from within 12 m at a fair angle, to the side away from the keeper; otherwise it plays
  it like any free kick. The HUD says "Foul!" and "Direct free kick"; fouls are in the match statistics.
- Not yet: fouls in the offender's own penalty area are not called (the penalty arrives in 7.3 with
  the accumulated fouls), no advantage, no cards, no wall rules. No fouls in a Lab drill.
  (7.3: fouls in the own penalty area are now called, see below.)

- **Stricter tackles (2026-12-06, the user):** a tackle's foul chance grows with the tackler's speed
  (`FOUL.speed`, `atSpeed`), through a carrier shielding the ball (`shielded`) and with every further
  tackle on the same carrier within 2.5 s (`repeated`, `repeatWindow`); a full sprint into a shielding
  carrier is a foul at least 85 % of the time, the second / third tackle in a run on him 80 / 95 %
  (`sprintIntoShield`, `hacking`). A won tackle may be a foul too (`wonTackle`). Only the human tackles.

- **Falls (2026-12-06, the user):** in some fouls the fouled player goes down (`action: 'fall'`, 1.8 s on
  the floor and up again, no movement or touches) or stumbles (0.7 s slowed), from a severity score of the
  foul without a random draw (`FALL`: behindness, both players' speeds, a card). Light fouls: neither.

### Accumulated fouls, DFKSAF and penalties (7.3)

- Every foul is a direct-free-kick foul and counts in the offender's accumulated fouls
  (`state.accumulatedFouls`), reset at half-time. The HUD shows both counts under the scoreboard,
  highlighted from five (the next one is a DFKSAF).
- A foul in the offender's own penalty area is a penalty from the 6 m mark (also counted).
- From a team's sixth foul in a half every further one outside its area is a DFKSAF: no wall, from the
  10 m mark (wherever the foul was, the other half too).
- **Decision (2026-12-06): the spot choice within 10 m of the end line.** The Laws let the fouled team
  choose the 10 m mark or the foul spot. The game chooses for both teams, the computer and the human:
  the spot from which the goal mouth looks wider (`dfksafSpot` in `RestartGeometry.ts`). A central foul
  7-9 m out is taken where it happened, a wide one from the mark. No choice dialog.
- Positions: everybody but the taker and the defending keeper stands on the court behind the ball,
  outside the penalty area and 5 m from the ball (the official 5 m, not the game's 4 m setting); at a
  penalty the keeper stays on his line between the posts, at a DFKSAF 5 m from the ball. Players are
  walked there (`enforceKickPositions`); the computer kicks once everybody is legal (or after 8 s).
- No four-second limit for these kicks (the referee's signal). The kick must go forward (the aim is
  kept forward, `clampRestartAim`); the human may otherwise take it with the normal restart controls,
  the computer always shoots (a placed shot, measured: about 68 % scored from 6 m, 30 % from the 10 m
  mark). The ball is live after the kick; the long-range "clear view" save rule does not apply to these
  shots. Not enforced: the taker's intention to score at a DFKSAF, the kicker's second touch before
  anybody else, extending the half for a penalty with a running clock.

### Cards and playing a man short (7.4)

- Decided from the foul itself, no random draw (`CARDS` in `SimulationConfig.ts`): a caution for a challenge
  straight from behind, or for the last man (nobody else of his team goal-side of the fouled player) stopping
  a promising attack within 20 m of goal; a sending-off for the last man denying an obvious goal-scoring
  opportunity (within 13 m, central) outside his area (inside it: penalty and caution); a second caution is a
  sending-off. Rare by the user's choice: about 0.67 cautions and 0.08 sendings-off a team per AI match.
- Sent off: off the court by the bench; the team plays a man short for 2 minutes of playing time, or until it
  concedes while it has fewer players (Law 3). Never below 3 on the court (then a caution only).
- Simplifications: keepers are not booked; no bench yet, so the same player returns as the substitute,
  without cautions; no cards for other offences (dissent, persistent fouling); the formation of the short team
  is the best three of the four roles.
  (Since 7.5 a substitute from the bench comes on instead; the sent-off player is out of the match.)

### Bench and flying substitutions (7.5)

- Each team has nine substitutes (a spare keeper and eight outfield players), generated from their own random
  stream so the starting fives and every existing match stay the same; a local roster fills the bench with
  its players after the starting five.
- The ten court slots (`state.players`, ids are indexes) stay; a substitution swaps the person in a slot
  (profile, cautions, stamina) with a bench player (`state.bench`). Goals record the persons
  (`scorerProfileId`), so the scorer list stays right after a substitution.
- Flying substitution (`Substitute` command; the human from the pause menu): the player walks off to his
  team's substitution zone (bench-side touch line, 5-10 m from halfway in the own half), out of play for
  everybody meanwhile, and the substitute comes on there. Begun only when he is not on the ball, not taking
  a restart and not down after a foul; at half-time every ordered substitution is made at once. Unlimited
  substitutions, any time.
- After a sending-off's 2 minutes (or a goal against) the first outfield substitute takes the slot.
- Not yet: keeper substitutions (outfield only), the computer making substitutions (7.9), the substitute
  entering only after the player has left (it is one swap at the zone), benches drawn at the side.
- Substitutions at stoppages (the user, 2026-12-07; added, the flying substitution above still holds):
  substitutions are made mainly at the team's own stoppage, first of all its own kick-in or corner. There
  the HUD offers the tired players (below 75 % stamina, a substitute at least 15 points fresher; key N /
  gamepad Back) and, once the line's average is below 85 %, the whole line (M / LB); at an own free kick or
  goal clearance only players below 60 %, no whole line. Not at a kick-off, penalty or DFKSAF.
- A player to be replaced does not take the restart: the nearest free team-mate goes (the human gets him);
  with nobody free (a whole-line change) the substitute comes on and takes it. The team's restart waits for
  its substitutions under way (at most `SUBSTITUTION.restartWait` 8 s); the four seconds count only from
  the taker being at the ball, as before.

### Stamina (7.6)

- `p.stamina` 1..0.25, travels with the person on and off the bench. Per second of real time (the game's
  halves are short; a whole three-minute half is like a real futsal shift): in open play a sprint drains
  0.005, a run 0.002, scaled by the endurance attribute (x1.3 worst .. x0.7 best), keepers a quarter;
  walking, standing and stoppages recover 0.0015, the bench 0.01; +0.3 at half-time. No change in a drill.
- Effect (`fatigue()`): the first 15 % is free, then up to about 18 % lower top speed and 25 % lower
  acceleration; rotation selection weighs the run length against it.
- Measured: about 0.81 after 2 minutes of play, 0.7 after a three-minute half. Kept mild while the computer
  does not substitute (7.9): stronger drain evened the teams out (difficulty test).

### Shift stamina (7.6c, the user 2026-12-07)

- Two meters per player (added; the stamina above is now the overall one): the shift stamina `p.shift`
  drains fast, the overall slowly. The idea is fast play in shifts of 3-4 minutes. The shift goes by the
  official (shown) clock, so a shift is 3-4 shown minutes at every half length: per official second of
  open play a sprint 0.0065, a run 0.0032, otherwise 0.0012 (endurance and keeper factors as above); a
  stoppage gives back 0.003, the bench 0.012 (a rested player is fresh again in about a minute); full at
  half-time. Floor 0.1.
- Effect: above 0.5 none; below it up to about 14 % slower at the floor (`fatigue(stamina, shift)`, the
  lower of the two meters decides).
- Meters (`TIRED`): shift yellow below 0.5, red below 0.3; overall yellow below 0.75, red below 0.6.
  Suggested substitutions at the own restart are now the players with either meter red (this replaces the
  75 % / 60 % stamina levels of the stoppage offer); the whole line at a kick-in or corner once its average
  shift or overall stamina is yellow.
- Offer at every own-ball stoppage (the user, 2026-12-07; replaces the moments above): whenever the team
  has the ball at a stoppage (kick-in, corner, kick-off, free kick, goal clearance; not a penalty or
  DFKSAF) or its keeper holds the ball in his hands, the HUD offers the substitutions: the red players
  (with nobody red, the most tired one if a substitute is clearly fresher) and always the whole line. A
  goal clearance does not wait for substitutions, and the keeper's four seconds run as always.
- The offer stays open until the ball is played (the user: there was too little time): through the walk to
  the ball and the four seconds; a taker ordered off once at the ball takes the kick and goes after it.
  Keys N / M, on an Xbox pad View (Back) / LB; the panel shows both.
- Slower shift (the user, 2026-12-07: it dropped too fast): drains x0.7 (sprint 0.0045, run 0.0022,
  otherwise 0.00085 per official second); red after about 4.5-5 official minutes instead of 3-4.
- Whenever the team has the ball (the user, 2026-12-07; widens the offer above): in open play too, a
  player of the team on the ball or a pass between them, the offer is shown; the man on the ball goes off
  once he has played it, the others at once (a flying substitution as before).
- A tired team's free kick (a meter red, or the line's average shift yellow): the taker holds back 2.5 s
  before going to the ball, so tired players can be changed; the four seconds start only once somebody is
  at the ball (as before). Free kicks only (not kick-ins or corners); penalties and DFKSAF have no limit.

### Player statistics (the user, 2026-12-07)

- Per person (not court slot): goals, assists, shots (on target), passes (completed), +/- (goals for and
  against while on the court), playing time (match clock), saves, fouls, won tackles.
- Rating 1.0-10.0 with one decimal: 6.0 plus goals x1.0, assists x0.6, +/- x0.3, shots on target x0.15,
  saves x0.3, won tackles x0.1, pass accuracy over 75 % x2.5, completed passes x0.02 (up to 30), minus
  fouls x0.15. Shown at full time behind a button: each team best rated first.

### Time-outs (7.7)

- Removed from the game (the user, 2026-12-12): no time-outs for the human or the AI coach; the law
  data stays in `GAME_RULES.time`. The notes below record the 7.7 design.
- One 1-minute time-out per team per half (`TIMEOUT`, from `GAME_RULES.time`); an unused one is not
  carried over. Law 7: granted when the ball is out of play and the team that asked has it, so a request
  (key T, gamepad RB, HUD button) waits for the team's own restart before the kick (a kick-off included)
  and can be withdrawn; at the opponents' restart it is not granted.
- Everything stands still for 60 s; the caller may end it early. Both teams may order substitutions,
  all done at once at the end (the substitute comes on in the zone). Everybody gets 0.35 of his shift and
  0.02 of his stamina back; the restart's four seconds start again.
- Computer time-outs belong to the AI coach (7.9).
- AI coach (7.9, added): a computer team asks for its time-out when behind in the last 3 official minutes
  or after two goals against within 3, and ends it after 15 s; it substitutes at its own ball like the
  human is offered (`src/ai/team/coach.ts`).

### Known arcade simplifications

- Goalkeepers hold the ball at their feet; no hand-handling restrictions, four-second rule or
  return-pass restriction yet.
- No fouls, cards, accumulated fouls, timeouts, substitutions or penalties yet.
  (Fouls since 7.2; accumulated fouls, DFKSAF and penalties since 7.3; cards since 7.4.)
- Goal clearances have no four-second limit yet. The only free kick is the indirect one for the
  keeper's four-second offence; it has its own four-second limit (late: indirect free kick to the
  other team) and a goal scored straight from it is a goal clearance.

All of the above are Milestone 2 (basic match) and Milestone 7 (full, versioned, configurable
official/arcade rules engine with automated edge-case tests).
