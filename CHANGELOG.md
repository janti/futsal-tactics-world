# Changelog

## Unreleased

- 5 v 4: ten passes with all five before a shot; then from a corner the far man runs to the back post for
  the ball across the goal mouth.
- 4 v 5: a man driving at the middle of the block is closed by it (the front man steps in, the others narrow
  behind); the Tactical Lab's power play uses live defence.
- Power play: the 3-2 is a V (base, two wings) with two men in the corners, and a new 2-1-2; against a
  flying keeper a 4 v 5 block (diamond or box) shuts the centre and lets the ball go round the outside.
  Both in the tactics tab and the Tactical Lab's new "Power play 5 v 4" scenario.
- 5 v 4: the ball goes round all five before a shot (bar a tap-in), from a corner on to a third man; the
  4 v 5 block is tighter through the middle.
- The substitutes on the benches and the timekeepers at their table are seated people, not capsules; the
  kits have a jersey knit and the advertising boards picture backgrounds (both made with ComfyUI).
- Pictures made with ComfyUI (SDXL 1.0): a maple sports floor and a crowd seen from above in the stands
  (`public/textures`, `loadPicture`); without them the drawn floor and spectators are used as before.
- Pohjakasi from the wing is a new move, played as drawn from either wing: wing to fixo, the fixo to the far
  wing and wide, back through the wing gone up into the middle, out to the fixo and straight up the line into
  the pivot, the fixo following his pass. The man in the middle does not turn with a man tight behind him.
- Pohjakasi (both forms, 3-1): the ball goes round the back men for four passes before it is played into the
  pivot, even when the carrier is pressed; not within 10 m of goal or after 10 s (`BASE_CIRCULATION`).
- Tactical Lab: every built-in pattern can be edited ("Edit this one"): rotations, 22 play situations and set
  pieces. Move our men and the opponents, add, remove and reorder passes, up to five moves a man, each waiting
  for a chosen pass. The edited version is played in matches in place of the original and can be reset.
- 2 v 1: the carrier draws the last defender and squares it to the man at the back post (Lab: 22 goals in 30
  attempts, was 13). The figure-eight opens in the editor as a six-pass sequence.
- A goal's roar: the hall erupts at once in shouts of its own time over a steady roar, holds for three seconds
  and dies away into applause (`renderCheer`); before, all the voices swung to one beat (a wah-wah).
- After a goal the scoring team runs straight through the centre circle to its places instead of round it
  (`kickoffWay`); only the human's steering is still kept out of the circle before the opponents' kick-off.
- Tiredness no longer lowers a player's top speed or takes his sprint away: a tired man gets going slower, his
  touches, passes and shots are less exact and his sharp sprint turns lose the ball more (`TIRED_PLAY`). The
  sprint held drains the shift meter about a third as fast as before (`HUMAN_SPRINT_COST.seconds` 14 -> 40).
- From the user's fifth video (2026-12-21): with the ball on a side the far ala tucks in on the line to their
  pivot, only as far off his man as a ball across takes (`WEAK_SIDE`), and the diamond slants (`SLANT`); at the
  opponents' kick-off the player's man walks on to his place in the middle unless he is steered.
- From the user's fourth video (2026-12-21): a slow loose ball within a step is taken with an outstretched foot
  (`LOOSE_BALL.reach`); a teammate goes for it when the human steers away (`LOOSE_LEAVE`); teammates bend
  round each other instead of sticking together (`GIVE_ROOM`).
- From the user's third video (2026-12-21): a sharp turn at a sprint in space mostly keeps the ball
  (`TOUCH.sprintCut`; past a man or twice running it still goes); no set-back or fallback ball straight at an
  opponent (`passIntoMan`); the covering man leaves a carrier a teammate has in hand (`inHand`,
  `LEAVE_TO_FIRST`); back from a goal celebration nobody walks round the centre circle (`kickoffWay`).
- From the user's second video (2026-12-21): in a slight turn at a sprint the ball no longer rolls away beside
  the human's man (`TOUCH.sprintTurnMax`); the second of two beaten defenders runs for the front of the goal
  (`SECOND_RECOVERY`); the computer's runners go round their own carrier (`KEEP_OFF`); the man within 2.5 m of
  a loose ball keeps control unless another is clearly quicker (`SWITCHING.looseNear`). A computer kick-in waits for a teammate
  walking past right in front of the ball.
- From the user's video (2026-12-21): the defender coming in on the human team's pivot near goal brakes, stays
  goal-side and inside, and gives ground when he turns (`CLOSE_DOWN`, `BACK_MIDDLE`); a real feint still
  wrong-foots him for a moment. The keeper steps across onto a firm back pass (`KEEPER_LINE`), gets none
  unpressed outside his area, and a carrier turns a ball rolling at his own goal line off to the side.
- Career mode, first part (main menu "Career"): manage one of 12 fictional Finnish clubs through 22-round
  league seasons with their own players; play or simulate your matches, follow the table and the top
  scorers, start the next season. Three save slots in the browser's IndexedDB.
- Coach mode: coach the home team from the bench (main menu "Coach Mode"): the computer plays, you set the
  tactics, the pressing (HUD buttons or keys 1-3) and the substitutions, or leave those to the assistant.
  The Quick Match setup picks your role: Play, Coach or Watch.
- Desktop Edition keeps a small rotating log in its user data folder (no personal data).
- Desktop Edition 0.1.0 for Windows x64: an installer and a portable .exe (`npm run desktop:dist:win`),
  own app icon; a build check keeps local real rosters out of any published build.
- Settings: export and import all settings, tactic slots and the running tournament as one file, and a
  fullscreen switch; the main menu shows the edition and version, the Desktop Edition has Quit and
  remembers its window.
- Desktop Edition storage: settings, tactic slots and the running tournament in `settings.json` in the
  user data folder, written atomically with the last 5 backups; a corrupt file is restored from a backup.
- Desktop Edition shell (Electron): the built game runs in its own window from `app://game` with a strict
  security baseline; `npm run desktop:dev`, `desktop:build`, `test:desktop`.
- Desktop Edition groundwork: a platform layer (`src/platform`) under the settings, tactic slot and
  tournament storage; the browser edition behaves as before.
- Training mode from the main menu: shooting, 1 v 1, 2 v 1 and defending 1 v 1 against the keeper, no
  clock, a new start spot every attempt and a tally of the outcomes.

- Crowd sounds: the hall's voices grow more excited as an attack nears a goal; the goal roar is longer and fuller, louder for the home side; saves get applause, the visitors' fouls a boo, a shot just wide an "ooh". The voices are rendered while the match loads, not at the kick-off.
- E2E smoke test hands the ball to the controlled player instead of a scripted chase that could fail on luck with the free ball.
- Experimental branch: handover document with a playtest guide, the commit list, a merge proposal and known limits (`docs/X1-handover.md`).
- Experimental branch: a computer attacker through on the keeper no longer chips him; he goes round him or carries the ball across to make him move.
- Experimental branch: your keeper's first touch now takes the pace off a hard pass back; it no longer rolls on past him into the goal.
- Experimental branch: at a goal clearance the keeper walks to the ball himself; you control him once it is in his hands.
- Experimental branch: when you are given your keeper, the stick still held from your pass is ignored until you let it go, so a hard back pass is no longer walked into your own goal.
- Experimental branch: a pass back to your keeper always goes along the floor to his feet, so a hard chip or through ball no longer flies past him into the goal.
- Experimental branch: the keeper comes out of his area to cut out a through ball he gets to first, and you control him for it.
- Experimental branch: with nobody in between, the keeper comes well off his line to narrow the shooting angle.
- Experimental branch: you control the keeper only when your side passes to him, at his restarts and while he has the ball; shots, rebounds and loose balls are the computer keeper's.
- Experimental branch: the Controls tab shows the gamepad and keyboard pictures in your language.
- Experimental branch: a controls guide with pictures of the gamepad and the keyboard (docs/X1-controls.md).
- Experimental branch: contested loose balls are won and taken; the ball no longer rolls past two players fighting for it.
- Experimental branch: a loose ball with an opponent through stays the computer keeper's to claim or save; he is no longer handed to you.
- Experimental branch: directed runs: hold RB and push the right stick to send the called runner that way.
- Experimental branch: shot types: LT + shoot chips the keeper, RB + shoot curls a finesse shot round him.
- Experimental branch: aftertouch: just after your shot, the stick across its flight curls it, pulled back keeps a lifted shot down.
- Experimental branch: controller vibration for your own man's passes, shots, tackles and saves, posts and goals, with an on/off setting.
- Experimental branch: on a stray pass, a clearance or a ball got away, the keeper is given to the player when he gets to it first.
- Experimental branch: the test limits that assumed the glued ball now fit the independent ball (agreed one by one, reasons in the tests).
- Experimental branch: a jogging dribble no longer lets the ball wander off to the side between touches.
- Experimental branch: at a sprint the human's man no longer plays the ball back through his own body on an about-turn; it rolls on.
- Experimental branch: on a pass back to our keeper control goes to him just before the ball, not at the kick, so the stick still held from the pass no longer walks him into an own goal.
- Experimental branch: defending, the human's man pokes away a ball the carrier has let out of his reach, and LT without the ball is a jockey at a defender's shuffle.
- Experimental branch: receiving with the stick held, the human's first touch takes the ball that way, further with the sprint, dead on the sole.
- Experimental branch: through on goal with the sprint held, the human's man keeps his full pace to the end of the move even with the meter in the red.
- Experimental branch: the keeper comes out and takes a ball an attacker has let run away into his area, and goes across with a ball played across in front of goal instead of standing still.
- Experimental branch: a flick of the right stick plays a touch of his own (aside, ahead or dragged back) and L3 / R3 stop the ball dead.
- Experimental branch: a pass back to our keeper hands him to the player as it is played, so he can be brought out to meet it.
- Experimental branch: nearest and assisted switching give a loose ball to whoever of ours gets there first, and a ball rolling to our keeper with nobody of ours in its way to the keeper.
- Experimental branch: the gamepad's RT and LT are analog: pressed part way, the pace, touch length and sprint cost fall between the run and the sprint (RT) or the run and the sole (LT); the keyboard stays full.
- Experimental branch: the human's sprint button drains the meters about a third slower (still clearly).
- Experimental branch: the ball is its own object; a touch is one impulse when it is in reach and nothing pulls it to his feet or turns it with him; an exposed ball goes to whoever is nearer; a pass or shot waits for the ball to be back at his feet.
- Experimental branch: without the sprint a turn of up to 90° keeps the ball at his feet; with the sprint a sharp turn leaves it rolling on; the computer's carrier runs after his own touch and squares the 2 v 0 for a mate on his way.
- Experimental branch: on the sole the ball stops dead, rolls to the side away from a close opponent, and is dragged sideways or pulled back with the stick.
- Solo-run benchmark (`tests/tactical/soloRun.test.ts`): six input patterns and three player profiles against the computer's shape; baseline recorded in `docs/prompts/X1-advanced-gameplay.md`.
- Experimental branch `experiment/advanced-gameplay` (own worktree, dev port 5174): audit of the glued ball and the plan to replace it with touches (`docs/prompts/X1-advanced-gameplay.md`).
- The human's sprint picks up speed and curves a little less quickly (it was too strong with and without the ball).
- Turning to and fro with the sprint held, the human's ball comes off his feet: the more he turns, the looser it gets, and now and then it gets away (straight on, or without the sprint, as before).
- The human's ball: straight on, one turn or an about-turn he keeps it; turning to and fro or spinning (more so at a sprint) loses it, a defender gets a foot in on a turn, and a long dribble gets easier and easier to win: chances are built with passes.
- The human's sprint is a little faster with the ball further ahead, and easier to win after the first half second; at a sprint a turn of 90° or more loses the ball (it runs on, he may get it back). Straight on, a slight turn or any turn without the sprint keeps it.
- The human sprinting into a man shielding the ball is always a foul.
- Against the human the computer defends tighter, always goal-side and inside (the middle shut): no standing off, no diving at a surfing carrier, no biting on the side-to-side feint, backpedalling instead of turning its back; his teammates are marked closer.
- The nearer its goal, the tighter the computer is on the human's men; on the human carrier there it stands in the line of the shot to block it.
- A keeper sets himself on the angle of a free man a longer pass is going to (the back post, say); in a 2 v 1 he comes out to the carrier only when no defender is between them.
- The human's sprint button tires: ten seconds of the game clock in one go take the shift meter into the red (a little off the overall one); with either meter red it gives no extra pace. Only while the human himself sprints.
- Against a free shooting chance or a breakaway the keeper comes further out (up to 4 m) to block the shot, less on an angle, only when none of his defenders is in the way or can get there in time.
- Yesterday's defending changes against the human switched off (the defender following the pivot in, the last man covering the middle, weaker teams marking looser); the defender dropping off a surfing carrier removed.
- Tournaments from the main menu: men's and women's Euro and World Cup (`src/tournament`). Groups drawn from pots by ranking (or random teams, filled, moved, added, removed), round-robin tables with head-to-head tiebreaks, best third-placed teams, a knockout bracket with a third-place match, top scorers and an award ceremony; saved in localStorage.
- The human plays (or simulates) his own matches; the rest are simulated from the teams' qualities with the tournament's seed. A knockout draw goes to extra time and penalties in a simulated match, to a simulated shoot-out after a played one.
- Official participants and draws only from a git-ignored `src/data/local/tournaments.json` (`tournaments.example.json` shows the format with fictional groups).

- National teams closer together: quality 82-72 (men), 80-70 (women), a smaller passing and finishing edge, and a weaker team marks only a little looser (at most half as much as before). AI v AI: Brazil v Panama 10-7-3, Brazil v Sweden (women) 16-4-0.
- In its own half the computer takes the human on 1 v 1 half as often (he won most of those in front of its goal).
- The human pressing the computer's carrier in its half: his nearest teammate comes to an open spot close by, away from the presser, for the easy ball out (fewer balls lost, fewer goals let in against the test bot).

- Time-outs removed from the game (no T / R3, no HUD button, the computer coach takes none).
- The post rings when the ball is seen reaching it (not a little before) and more quietly.
- Nearest and assisted selection: when their carrier runs at our goal, control goes at once to the man
  who can still stop him (goal-side, nearest his way to goal), not to one level with him or behind.

### Keeper kits and passes back to the keeper

- Goalkeeper kits are chosen per match so each stands out clearly from both teams' kits and from the other keeper (`keeperKits.ts`).
- A pass to the own keeper is always possible, and the keeper comes to meet it, also up in the opponents' half; the second-possession ban applies only in his own half.
- Taking a team-mate's pass again in the own half after releasing it is now an indirect free kick to the opponents ("Back pass!" in the HUD), handled like other free kicks.

### National teams: the top 30 men and top 30 women

- 60 national teams from the futsal world rankings (late 2025; Russia, suspended, left out), ranked in the Quick Match picker; quality 82-71 (men), 80-69 (women) by rank, fictional players from 23 name pools (some borrowed by neighbours).
- Stronger nations pass, finish and read the game better (`NATIONAL_SKILL_KEYS`); a clearly weaker team marks from further off and sags more (`markingQuality.ts`; even teams unchanged). AI v AI, 8 min x 20: Brazil v Panama 15-2-3, Brazil v Finland 9-8-3.

### Last man and the computer's passing against the human

- Outnumbered near goal, the last defender covers the middle instead of following a harmless man out at the far touch line (`LAST_MAN_COVER`).
- A pass into the human team's pivot: the defender on his back follows him in and stays on him instead of dropping off to his zone with his back to the ball (`ON_HIS_BACK`).
- The computer's passes against the human now and then go astray (off line or badly paced; more often for a weaker passer, under pressure, over distance): completion of its played passes 93 % -> about 88 % against the test bot.
- Against the human the computer reads him a little less sharply when weighing a pass: more balls forward, more attacks reaching his goal (3.3 -> 5.7 entries near goal in 6 min against the test bot).
- Against the human the computer's clearance from its own third goes longer and firmer up the wing (it fell short and the chasing human won it in its half): fewer balls lost, more attacks and shots (shots 1.3 -> 3.7 per 6 min against the test bot).
- Its stray passes toned down (capped chance, smaller angle, mostly underhit): far fewer balls out over the touch line; about 91 % against the bot.

### The computer's dribbling, passing and shooting

- A computer carrier keeps the ball closer: a shorter sprint touch, the ball lost beyond 1.3 m (was 1.6) and never more than about 57 degrees round from where he faces (was 80).
- Fewer risky balls from wing to wing (only with the lane wide open), no escape pass shorter than 3 m, and a pressed carrier shields it sideways instead of backing off towards his own goal.
- Fewer hopeless long shots: a shot after a dribble only within 8 m, and the shots from 8.5 m and the set-piece strikes from range are struck firmer.

- Spectator mode: in Quick Match the computer can play both teams (your tactics for the home team);
  the match runs at 1x, 2x or 4x speed from the HUD.

### Ball, keeper and passing realism

- A carried ball stays within touch distance: a firm pass is cushioned by the first touch, a ball more than 1.1 m away is no longer steered and is loose beyond 1.6 m (was 2.3 m); a ball brought round in front of a turning carrier no longer keeps a swing of up to 47 m/s.
- The keeper comes out at an attacker through on goal also with a chaser on his back or out wide, rushes a ball knocked too far ahead, and goes for a ball off his own side rolling over the goal line to keep it in (no corner).
- The computer's passes played behind or across his body are less accurate (up to 4 x the angle error); its lofted free-kick routine ball stays on the floor in a 5 v 4.

### Halls and a living crowd

- The crowd's murmur during play no longer sounds robotic: many mostly breathy voices with natural pitch wobble, intonation and gliding vowels in a longer loop, over a soft walla of the hall.
- Quick Match has a hall to pick: the town hall, a league arena (blue sports floor, tall full stands) or a school gym (bleachers on one side). The spectators sway, get restless as the ball nears a goal and the scoring team's fans jump up after a goal.

### Match analysis

- The Analysis tab fits the screen without a scroll bar (titles and legends on one line, possession as a compact strip).
- An Analysis tab at half-time and full time: every shot on a court map sized by its expected goals (xG) with the xG totals, each team's pass network at the players' average spots, and possession per 5-minute period.

### Replays

- A goal is replayed at half speed (skip with Enter or Esc; can be turned off in the settings). The pause menu replays the last 15 seconds: play / pause, 1x, 1/2x or 1/4x, the match camera again or the court left to right (both from above, no 3D views), a slider and step keys.

### Goal net sound

- The ball in the net now sounds like one: a soft thump into the mesh, the nylon's swish and a short rattle of the hooks, instead of a noise puff.
- The goal cheer no longer starts with a bang: the crowd joins in over about a second and the applause builds up; the "ooh" rises more softly.

### Crowd that sounds like people

- The crowd's murmur, goal cheer and "ooh" are now made of dozens of synthesised voices (pitch, vowels, syllables) with applause and the hall's reverberation, instead of filtered noise.

### Match sounds

- Kicks, touches, bounces, the post, saves, tackles, the net, the referee's whistle and a crowd that murmurs louder as the ball nears a goal, cheers a goal and gasps at a near miss; synthesised in the browser, no sound files. A sound volume setting (Off-100 %).

### Held save pose

- A keeper who catches the ball in a dive no longer leans far sideways: the hips tip less, the upper body comes back upright and both gloves hold the ball. A parried dive is unchanged.

### Tweaks of the built-in rotations

- The rotation editor has a "Built-in rotations" mode: per rotation of the formation, how much deeper and wider its runs end and how much later they start, saved at once and used in matches and in the Lab. Any built-in rotation can be copied as the base of an own rotation.

### Clearer dialogs

- Every dialog groups its controls in titled cards with the help text in view: Quick Match tabs, the pause menu, half-time and full time (statistics, goals and rotations side by side).
- Rotations and set pieces to pick show a check mark when picked; the tactical editor has a view switch, labelled formation and pressing, and the player instruction in its own card.
- The set-piece and rotation editors have column heads (job, start time, moves), numbered steps under the court and a red Delete; the Tactical Lab panel is split into situation, teams, playback and results.

### Own rotations

- Rotation editor in the Tactical Lab: draw your own rotation for a formation, four players with up to three moves each and their timing, the pass that starts it and up to three passes after it. Save up to three per formation, try them in the Lab and pick them for matches in the tactics menu; in a match it starts from its pass, mirrored to the ball side.

### Own set pieces

- Set-piece editor in the Tactical Lab: draw your own corner, kick-in or free-kick routine with four players (three men's start spots, up to three moves each, jobs and timing, and up to three moves of the taker after playing it), save up to three per set piece, try them in the Lab and pick them for matches in the tactics menu.

### Picked rotations and set pieces

- The tactics menu picks up to three rotations of the formation and up to three routines per set piece for matches; none picked: the team varies all of them. Older saved tactics load as before.

### Sharper computer, quicker chips

- Your sprint dribble brings the ball back in front of you after a turn; the computer takes a free run in closer, shoots less from 10 m+ and passes quicker.
- Chips are flatter and quicker (a small one goes just over a leg); keeper throws leave the hand higher and faster.
- The pivot shows down the ball's wing; a pivot changed before a kick-off takes it, so the shape stays normal.
- The shift-stamina test measures the drain in open play (it timed the first reds, which a goal-rich match and an early line change pushed back).

### Fighting for the ball

- A computer player next to a loose ball now goes onto it instead of stopping half a metre short or running beside it.
- With nearest or assisted selection, control goes to your man fighting for the ball (a duel, a race for a loose ball, right on their carrier).

### Physical play

- Racing for a loose ball, the stronger man moves the other off his line; barging into a man's back is a foul.
- Away from the ball a man in a runner's way slows him; stepping into him can be a blocking foul.
- A defender on the back of a carrier pulling away holds him back a little.

### Livelier ball

- A computer carrier plays the ball in touches at a jog too; your own man keeps the close dribble below a sprint.
- With an opponent close by a dribble touch, or a firm pass received under pressure, now and then gets away.
- The computer's passes vary in pace, and an opponent at the edge of his reach often only gets a touch on a firm pass.
- The ball never gets behind the carrier; the computer shoots and passes only with the ball at his feet.
- Aiming a kick-in no longer walks your taker onto the court; the computer kicks the ball out only in its own half.
- A fouled player goes down on hands and knees and keeper saves keep the arms bent: they no longer look oversized.

### Tactical editor and run call

- Call a run (B / U, pad RB): on the ball, the best-placed teammate goes in behind and the next pass is his;
  pressed with a pass, the passer runs on after it. The time-out moved to R3.
- New Editor tab (setup and pause menu): the team shape on the court with and without the ball, three saved tactics.
- Position instructions in the editor: stay back / normal / get forward per outfield position.
- Own attacking shape: drag the players in the editor (per formation, saved with the tactic).
- Pressing fine-tuning in the editor: block height, where the press starts, triggers on or off.

### Flying keeper build-up

- With the flying keeper on the ball in his own half, two players come short for it before the team goes up into the 5 v 4.

### Menus and dialogs

- The title screen, Quick Match setup, pause menu and half-time / full-time screens are fixed-size dialogs with tabs and two columns: their width no longer follows the text and they fit a 1366x768 screen without scrolling.
- The pause menu groups tactics, substitutions, lines, settings and controls into tabs; the actions sit on the left.

### Lines and substitution pairs

- Choose your lines and substitution pairs before the match and in the pause menu (a row per line, a column per pair; two or three lines in use).
- Quick substitutions follow them: a tired player is replaced by his pair, the line change brings on the next line as a whole.

### Lifted balls and runs

- The computer's lifted balls fly lower and quicker; a full chip no longer hangs in the air.
- The human's player cuts out the opponents' lifted ball at body height: a chest-down or a header.
- Off the human's ball carrier, teammates' runs in behind go deeper and last longer.

### Surfing, substitution box, cards

- A human surfing on the sole is chopped down: a foul more often than not, now and then a yellow card.
- Sprinting side to side with the ball, the human meets a defender who reads where he is going instead of
  over-committing; he is stopped more often, sometimes with a foul.
- The quick-substitution box sits small on the left edge instead of over the court.
- A yellow or red card shows as the referee's card held up beside the player's name.

### Power play and pressing the human

- In the 5 v 4 the ball stays on the floor: no lifted balls or chips from the flying keeper.
- The computer goes in tight on a human who turns his back in the attacking half, and wins the ball from one standing still.

### AI coach

- The computer team changes tired players and whole lines, calls time-outs when behind late or after two quick goals against, and presses high when behind / sits deep when ahead late.

### Flying goalkeeper

- Tactics setting: the keeper goes up as a fifth outfield player (off / when behind in the last 5 min / always); 3-2 with the keeper bottom left.
- Teams shoot at an empty net from distance when the keeper is up the court.

### Corner mask and a more direct build-up

- The corner volley (a chip to the middle) is now "mask": a screen on the keeper and a firm low ball to the shooter.
- The AI plays a firm ball into the pivot whenever the lane is open; the pivot sets it back when he has nothing on.
- The AI risks more balls forward and takes its man on 1v1 in the attacking half far more often.
- Longer balls forward. Free kicks in shooting range: a two-man wall and a man on each post; elsewhere the defence drops goal-side.
- In the attacking half the AI spins off a man on its back and plays the ball back only under heavy pressure.
- A substitution with the ball in play: the man going off runs and the opponents press hard at once.
- The 2-minute sending-off now lasts two official minutes, scaled to the half length.
- AI shape: the base follows the ball up, the team uses the full width, no passes under 4 m, the wide man carries up an open line and runs in behind after passing.

### Set-piece routines and run-up

- Two routines each for corners, kick-ins and free kicks, chosen in the tactics menu and in the Tactical Lab.
- Corner defence: the back man of the Y stands off the back post. Penalties and direct free kicks get a run-up.

### Time-outs

- One time-out per team per half (T, gamepad RB or the HUD button), granted at your own restart: play
  stands still for a minute (T resumes earlier), substitutions are made at once and legs recover.
- Fixed: a restart, or the opponents winning the ball, while the whole line was walking off crashed the
  match; a player walking off no longer goes for the ball.

### Aggressive, more direct AI

- Half-time shows the player statistics. The AI pokes the ball off a carrier; shielding still works.
- The last defender stays in a driving carrier's lane to goal; unscreened shots from 8 m+ rarely score.
- Safer AI passes when the human presses at a sprint; the open pivot is found first.
- Substitutions can be ordered and made while the opponents celebrate a goal.
- Local rosters: the bench is filled by position (no keeper in an outfield slot); `primaryPosition` field.

### Player statistics, substitutions with the ball

- Full time: player statistics behind a button (time, goals and assists, passes and pass %, shots, +/-,
  a rating with one decimal), each team best rated first.
- The substitution offer is open whenever your team has the ball, in open play too (the man on the ball
  goes off after his pass); a tired team's free-kick taker holds back 2.5 s so tired players can change.

### Offers at every own ball, keeper up the court

- The substitution offer appears whenever your team has the ball at a stoppage (also kick-offs, free
  kicks, goal clearances and the keeper's hands), always with the whole line; the keeper's seconds run on.
  It stays open until the ball is played (pad: View = suggested, LB = whole line, shown in the panel).
- The shift stamina drains more slowly: red after about 4.5-5 minutes on the shown clock.
- The computer's keeper stands 6-10 m out while his team attacks in the opponents' half and runs back on
  a loss. The shot-power bar shows only while charging.

### Shift stamina

- Players have a shift stamina beside the overall one: it runs out in 3-4 minutes of play on the shown
  clock and comes back quickly on the bench; substitutions are offered when either meter is red.
- The HUD shows both bars (shift on top, green / yellow / red); the panels show shift / overall.

### Substitutions at stoppages

- At the own kick-in or corner the HUD offers the tired players (N) and the whole line (M), also clickable
  and on the gamepad (Back / LB); at a free kick or goal clearance only clearly tired players.
- A tired taker being replaced hands the restart to the nearest team-mate; the restart waits for the
  substitutions, and the four seconds still start only at the ball.

### Stamina (7.6)

- Stamina now drains in open play (a sprint most, a run less; walking and stoppages give some back; endurance
  scales it) and recovers on the bench and at half-time; tired players are up to about 18 % slower.
- The HUD shows the controlled player's stamina; the substitutions panel shows everybody's.

### Bench and flying substitutions (7.5)

- Nine substitutes a team; the pause menu's "Substitutions" panel orders a flying substitution: the player
  walks off to the substitution zone and the substitute comes on there (half-time: at once).
- A sending-off is now completed by a substitute from the bench; the scorer list names the persons.
- Team commands (tactics, settings, substitutions) are now taken at half-time too.

### Fouled players go down

- Slimmer arms, sleeves, hands and keeper gloves; a player's build now widens only his torso and hips (it
  stretched limbs turned sideways or flat in dives and falls).
- After a hard foul (from behind, at speed, or with a card) the fouled player falls forward and gets up again
  (1.8 s, he cannot move or play the ball meanwhile); after a lesser one he stumbles; a light foul neither.

### Stricter tackle fouls

- A tackle's foul chance now counts the tackler's speed, a carrier shielding the ball and repeated tackles on
  the same man (`FOUL`): a full sprint into a shielding carrier is a foul about 88 % of the time (standing
  still 38 %), hacking at him again and again by the second or third tackle (86 %); a won tackle can be a foul.

### Cards and playing a man short (7.4)

- Cautions for a reckless foul from behind or a last man stopping a promising attack; a sending-off for denying
  an obvious goal-scoring opportunity outside the area, or a second caution. Keepers are not booked.
- A sent-off player leaves the court; his team plays short for 2 minutes of playing time or until it concedes.
  HUD: card toasts and a "man short" timer; cards in the match statistics.

### Accumulated fouls, DFKSAF and penalties (7.3)

- Fouls are counted per team and half (HUD, under the scoreboard); from the sixth a direct free kick without a
  wall from the 10 m mark (or the foul spot within 10 m when the goal looks wider from there); a foul in the
  own penalty area is now a penalty. Only the taker and the keeper near the ball, no four-second limit; the
  computer takes a placed shot (about 68 % scored from 6 m, 30 % from 10 m).

### Receivers attack the ball

- With an opponent within 3 m, a receiver (computer or the human's automatic receive) sprints and meets the pass
  up to 1.2 m up its path; a computer receiver also turns and accelerates quicker (`RECEIVE`). Measured
  (pivot's ball to an ala with a man at his side, 320 cases): 122 -> 166 won by the ala.

### A runner can beat the man at his shoulder

- A pass on the human's side (also a computer teammate's pass to him) to a man with a defender at his shoulder or
  in the lane now sometimes reaches him first (`MARKED_PASS` 2 m -> 3 m, lane 1.5 m -> 2 m; was human passes only).
  Measured: pivot's ball to a runner with a beaten man left in the lane 0/20 -> 7-9/20 won by the runner.

### Switching to the defender goal-side, whistle before the walk-off

- Defensive switching no longer stays on a defender the carrier has got past: nearest mode picks the defender
  best placed to stop the ball (a beaten one counts 2.5 m further away); assisted mode also switches then.
- At the end of a half or the match everybody pulls up for the whistle (1.9 s) before jogging off.
- The end of a half or the match is now signalled by the timekeeper's siren (a horn, as in real futsal), not a
  referee's whistle (still a synthesised placeholder, `src/audio/endSignal.ts`).
- Play goes on until the siren: at 0:00 the ball runs on loose instead of jumping to the centre spot, and the
  siren sounds at once (the audio is started ahead of time).

### Closer press, end-of-half whistle and walk-off

- The computer presses the carrier closer and sooner: tight from further out (mid 25 m, low 18 m), standing
  off 1.6 m on the inside further up (was 3 m), sprinting in to 1.8 m. The Lab drill defence is unchanged.
- A placeholder referee's whistle (Web Audio) at the end of a half and of the match; the players then jog off
  at halfway on the bench side, and the break or result screen follows (`BREAK.walkOff`, 4.5 s).

### Defensive switching, keeper facing in a save

- A shot or pass off one of the human team's outfield players (a block) gives him control, in every mode.
- Automatic switching no longer blocks the switch button; nearest mode switches sooner (0.6 m hysteresis,
  0.25 s cooldown, 1 s pause after a manual switch) and goes to the defender nearest an opponent's pass target.
- A keeper keeps his facing until the save pose is over: turning after the ball swung the dive round (it looked
  like a dive the wrong way, towards the near post).
- Camera: on a fast ball (an opponent's long pass) the frame follows the ball and shows where it goes instead of
  trailing behind it to keep a defender left upfield in view.

### Keeper dive size, turning the pivot

- Keeper dive: hands at head height with the elbows bent (was arms straight over the head), so the diving keeper
  is no longer much longer than the players (about 1.8 m wide at full stretch).
- A carrier with a man tight on his back turns slowly with the ball and cannot burst away until he has come
  round (`PLAYER.pinnedTurn`, `pinnedSpeed`); a sole feint turns faster. Their pivot in front of our goal is
  always marked tight on his back; the presser containing him stands 0.65 m goal-side (was 1.05 m).
- Turning into the man on his back exposes the ball: that man reaches it from 1.05 m and wins it four times as
  readily, seldom a foul (`CONTROL.exposedTurn`). A sideways step first, or a sole feint, is not exposed.

### Corner gate, shot charging, pivot marking

- Corner defence: the second gate man stands on the penalty arc (not on an attacker); the attacking deep man
  waits about 11 m out instead of near halfway. Team-mates walk round the taker at a set piece.
- Shot button: a press longer than a tap now charges a driven shot that gets faster and higher with the hold.
- Their pivot 10-18 m from our goal: his marker is mostly tight on his back (0.8 m), at times up to 2.3 m late,
  always goal-side; no fronting or pressing round in front of a back-to-goal pivot near our goal.

### Corners, goal clearances, keeper saves

- Corner defence: a "Y" with the gate on the 5 m line, a man in the middle and one at the back post, keeper at
  the near post; man-to-man once the ball is played. Goal clearance: the starting shape is 0.75 m higher.
- Keeper saves: the pose is there as the ball arrives (not after it), he squares up to the ball, a beaten keeper
  reaches to the side it goes in, and a dive is still shown when he catches it.
- Match summary: the away goals list the scorer first, then the assist (as the home goals do).

### Defence near goal

- Near the own goal defenders no longer swap men: the presser stays on the carrier, and a 2 v 2 with a defender
  right behind the carrier is no longer treated as a 2 v 1 (which sent the man on the ball away).
- Their pivot 10-18 m from goal is followed up by his marker, sometimes tight, sometimes a step late, never far.
- The keeper's save pose can no longer get an invalid side (a missing value would hide the model).

### Gameplay fixes

- Keeper dives no longer flip to the wrong side (the side was read from the ball every frame, so a caught ball in
  front of him mirrored the dive); a dive goes towards where the shot crosses the line (the far post).
- At a free kick or kick-in by the touchline, players keeping 5 m from the ball (also the human taker whose four
  seconds ran out) are no longer pushed off the court.
- Semi-assisted pass with no teammate near the input: played along it at the charged pace with the teammate on
  that line as the receiver (it was a soft ball to nobody that the computer never tried to cut out).
- Chips rebalanced: a tap rises over the head of a nearby opponent, a full press is lower, longer and quicker,
  and the chip is less accurate.

### Fouls and direct free kicks

- Challenges can be fouls: a failed tackle now and then, a ball won in close contact or an even race for
  a loose ball more rarely, all far more often from behind and for a poor tackler. A direct free kick to the fouled team where it
  happened (a goal straight from it counts; the computer shoots from within 12 m). About 3-5 fouls a team
  in an AI match. "Foul!" on the HUD, fouls in the match statistics. Not called in the own penalty area
  until penalties arrive (7.3), nor in a Lab drill.
- Tests: the formation-gap test runs 20 matches instead of 10 (the fouls changed the random stream; limits
  unchanged); a loose-ball race ending in a foul counts as contested.

### Runs on past the human pivot

- When the human pivot keeps the ball, a teammate who has run up beside him does not stop there behind
  his man: he goes on down the line or out to the wing into free space with an open lane from the ball
  (`PIVOT_RUN`). The computer's pivot is unchanged (it lays the ball off at once).

### No own goal by a human keeper just switched to

- A human keeper on the ball near his own goal no longer carries out a direction still held back at it
  (control often switches to him from a defender running back): kicks and throws aimed at his goal
  within 10 m are mirrored to the court, and within 6 m he does not step back with the ball.

### Versioned rules

- New `src/rules/RulesEdition.ts`: the FIFA Futsal Laws of the Game 2025-26 (in force in 2026) as data,
  and the game's rules with their listed deviations (opponents 4 m away, a goal clearance must leave the
  area). Court markings, restart and keeper four-second limits and the official half length read from
  it; behaviour unchanged. `RULES_DESIGN.md` records the edition.

### Milestone 6 closed

- M6 acceptance criteria written in `ROADMAP.md` and the milestone marked done there and in the README;
  the README's tactical AI section names the 26 movement families, the tactics settings, the full-time
  rotation statistics and the back-post tracking.

### Tactical Lab layouts

- The wing clearance, paralela and isolation scenarios are now picked by the normal selection too
  (12/12, 12/12, 11/12 before 0/12): their layouts leave the cross run, pivot and back post without their
  conditions. The paralela starts nearer goal, under the "both wings first" depth. New test for the three.

### Keeper throws and catches

- A goal cannot be scored straight from a keeper's throw at either end (own goal: corner to the
  opponents; their goal: goal clearance to them); a touch by anybody else on the way makes it count.
- A keeper who gathers the ball in his hands turns to face the court, so a quick throw or pass from a
  save no longer goes back towards his own goal. A ball played to his feet is played as before.

### A human sprint that is less dominant

- The human player's top sprint speed is 90 % of the computer's (same attributes), and his close-contact
  steal from a carrier while sprinting faster than 4.5 m/s is half as likely (tackles unchanged). Against
  a bot that always sprints (10 x 3 min): its goals 17 -> 11, the computer's shots 3 -> 20, steals 97 -> 76.

### Back-post tracking

- With the ball out wide near goal, the marker of a man at or running to the far post stays between the
  ball and him (0.9 m ball-side), not goal-side; the Lab drill defence does not. AI vs AI (14 x 6 min):
  balls across received 18 -> 14, back-post shots 12 -> 9, all shots 252 -> 245, goals 32 -> 28.
- The pressing-height test averages 20 matches (was 12): the mid-block's average depth also depends on
  where the opponents keep the ball, which moved the low / mid gap close to its 1.5 m limit. The side-support test averages 10 matches (was
  4; its 4-0 side option fell to 0.37 over the first four, rose 0.45 -> 0.48 over ten others).

### Larger player sizes

- Player size 120 % and 130 % (visual only; default 112 %). Above the default the stride grows with the legs,
  so the feet do not slide; the default and smaller sizes animate as before.
- In the vertical views (seen almost from above, where a taller player hardly shows) these sizes bring the
  camera closer instead (130 %: 1.3 times); a view narrower than the court follows the ball sideways.

### Crisper passes by the human player

- A quick tap arrives at 8.7 m/s (was 7.5), a fully charged pass at 15 (was 14). The computer's passes stay at
  8 m/s: 9 raised AI vs AI shots by 40-80 %, 8.4 by about 20 % (goals unchanged at 8.4).

### Rotation statistics at full time

- The full-time screen shows both teams' rotations: completed / started, shots and goals from them, and the
  four most used moves (individual movements, such as the V-cut, are not counted).

### Tactics change during a match

- The pause menu has your team's formation and pressing height; a change reaches the running match when play
  resumes and is remembered for the next match. The pause menu scrolls when it is taller than the window.

### Goal celebration; a defender is as wide as his legs

- After a goal the whole scoring team, keeper included, gathers by the touch line in the opponents' half,
  celebrates together for 1.5 s and runs back; the kick-off waits for the keeper too (about 10.5 s from goal
  to kick-off, was 5). Setting "Goal celebration" (on by default); off: as before.
- A computer defender touches a passing ball only within 0.34 m of his centre (a leg and the ball), 0.46 m
  with a foot put out to cut it; it was 0.52 m on either side whatever he did. The human player's reach is
  unchanged. Pass completion AI vs AI 89 -> 93 %, shots and goals about the same.

### Recovery runs, a steadier last man, official clock, the whole library for the opponent

- A beaten defender runs to a point between the carrier and the goal (`recoverSpot`) instead of after his
  back; with the way to goal open within 18 m another defender leaves his man and comes across.
- With a defender in his way near goal the carrier plays the free support player (also square or a little
  back).
- Sprinting with the ball 0.84 (+0.06 dribbling) of the speed without it (was 0.9), less extra
  acceleration for the human player on the ball.
- Unless it is a high press the last man keeps near his place (`steadyDefence`, `lastManTop`), men are
  handed over by area, two opponents on a wing draw a second defender, and the diamond is refilled from
  where the players are. With their keeper starting the attack everybody is in his own place.
- Their keeper on the ball is pressed only carefully (one man 4-8 m off him); a back pass to him is a
  cue for a high press only. (The four-second rule itself is unchanged.)
- The 4-0 is flat only in the build-up: with the ball nearer than 22 m its players take the places of the
  3-1 from where they are (`attackShape`), so somebody is ahead of the ball.
- AI vs AI per 36 min (old 24 seeds, new 36 seeds x 6 min): carrier within 16 m with nobody in his way
  3-1 28 -> 13 %, 4-0 38 -> 14 %, 2-2 23 -> 11 % of the time (measured before the 4-0 change); goals 3-1
  9.3 -> 5.5, 4-0 6.3 -> 6.3 (1.5 without the new shape), 2-2 6.8 -> 6.0; shots 53 -> 43, 24 -> 36, 46 -> 40.
- The clock always shows 2 x 20 min, scaled to the chosen real length; goal times too. The goal list
  shows the assist in brackets without the word.
- The computer opponent plays a preset per half (3-1, 4-0 and 2-2 occur), so it uses the whole movement
  library of the Tactical Lab; before it only ever played the default 3-1. A pass by the human player
  starts the rotations too (they used to be dropped when he was the receiver).

### Loose balls, forward play, half-time screen, green marker

- A pass not quite to a player: the teammate who gets there first goes for it (control goes with him),
  the receiver stretches for a ball passing him, and a loose ball two opponents reach together is a
  contest drawn from timing and qualities (`updateLooseBall`, `stretchFor`, `LOOSE_BALL`).
- AI: forward or to a side before back; a pressed carrier's nearest teammates show for the ball
  (`offerSpot`); both-wings patience 10 -> 6 -> 4 s; "man on his back" only when truly back to goal.
- AI vs AI, 40 seeds x 6 min, per 36 min, old -> new: forward passes 3-1 284 -> 354, 4-0 219 -> 296, 2-2
  272 -> 298; passes back 260 -> 263, 310 -> 338, 325 -> 319 (more passes altogether); shots 51 -> 54,
  30 -> 28, 44 -> 47; goals 9.9 -> 10.1, 5.7 -> 6.6, 7.3 -> 8.3; conceded 9.6 -> 8.6, 7.7 -> 9.4, 9.8 -> 9.3;
  pass completion 88-89 % (was 87-89 %).
- Half-time screen (the match waits) and full-time screen list goals, scorers and assists.
- The controlled player's marker is green.

### Runs to the end, marked passes, one man back, marker colour

- Runs up the court are finished: a run whose time ran out goes on while a teammate has the ball, the
  second man goes past the pivot towards the area, a runner goes round the man in his way and ends the
  run where the ball can reach him (`openRunSpot`, `runUnfinished`). Standing still behind a defender
  within 12 m of goal: 3-1 15 -> 5 %, 4-0 9 -> 4 %, 2-2 12 -> 5 % of the samples.
- The human player's pass to a man whose marker (within 2 m) stands in its way: the receiver gets to it
  first in 30 % (was 3 %), else the marker. Marker further away, beside or behind him: unchanged.
- Pohjakasi (3-1): the man on the ball and at most two more attack; the deepest of the others stays in
  the middle about the halfway line (53 -> 88 % of the moments with the ball within 15 m of goal).
- The controlled player's ring, arrow and radar ring are magenta (were amber like the floor).
- AI vs AI, 24 seeds x 6 min, per 36 min, old -> new: 3-1 shots 45 -> 50, goals 6.5 -> 9.5, conceded
  12 -> 9; 4-0 shots 26 -> 28, goals 4.8 -> 5.5, conceded 11.8 -> 8.3; 2-2 shots 39 -> 46, goals 7.3 -> 8.5,
  conceded 10.8 -> 9.3. Pass completion unchanged (88 %). Lab drill unchanged (98.6 % goals).

### Both wings before the ball into depth

- 3-1 and 4-0 rotations: the ball goes to one wing, is carried into the middle and goes to the other
  wing before the pivot, the runner or a way out is looked for (`acrossFirst`). The Lab drill always does
  it. In a match it depends on the situation: not on the break, under pressure, within 15 m of goal or
  after 10 s of possession, and a real chance, a wall pass or a wide-open pivot is taken all the same.
- The free man nearest to the wing still to come holds the width there.
- 4-0 in the Lab: after the second wing the wing lift, the wall pass and the run from behind are shown in
  turn. In a match the best of them is preferred for 2.5 s. The five rotation scenarios last 16 s (was 10).
- Lab drill, 80 attempts each: both wings first 80/80 (3-player circle 77/80); goals 93-100 % per
  rotation, 98.6 % over all moves.
- AI vs AI, 32 seeds x 6 min, per 36 min, old -> new: balls into depth played after both wings 3-1
  31 -> 52 %, 4-0 46 -> 60 %; pass completion 88 -> 88 % in both; shots 3-1 55 -> 46, 4-0 29 -> 28; goals
  8.8 -> 8.4 and 6.6 -> 5.3; conceded 9.8 -> 11.8 and 11.3 -> 10.7.

### Back to goal, pohjakasi for the pivot, ways out of the 4-0

- No 180-degree turns: a carrier facing his own goal with a man on his back plays it back or to a side
  (`setBack`) and a new move starts. Only the pivot may turn. Challenges start only facing the attack.
  Turns with a man on the back per 36 min: 3-1 47 -> 8, 4-0 51 -> 14; challenges not facing the attack
  24 / 32 -> 0.
- Pohjakasi (also from the wing, and the 3-player circle): the man up the middle is played only when
  completely free (nobody within 3 m); the ball goes on from side to side and the ball into the pivot
  comes first. 3-1: balls to a marked runner 24 -> 5, sideways passes 149 -> 177, pivot passes 36 -> 44.
- After a ball into the pivot the passer and the other nearest player run up, one on each side of him;
  the third man stays. Also after the human player's pass. The pivot may square it to them.
- 4-0: new family wing lift (`wingLift`, laitanosto; 26 families) with a Lab scenario: a central man
  runs out to the wing, the ball is lifted over the defence, the far wing goes up. Wall pass and overlap
  weigh more in the 4-0, and the 4-0 Lab demonstrations may end in any of the three.
- AI vs AI, 24 seeds x 6 min per formation, per 36 min, old -> new: 3-1 shots 55 -> 53, goals 12 -> 7,
  conceded 14 -> 9; 4-0 shots 26 -> 27, goals 8 -> 5, conceded 12 -> 11; 2-2 shots 40 -> 42, goals
  8 -> 10, conceded 13 -> 13. (Another 16 seeds: 3-1 goals 13 -> 14, 4-0 6 -> 9.) In matches 85 %
  of the wing lifts stay with the team (41 of 48 over 60 x 6 min; before tuning 33 of 52 over 40): lifted
  higher (apex 3 m), only with nobody in the way of the rising ball or under its drop, and a receiver goes
  to the landing point from the moment a lifted ball is struck (human chips too). Easy side pass on for the 4-0 middle man: 0.50 -> 0.46.
- Lab drill: every move at least 95 % goals, 99 % in total (80 attempts each).

### Back post and 2 v 0: the sure goal

- Back post: the man goes to about 1.4 m from the far post (was 2.8 m off the line), the carrier keeps
  the ball for him while the way across is open, and he waits there for the ball instead of running
  back to meet it. A ball led into his run no longer goes past him over the line. Lab (drill): he is
  1.3 m from the far post when the ball arrives (median of 39, at most 2.05 m).
- Nobody is waited for: with no way open to a teammate the carrier shoots. A 2 v 0 is one only when the
  second man keeps up (otherwise it is a 1 v 0 and he finishes), somebody standing in the line shuts
  the pass in the Lab drill too, the drill's slow-down is gone and shots from up to 9.5 m are allowed
  there. Standing with the ball within 10 m in the drill: 0.97 s -> 0.09 s per attempt; the 1 v 0
  drill is shot by the carrier 40 of 40 times (was 0). The back-post carrier waits only for a man who
  is nearly there, and takes a good sight of goal all the same.
- 2 v 0: the ball is squared for the tap-in whenever it is on; the carrier shoots only when it is not.
  The second man may be up to 4.5 m behind (was 3 m). Lab, match defending: squared 36 -> 40 of 40,
  goals 33 -> 39.
- Lab drill: 2 v 0 is recognised behind the cones, passes are judged without them, and the practice
  keeper leaves the attackers' passes alone. All moves still about 99 % goals.
- AI vs AI over 144 min per formation: unchanged within noise (3-1 shots 57.5 -> 56.8, 4-0 26.5 -> 30.8,
  2-2 37.8 -> 44.0 per 36 min). The ball across stays rare in matches (a defender is usually in its line).

### Milestone 6 — rotation library, second round

- The keeper is the last resort: no circulation passes back to him; with nothing on the carrier
  shields and carries (passes to the own keeper about 50 → 3-7 per 36 min).
- No rotation for its own sake: the carrier carries while he has space, keeps the ball until the run
  of the move has arrived, and the pivot pass keeps its priority; rotation runs go deeper (4-10 m,
  towards the area).
- Shots are aimed from the ball (close-range shots no longer drift onto or past the post); the
  breakaway finish picks the bigger gap beside the keeper.
- Tactical Lab drill defence (default, with demonstration): the moves end in a goal in 99 % of
  attempts (three seed sets of 40 per scenario); every move at least 90 %. Found on the way: the
  practice keeper still walked across with the shot and dived, a teammate in the line deflected the
  shot, and finishes were sometimes struck firm instead of placed.
- Measured AI vs AI (36 min per formation, rotations on): 3-1 turnovers 109 → 97, shots 58 → 72;
  4-0 turnovers 104 → 94, final-third entries 36 → 52; 2-2 shots 33 → 41, turnovers 99 → 110.

### Milestone 6 — rotation and off-ball movement library

- 25 futsal movement families on one framework (FUTSAL_ROTATIONS.md): wing clearance, pohjakasi,
  oito (perhonen), cross run, diagonal and parallel rotations, 3- and 4-player rotations, paralela,
  diagonal run, wall pass, third man, back post, overlap, underlap, pivot layoff, pivot exchange /
  temporary pivot, double cut, V-cut, opposite movement, wide overload, switch of play, pisada,
  isolation, between the lines.
- Moves are chosen by utility against keeping the shape (no rotation when standing still is better),
  read how the defenders actually react (a marker who follows the clearing run opens the wing for the
  next man), reserve the spaces they attack, keep rest defence, cancel on possession loss and never
  move the player you control.
- Rotation settings in Quick Match and the Tactical Lab: a style preset (Classic 3-1, Fluid 4-0,
  Direct, Positional, Combination, Balanced compact) or sliders (frequency, freedom, discipline,
  penetration, passing risk, balance, patience, familiarity) and a priority per movement.
- Tactical Lab: 13 new situations and a demonstration mode; the AI view shows reserved spaces, the
  space a move left free, possible passes, the move's score against keeping the shape, the
  defender's response and how the move ended.
- Measured AI vs AI (36 min per formation, team under test vs the default 3-1): 3-1 pass completion
  0.920 → 0.897, turnovers 95 → 109, shots 55 → 58; 4-0 0.928 → 0.919, turnovers 101 → 104, final-third
  entries 31 → 36; 2-2 0.899 → 0.895, shots 45 → 33. AI time unchanged (≈ 0.27 s per simulated minute).

- HUD: the opponent player on the ball is shown in the bottom right (shirt number, name, role), a
  mirror of the controlled player's card edged in the opponent's colour; it stays up 0.6 s after he
  releases the ball so it does not flicker between touches.
- Camera keeps up with a fast ball: a quick ball up the court (or a long throw/lofted ball) no longer
  runs out of the top of the frame while the damped camera catches up; the view is pushed along with
  the ball and keeps part of its path ahead in view, even with the controlled player deep behind.
- Two on the keeper (2 v 0): the computer's second man runs level and then to the back post; the
  carrier draws the keeper and squares it for the tap-in into the empty net, or finishes himself
  when the keeper covers the pass. About 90 % goals (one-on-one breakaways stay about 55–60 %).

- Men are kept marked: a second man goes to the ball only to trap the carrier against the touch line,
  or near goal (14 m) when the carrier has got past the first defender — other pressing cues tighten
  the press but leave everybody on his man. Two players pressing the carrier: AI vs AI 59 % -> 13 % of
  the time, against the test bot 17 % -> 3 %.
- Pressing stays goal-side: close to the carrier the presser steps in for the ball only from
  goal-side; level with him or beaten, he first gets back between the ball and our goal instead of
  diving in; no sprint over the last metres; a pass is only stepped into with time to spare.
- Back post: out wide near goal with a teammate at the back post the computer plays the quick ball
  across (struck first time), or shoots low across to the far post for him to turn in; the back-post
  man attacks the space a couple of metres off the line (sprinting), also as an option for the human
  player.
- Fewer easy passes over the touch line: the computer plays a teammate in full stride out wide into
  his path (a ball behind him used to roll out), and avoids a man running out of the court. AI vs AI
  passes out 1.6 -> 1.0 per 100.

- Runs in behind are tracked: when a man makes a run at goal (fast towards it, or past his marker
  and still going) his marker goes with him, goal-side and tight, sprinting — his zone, the lane
  screen and keeping the middle no longer hold him back; a defender whose man is running never leaves
  him to help press the ball. Measured AI vs AI: runners in our half with nobody within 2.5 m 59 % ->
  44 % of the time (a quick runner still gets a step on his marker). The pressing height also sets
  how close behind the ball the top of the block sits (a high press closer), so the heights stay
  distinct now that everybody goes with runners.

- Defence keeps its shape: roles in defence are handed out from where the players are (like in
  attack) — after losing the ball the pivot caught on a wing and the ala in the middle swap roles
  instead of running across each other; the deepest player is always the fixo; roles are re-dealt
  at most once a second and only for a clearly better fit (a first version re-dealt them too often
  and the test bot dribbled through: 18 goals in 18 min instead of 8). Our pivot keeps the middle:
  he does not mark a man out wide (an ala or the fixo does), presses a carrier in the middle but not
  out wide, never goes to set a trap on a pressing trigger, and in their build-up stands in the line
  to their pivot as the screen. The fixo slides across to a man goal-side of the ball on the ball
  side. Measured AI vs AI: alas on the wrong side 8 % -> about 4 % of the defending time, the pivot
  pressing out wide 3.5 % -> 1 %.
- The keeper with the ball at his feet and every short pass one the presser can cut out dinks it over
  him; an arced throw goes only to a teammate who gets to where it comes down before an opponent.
- Statistics: saves and shots on target count only shots (a keeper stopping a pass or a chip used
  to count as a save).

- Attack tuned after the defensive changes (AI vs AI goals had fallen to about 4 in 36 min from
  some 75 shots): first-time strikes (lay-offs, back post, set pieces) only with a clear sight of
  goal from 12 m in, placed low close in (22 of them scored none, half were blocked); the normal shot
  needs a clear lane (a shot into a defender is wasted); a breakaway is taken in closer (7.5-6 m),
  placed when a chaser is on his shoulder, and dinked over a keeper who rushes out; shots under
  pressure scatter less (the pressure factor on the aim error 1.5 -> 1.3 at most, also for the human
  player). Measured AI vs AI: about 60 shots and 9-12 goals per 36 min (6-8 m shots: about half go
  in). Against the pressing test bot the AI still scores little.

### Passing: patient build-up

- Better pass completion: easy passes to a side come early (before the pressure), to a free man with
  a clear lane; balls forward in the build-up only when clearly safe; the pivot is found to feet only
  when it is really on (the rotation goes on until then); pressed tight, the ball goes away from the
  presser. AI vs AI: 3-1 pass completion 86 % → 90 %, turnovers −16 %; 4-0 90 % → 92 %, shots
  60 → 98.
- Side players get free in the build-up: they drop a little (level with the ball or just below),
  step away from their marker and open the lane for the easy pass. 4-0: wings 3.7 → 4.0 m from the
  nearest opponent, the pass to a side on 52 % → 59 % of the time, pass completion 94 %.
- No forced passes: the middle man waits for a lane (walking the ball up) instead of driving into the
  block, and a pass under pressure goes only if nobody can step into it and the receiver has room.
  The escape pass no longer goes to a keeper who may not touch it again. 3-1 pass completion 94 %,
  turnovers −17 %.

### Milestone 6 — rotations corrected: continuous off-ball movement

- Rotations are now the formations' continuous off-ball movement, as defined in futsal: the ball goes
  to a side, a man moves up following the pattern, the receiver looks for him or the pivot, and if
  nothing is on the ball goes to a side again and the next cycle starts. 3-1: pohjakasi (the middle
  man passes to a wing and runs up the middle and out to that wing, the wing carries inside) and its
  variation from the wing (a wing passes into the middle and runs up; the ball is switched to the
  other wing). 4-0: perhonen (pass to the wing, run through the centre and back out to that wing, the
  receiver carries inside) and the 4-player rotation.
- Wall pass, overlap, back post and the pivot switch are now combinations (they can come out of a
  rotation); the old pass-and-follow 4-0 move is replaced by perhonen. In the build-up a 3-1 / 4-0
  team keeps rotating (no overlap or 1 v 1 there while the pass to a side is on).
- Measured AI vs AI: a 4-0 team shoots 61 → 97 times in 8 matches (goals 10 → 21); the 3-1 about the
  same (goals 49 → 44) with 12 % more turnovers. Tactical Lab: four rotation situations; the AI view
  shows a runner's path via its first point. Player size is now also in the Camera Lab panel.

### Milestone 6 — stage 4: Tactical Lab and AI view

- Tactical Lab (title screen): nine set situations — breakaway, 2 v 0, 3 v 2 counter, overlap, wall
  pass, pivot rotation, 4-0 rotation, back post, build-up against a high press — played again and
  again. Watch, attack (you have the ball) or defend; change the formation, pressing height and
  rotations, the speed (0.25×–1×); R starts again. Outcomes (goal, saved, out, ball lost, time up) and
  rotations started/completed are counted. Scenarios are headless and used by the tests too.
- AI view (key 7) over the main view: every computer player's state and decision, where he is going,
  who marks whom, the rotation in progress with each player's job, pressing jumps, team phases.
- Found with the Lab and fixed: pivot and 4-0 rotations were blocked by the runner's own marker; wall
  passes were played into a covering man reaching the end of the run first (completion 30 % → 43 %).

### Milestone 6 — stage 3: rotations

- Attacking rotations (`ai/team/rotations.ts`): wall pass (1-2), overlap down the wing, pivot rotation
  (3-1: the pivot comes short, the far ala takes his place), 4-0 rotation (pass out wide and follow
  it on the inside, the far man tucks in) and back-post rotation (back post and front of the area,
  swapping after 1.5 s). Each has a trigger, participants with jobs, a time limit, balance (one man
  always stays behind the ball) and ends completed or cancelled; a 2 s pause between rotations.
- Team tactics have a `rotations` switch (on by default); started/completed counts are kept per team.
- Measured AI vs AI: a 4-0 team shoots 61 → 87 times in 8 matches (goals 10 → 16); 3-1 and 2-2 about
  unchanged in shots and goals, with the movement now coming from the rotations.
- Keeper distribution: an arced throw counts its time in the air (an opponent arriving as it drops
  takes it), and with every throw risky the keeper waits up to 2.5 s for a free man. AI passes cut out
  by the test bot: 15.0 % → 12.7 % (with rotations).

### Milestone 6 — stage 2: pressing triggers

- The defending team waits for a cue and then jumps for about a second and a half: a back pass
  towards their goal (the press goes to the receiver while the ball travels), a carrier who has just
  received facing his own goal, a ball that got away from an opponent, or the carrier by the touch
  line, where two men trap him against it. In the jump the presser goes in tight anywhere, a second
  man comes to trap, the others mark tight. The pressing height decides how far up the court the
  team reacts (a low block only near its own goal, a high press almost anywhere).

- Diamond defence shuts the pass into the pivot while marking: the presser comes at the carrier from
  the side of their pivot (his body blocks the pass); their pivot's marker stays tight on him, a
  little on the ball side, and sprints to stay with him; the other defenders lean off their men into
  the line from the ball to the pivot (the defensive pivot most), but only so far that their man
  stays within reach — and a man ahead of the ball close to it is marked first. When the ball is
  moved across, the line has to be shut again, and then the pass into the pivot can open in the
  middle or out wide. Measured AI vs AI: the lane into a central pivot open 26 % -> 22 % of the
  build-up, into a wide pivot 31 % -> 36 %; fewer goals from the pivot (AI vs AI about 11 -> 5 per
  36 min with similar shot numbers).

- AI on the ball under pressure: two opponents closing in mean the ball goes at once (shielding
  from one left it open to the second); shielding turns the back on everybody close, not just the
  nearest; the deepest player releases it earlier; the keeper is a pass option in the own half under
  moderate pressure whenever the back pass is allowed.
- Defending a pivot with his back to goal: the defender stays about a metre goal-side of him,
  mirroring him, instead of stepping onto the ball (which let him spin off) — a plain turn now runs
  into the defender; a feint one way and a turn the other still often beats him. Measured: plain turn
  past the defender 12/20 -> 0-2/20, with a feint about 15/20.
- Supporting the pivot: with space down a wing, the nearest teammate carries his run on deep there
  (to the edge of the area) while the pivot has the ball, so the pivot can play him in. AI vs AI
  entries into the final third about 45 -> 82 per 18 min.
- The chip is a dink with the toe: slow and high, not much power — a tap just over a leg a couple of
  metres away, a full press up to about 5.5 m high and 11 m long, in the air about two seconds.

- Passing: hold the pass button for power — the pass is always along the floor, a tap soft, a long
  press firm; with two teammates in the same direction a long press picks the one further away.
  Passes are firmer in general (AI too). A teammate takes even a firm ground pass cleanly (up to
  12 m/s); a firm pass that strikes an opponent usually bounces off him instead of sticking.
- The through-pass button is now the chip (see the dink above for its final shape);
  the receiver runs to where it comes down. The charge bar shows the power.
- Keeper distribution in an arc: the AI keeper throws anything beyond a few metres (or a ball an
  opponent could cut out along the floor) as an arced throw over the opponents; the human keeper's
  overarm throws go higher.
- Defending: a second man goes to the ball only in the own half; the pivot follows a dangerous man
  between the ball and the goal out wide (he keeps the middle otherwise).

- Fixes after playtesting: the AI attacks and shoots again. Last round's "bend away from the human
  player from 4.5 m" made carriers turn away instead of going forward (shots against the test bot
  halved); they now bend round an opponent from 3 m and shield only right next to him.
- AI carriers no longer take the ball over the lines: near a touch line or goal line a heading out of
  the court (escaping a presser, a challenge down the line) is turned back along it, a shielding
  carrier faces along the line, and pinned against it he works his way back in. Pinned for two
  seconds he plays a pass away from the presser (or knocks it out for a kick-in) instead of
  shielding until the ball goes over — that used to end with the presser pushing him and the ball
  over his own goal line for a corner.
- The human player's sprint dribble keeps the ball closer: shorter knocks, a change of direction only
  turns the ball, and the ball goes between where he faces and where he runs.

### Milestone 6 — advanced futsal tactics (stage 1)

- Team tactics in the match state: formation (3-1, 4-0, 2-2) and pressing height (low block,
  mid-block, high press). Quick Match lets you choose both for your team (with a short description);
  computer teams play their own style; a `SetTactics` command changes them during a match.
- 4-0 attacks flat with no fixed pivot; 2-2 attacks with two pairs and defends in a box.
- A low block defends round its own area, stands off the carrier and does not follow men out; a high
  press engages everywhere and marks tight.

- Passes to feet go straight to the receiver: aimed from the ball (in front of the passer's feet)
  rather than from his body, and a moving receiver is led by at most a metre (a square pass no longer
  goes 20-30 degrees up the court in front of him).
- Receiving: no more back-pedalling before taking the ball. The meeting point allows for the reach of
  the foot (it used to lie behind him on the ball's path, so receivers ran backwards to it); a
  receiver steps on towards the ball instead of standing and waiting; coming to meet the ball does
  not make the first touch heavier, and a firm pass (up to 8 m/s) is controlled cleanly.
  Measured against the test bot: the human side's passes arriving 76 %, AI vs AI 92 %.

- Passing assistance: the receiver comes to meet a ball played to his feet, so passes are aimed at
  him with only a little lead (the old lead along his run sent passes past him, to an opponent or
  out); the controlled receiver meets the pass automatically even while the passing key is still
  held; the assist prefers an open teammate to one with an opponent on the line; the human player's
  passes are played firmer. Measured against a test bot: the human side's passes arriving 28 % -> 65 %.
- AI carrier against a close opponent (the human above all): bends round him early and shields the
  ball (sole, body between) instead of dribbling into him.
- Restarts: opponents — the human player as well — are walked out of the 4 m circle at kick-ins,
  corners and free kicks and out of the penalty area during the opponents' goal clearance (no more
  kicks blocked from next to the ball, no endless retaken clearances). Normal passes are no longer
  aimed right at the touchline. AI passes reaching the bot's side 46 -> 28 and failed kick-ins
  8/33 -> 0/12 per 24 min; AI vs AI completion 89 % -> 92 %.

- Human control: the controlled player turns and accelerates quicker, stops sooner when the keys are
  released and curves into a new direction keeping his pace (within a realistic sideways
  acceleration: a sprinter curves wider than a jogging player) instead of braking and re-accelerating;
  turning towards where he runs no longer slows him; sprint-dribbling, a change of direction takes the
  ball along at once. The AI's estimate of how quickly the human can cut out a pass was updated to
  match.
- Defending alas keep their side: they mark a man in their own zone and no longer swap men or run
  across the court after one (at most 2 m over the middle).
- AI attack: the vertical ball into the pivot is played whenever the lane to his feet is open (a
  marker behind him does not stop it); then the nearest teammate comes to a lay-off spot behind him on
  the inside and the next one attacks the far post; the pivot lays it off to a teammate with a better
  shot, who strikes it first time.
- Build-up: when the deepest player has the ball and turns to one side, the ala on that side drops
  level with him out wide, offering an easy square pass.
- Clearances from the own third are never kicked straight into the presser in front, and go to the
  wing the human player cannot reach.

- Defending: the pivot keeps the middle closed and stays with his man (he no longer runs from side
  to side after the ball); the alas press the carrier. Only a carrier with his back to the goal he
  attacks is pressed by the pivot, from the side he faces (closing the pass back). A second man goes
  to the ball only in the own end, also in a counter-attack.
- Goalkeeper: never turns his back to the court for a ball behind him (after conceding he faces the
  court); a placed shot straight at him is held instead of always pushed away; a more compact side
  dive (knees bent, arms bent, no stretched-out figure); keepers are generated about 3 cm shorter and
  get only half of the player size enlargement, so they no longer look too big for the 2 m goal.
- Kick-off: the human taker cannot walk away from the ball before the kick (the direction keys aim).
- Kick-ins and corners: the AI does not play a ball the human player (or another opponent) could cut
  out while there is time; the routine runners must also be safe. Late on the aim is frozen so the
  taker is lined up behind the ball.
- Four-second count on screen for both teams: kick-ins, corners, free kicks and a keeper with the
  ball in his own half (goal clearances); one dot fills per second.
- Alas start deeper in build-up: at kick-offs, at goal clearances (2.5 m deeper than the attacking
  shape) and when their keeper has the ball in open play (2 m for a human keeper's team).

- Goal clearances follow the rule: the keeper's throw must leave the penalty area before anybody
  touches it, otherwise the clearance is retaken (HUD message). Players not under human control —
  opponents and teammates alike — leave the area for the clearance and stay out until the ball is
  out of it; blocking the keeper's distribution inside the area is no longer possible.
- AI against a human player: the AI now rates the human-controlled player as quicker to react, turn
  and accelerate when judging whether he can cut out a pass; a last-resort pass he could intercept is
  no longer played (the carrier shields and carries instead); the carrier releases the ball while the
  safe option is still open when a presser is closing in; keeper throws only go to teammates who
  cannot be cut off. Measured against a pressing test bot: passes cut out 82 -> about 50 per 18 min.
- AI shooting: the shooting band starts closer (8-10.5 m by finishing; placed shots up to 8.5 m).
- AI attacking against a human: breakaways no longer finish from 10-11 m as soon as a chaser closes
  in; the carrier goes on to about 8 m, squares the ball to a teammate free closer in when the keeper
  rushes out, and strikes firmer from further out. Pass and move: after a forward or square pass the
  passer runs into space for the return. A blocked carrier turns away from the presser instead of
  into him; screened long shots are tried more often. In the own third under pressure the ball is
  cleared long up the wing, and the keeper no longer throws short to a teammate about to be pressed.
  Measured against the pressing test bot (6 x 3 min): AI goals 1 -> 3, bot goals 16 -> 4-6, AI
  entries into the final third 12 -> 23; AI vs AI goals rose as well.
- Pressing: close to the carrier the presser keeps pace with him (jockeying only while the carrier is
  nearly still) and sprints when he does.

### Milestone 5 — tactical AI foundation

- The AI is split into layers (team: defending, attacking, phases, roles; player: carrier, goalkeeper,
  off-ball; passing, movement, restarts, spatial). The split itself changed no behaviour (identical
  seeded fingerprint before and after).
- Team phases: attack, counter-attack window after winning the ball (runs in behind start at once with
  less cover), defence, transition to defence, set piece, dead ball.
- Pitch control: the court is divided into 2 m cells and each is owned by the team that reaches it
  first; supporting players move into space their team owns.
- Time-to-reach now includes turning (a player facing away is slower to get there); used by pressing,
  interceptions, the keeper and pass safety.
- Dynamic roles in attack: after runs and rotations players fill the shape from where they are instead
  of running back to their nominal positions.
- Utility decisions for the ball carrier: every option is scored; a teammate free in front of goal
  with a clearly better chance gets the square ball instead of a poor shot.
- Markers sprint after a man who gets away from them and follow a man between the ball and goal
  further out of their zone.
- AI overlay on the radar (key 7): pitch control tinted in the team colours and both teams' phases.
- Measured AI vs AI (12 x 3 min): 91 % pass completion, 91 shots, 9 goals.

- Goalkeeper narrows the angle: when an opponent has a free shooting chance inside 13 m (unpressed,
  nobody in the way) the keeper comes off his line — about 2 m from 8 m out, at most 2.8 m and never
  closer than 2.6 m to the shooter, walking rather than rushing. A keeper who had narrowed the angle
  when the shot was struck gets a modest save bonus. He is no wall: measured from 8 m with the keeper
  set, placed shots score about 60 % (was 77 %) and harder shots about 40 % (was 47 %).

- 2 v 1 defending: the last defender no longer rushes the carrier. Further out he covers the passing
  lane to the second attacker; from about 16 m in he moves closer to the carrier the nearer they get,
  goal-side of him about 3-4 m outside the arc. At the arc (or a couple of metres before it) he takes
  the second attacker and the goalkeeper comes out to the edge of the area to block the shot. A
  teammate chasing from behind may still press the carrier.

- Goalkeeper dive: the arms no longer look over-long. When the keeper caught the ball in a dive, the
  arms tried to reach a ball at standing height from the tipped body and stretched out fully; now the
  arms keep the dive pose (elbows bent, gloves just past the head) and the caught ball is drawn between
  the gloves until he gets up.

- National teams: men's (Finland, Spain, Portugal, Brazil, Argentina, Morocco, Iran, Kazakhstan) and
  women's (Finland, Spain, Portugal, Brazil, Argentina, Italy), grouped in the Quick Match team picker
  with clubs; picking a team from another group moves the opponent into the same group. Country names
  (Finnish names in the Finnish UI) and plain national colours only — no federation crests — and
  fictional players generated from per-nation name pools (women's squads with their own heights and
  mostly long hair).
- Local rosters for private play: JSON files in `src/data/local/` (git-ignored; only a fictional
  example is committed) can give any team real names, shirt numbers and positions. They are read by the
  dev server only, so a production build never contains them (unless `VITE_LOCAL_ROSTERS=1`). The
  setup screen notes when local rosters are loaded. See `src/data/local/README.md`.

- Shots from the side: the keeper now positions on the bisector of the angle (covering his near post
  on angled balls), and a shot from the side struck outside the penalty-area arc is saved almost
  always — except a ball into the near top corner. Measured from just outside the arc: low and mid
  near-post shots 2/60 goals (was 30/60), near top corner 9/30 goals.
- The AI no longer plays loose passes through the middle: before passing it checks whether an
  opponent can get to the ball's path first (circulation passes strictly, forward passes with a little
  more risk). Measured AI vs AI: 91 % of passes arrive (was 80 %), 7 % are intercepted (was 19 %).
  Fewer giveaways also mean fewer counter-attacks: about 39 shots and 5 goals per 18 minutes.

- Goal clearances: the alas start a metre deeper, giving the keeper an easier angle out to the wing.
- Faster transition to defence: when the ball is lost the whole team switches to defending at once
  (no waiting for the next decision) and sprints back into shape for 1.6 s. Measured AI vs AI: a team
  caught out of shape gets three players back between ball and goal in 1.65 s instead of 1.9 s.

- Your player answers the stick faster: the human-controlled player turns 1.7x and accelerates 1.25x
  quicker than the AI players.
- No more strange sideways or backwards runs: AI players watch the ball only while positioning or near
  the play, and anyone running hard away from what he watches turns and runs. Measured AI vs AI: fast
  running more than 60 degrees off the facing fell from 49 % to 11 % of the time (short side-steps).
- Animation follows the direction of travel: backwards movement plays the stride in reverse
  (backpedal), sideways movement becomes side-steps instead of legs running on the spot.
- Goalkeeper saves: a standing save — knees bent, a short step and both hands pushing the ball wide,
  body upright. A dive only when the keeper was caught off-centre (at the near post or further out
  wide) when the shot was struck and it goes accurately to the far post; from the middle he never dives
  (about a fifth of saves in AI vs AI). The dive pose has natural proportions: the body tips about 55
  degrees, arms reach past the head with bent elbows, knees bent (no over-long stretched figure).
- Runs in behind: when a teammate holds the ball up (e.g. the pivot) and the wing ahead is empty, an
  ala sprints forward down the wing; the carrier plays a through ball into real space. One runner at a
  time, two players always stay behind the ball.
- Back post: with the ball on a wing near goal one attacker takes the far post; after a shot the best
  placed attacker follows up at the far post for a rebound or tap-in (struck first time).
- Supporting players look more for forward options.
- After a goal both teams hurry back to their kick-off positions; the kick-off is ready about 4 s after
  the goal (was up to 6 s while players strolled back from the other half).

### Milestone 4 — camera and visual identity

- Horizontal cameras: Horizontal Tactical (broadcast-style side view that follows the play) and
  Horizontal Full Court. Your team attacks to the right; controls stay screen-relative.
- Camera Lab: tune your own camera while playing (key 6 or the pause menu) — view orientation, fixed
  or tracking, elevation, visible length, look-ahead, attack bias, smoothing, dead zone, side margin.
  Remembered between sessions.
- Radar / minimap in the top right corner with the camera window; oriented like the main view.
  Can be switched off in the settings.
- Settings: camera choice, radar on/off and graphics quality (low / medium / high, applied when a
  match starts; the `?gfx=` URL parameter still overrides).
- Hall: stepped stands with home and away seat rows, aisles with stairs and front rails, stands
  behind both goals, substitutes in bibs on the benches, a timekeepers' table at halfway; the
  advertising board slogans no longer overlap.
- Fixed: Esc did not close the pause menu (and key 6 the Camera Lab) while a setting or slider had
  the keyboard focus.

- Dribbling: the ball stays closer to the feet (about 0.35–0.5 m at running pace; at a sprint it is
  touched 0.45–0.75 m ahead instead of up to about 1.2 m).
- 2 v 1 near our goal: the only outfield defender goal-side of the carrier (typically the fixo) steps
  out to the ball and leaves his man.
- Measured press: far from our goal (more than 22 m) the presser stands off about 3 m on the inside,
  closing the way through the middle, instead of diving in high up the court. The defensive pivot sits
  further off the ball and centrally.
- Markers stand on the inside (middle) shoulder of their man, goal-side.
- Measured AI vs AI (6 x 3 min): the middle between ball and goal is covered 87 % of the time (was
  81 %), 84 % pass completion, 85 shots, 7 goals (was 119 shots, 16 goals).

- Supporting players get free and offer passes: they look for a spot in rings round their shape
  position (and a run towards the ball) that is open for a pass, away from their marker, at a good
  passing distance and not crowding a teammate, and they sprint there. Measured AI vs AI: the carrier
  has on average 1.05 free options instead of 0.82 (none 34 % of the time instead of 44 %), 80 % pass
  completion.
- Kick-ins and corners: opponents keep 4 m from the ball (was 5 m).
- Kick-in and corner routine with movement: the short man starts a few metres off and comes towards
  the ball (behind it, to shoot first time), the pivot comes out from the back post to the front of
  the area, and the deep man leaves halfway to show for a pass back. The taker plays the most open of
  them (preferring the short man and the pivot, who strike it first time if in range).

- Fixed: in front of goal a defender could mark the pivot from the wrong side (pivot between him and
  the keeper). Markers now go round their man to get goal-side, a man within 9 m of goal is followed
  outside the zone, and the fixo does not leave a man in front of goal to press the ball.
- The attacking pivot no longer stays in the middle: every few seconds he moves between the middle,
  the ball-side wing and the far post/wing.
- Help defence: when a carrier gets past the first defender (usually the pivot) anywhere in our half,
  an ala comes across, or the fixo if no opponent is near him.
- Counter-attacks: a team that loses the ball with at most one player goal-side of it sprints back to
  its men; a goal-side defender engages the carrier and the cover defender may step out anywhere. It
  returns to the normal diamond after a back pass, a dead ball or once three players are goal-side.
- Pressing roles no longer flicker between two players (the current presser keeps the job unless
  someone is clearly faster).
- Measured AI vs AI (6 x 3 min): 78 % pass completion, 85 shots, 12 goals.

- Defending reworked: the defending team plays a high, compact diamond (pivot on top just goal-side
  of the ball, alas either side, fixo at the bottom, about 4.4 m between the lines) that moves with
  the ball. Every defender outside the press marks one opponent (one-to-one, the opponent nearest his
  place in the diamond), goal-side and tighter near goal and near the ball; a man far from the ball is
  marked loosely from the middle (help side). The fixo leaves the middle least.
- Cover defender: when a carrier gets past his defender within 20 m of goal (or nobody is goal-side of
  him), the next defender comes across to close him down.
- Kick-in and corner routine: an easy pass back to a player behind the ball who shoots first time,
  one player attacks the back post and the fourth stays as cover at halfway. The routine pass is
  played firmly; the taker always kicks in time (no four-second violations). Defenders mark at kick-ins
  and corners.
- Shots hitting an outfield defender now rebound off him (block) instead of being controlled; only a
  weak shot can be stopped.
- Passes are crisper (arrive at 6.5 m/s instead of 5); attackers move away from their markers to get
  free. AI dribble challenges are a little rarer and harder (measured 12/18 beaten).
- Measured AI vs AI (3 x 3 min): 79 % pass completion, 39 shots, 8 goals.

### Milestone 3 — gameplay physics and controls

- Touch-based dribbling: at a sprint the ball is knocked ahead, rolls a little slower than the runner
  and is touched again when he catches it up; worse dribblers knock it further. A ball away from the
  feet is three times easier to win. Normal running keeps it close.
- Shielding: hold sole control (Space) without a direction and the player turns his back to the
  nearest opponent; a shielded ball is much harder to steal (stronger players shield better). AI
  carriers under close pressure shield too.
- First touch: fast balls are sometimes controlled with a heavy touch that bounces a few metres away.
- AI defenders read opponents' passes and step into the path when they can get there first.
- Passing assistance setting: assisted (default), semi-assisted (only a teammate close to your
  direction, slightly less accurate) and manual (exactly your direction; hold the pass button for
  power, tap = short pass).
- Difficulty (Quick Match): easy / normal / hard changes the computer opponent's attributes, how often
  it decides and how quickly it reads passes. AI vs AI is unaffected.
- Gamepad: Start opens and closes the pause menu; in menus the D-pad or stick moves the focus,
  left/right changes a setting, A selects, B goes back.
- Keyboard controls can be rebound in the settings (one key never does two things; reset to defaults).
- Goalkeeper four-second rule: holding the ball longer than 4 s in the own half now gives the
  opponents an indirect free kick (on the penalty-area line if inside the area) instead of the AI
  taking over. A goal straight from an indirect free kick does not count.
- A pressing defender close to the carrier steps in with a speed based on tackling and agility.

- AI takes defenders on 1v1 (wing: cut inside or down the line; middle: past the side away from the
  defender); the last man never does. Better dribblers try it more often.
- AI plays forward: a pass to a teammate clearly ahead with an open lane is preferred once the carry
  stalls; only otherwise is the ball circulated back or across.
- A pressing defender close to the carrier now tracks the ball every tick instead of a static spot.

- AI breakaways: a computer player through on goal with no defender between him and the keeper now
  takes the ball in close and finishes with a low shot into the far or near corner instead of
  shooting from distance or passing. Measured: 23/40 goals, the rest saved (5 caught).
- The AI shoots from closer in (9.5–12.5 m instead of 11–15 m) and long-range attempts are rare.
- Fixed: the extra difficulty of a placed corner shot for the keeper was applied after the save roll
  and had no effect; the further he has to stretch, the less likely the save.

- Human keeper holding the ball walks with it inside his penalty area again (after saves and at goal
  clearances); only while a throw is being charged do the direction keys just aim.
- Goal clearance: the keeper gathers the ball facing the court with the ball in his hands in front
  of him (he used to keep facing his own goal after walking back to the ball).

- Keeper with the ball at his feet (back pass): the nearest opponent now goes straight for the ball
  and can win it.
- Saves end in the hands: the keeper catches more shots, and the rebound of his own parry or a ball
  deflected off a teammate may be picked up with the hands; only a teammate's deliberate kick forbids
  them. He then distributes with a throw, which opponents cannot challenge.
- Fixed: a shot could reach the keeper's hands through an ordinary first touch, bypassing the save
  rules (so even placed shots were held); shots straight at the keeper now always get a save attempt.
- Fixed: players could get stuck walking into a goal net (a corner taker inside the goal stalled the
  match). Players now route out through the goal mouth or round the goal.
- Keeper throws: bigger arc (vertical launch 2.6–8.8 m/s).

- Restarts are aimed: at kick-offs, kick-ins and corners the taker always stands behind the ball
  along the aim direction, so the ball stays in front of him. Aiming with the direction keys walks him
  round the ball (it stays on the line or the centre spot) and he faces the aim. Kick-ins and corners
  can only be aimed into the court; the kick-off can go any way. AI takers line up towards their
  receiver and play the ball that way.

- Kick-ins and corners: the taker stands behind the ball, just outside the court, with the ball in
  front of him on the line, and faces into the court (diagonally at corners).
- Goals are solid for players: posts, side nets and the back net stop players and keepers from
  either side; the open goal mouth can still be entered from the court.

- Shooting reworked: a quick tap of the shoot button is a fast, low, placed shot into the near or far
  corner that the keeper cannot hold (at best he parries it). Holding the button adds speed and
  height; the heavy futsal ball rises slowly at first and a full charge (0.75 s) lifts it over the
  bar. The keeper leaves shots that are clearly going over or wide.
- Keeper throws: a short press bowls the ball along the floor, a longer press throws it overarm with a
  clearly higher arc than a shot. With the ball at his feet the keeper shoots and passes like an
  outfield player.

- The keeper comes to meet a teammate's pass (running to the earliest point on the ball's path he
  can reach, sprinting if an opponent could get there first, never past halfway) instead of freezing
  on his line.

- Long-range shots and screening ("maski"): shots from 10 m or more, or from a tight angle on the wing,
  are judged at the moment of the shot. With a clear view the keeper saves almost all of them and
  catches most (measured: 0/30 goals from 12 m and 11.5 m, 1/30 from the wing). A player standing in
  the keeper's line of sight hides the shot: the keeper reacts later and the save chance drops
  (measured: about 11/30 goals from the same spots). Close-range shots are unchanged.

- Goalkeeper saves: the keeper catches manageable shots in his area (then holds the ball in his
  hands) or steers the ball away: parries and body blocks now send it wide to the nearer side and
  away from goal (often out for a corner) instead of back into the danger zone. No catching outside
  the penalty area.
- After a catch the AI keeper uses the same controlled throw as for goal clearances (bowled when
  short, overarm when long, aimed at where the receiver will be).
- Back pass: the keeper plays it with his feet like an outfield player (the human controls him and
  passes normally), with the keeper rules: no hands from a teammate's pass, four seconds on the ball
  in the own half (hands or feet), and no second touch in the own half after releasing the ball until
  an opponent has touched it (teammates and assisted passing do not pass back to him meanwhile).

- Goal nets now visibly give: an impact kicks a damped spring (harder shot, bigger bulge, up to
  0.5 m over about 1 m), the net swings back, and the ball is carried out with the net. Previously
  the bulge was only about 1 cm because the ball stops just in front of the net.
- New run cycle: keyframed walk/run gait with smooth spline interpolation, foot contact, push-off,
  a short heel lift and a knee drive forward, a vertical bounce twice per stride, hip/shoulder
  counter-rotation and arms swinging with the opposite leg. The foot no longer trails far behind the
  hip seen from above (it read as skiing). Animation speed is filtered so the gait does not twitch.

- Goal nets rebuilt as a fine white line mesh (12 cm squares) on the back, roof and sides, visible at
  any camera distance; the net bulges where the ball presses into it. The net now swallows the ball:
  a hard shot no longer bounces back out of the goal onto the court.
- Proportions verified and tested: court 40 x 20 m, goals 3 x 2 m (1 m deep), player model 1.79 m
  with hip height at half the body height. New setting "Player size": 100 % (true size), 106 %,
  or 112 % (default, easier to read from the high camera).

- Running animation: the thigh swings further forward than back and the knee folds the lower leg up
  during the recovery swing, so legs no longer trail behind straight and look too long.
- Goalkeeper: the ball is held at chest height with both hands placed on either side of it (two-bone
  arm IK) after catches and when gathering for a goal clearance; throws use an arm-throw animation
  instead of a kick.

### Milestone 2 — complete basic arcade match

- Quick Match setup screen: your team and opponent, half length (2/3/5/10/20 min), effective or
  running clock; choices are remembered and Enter starts the match.
- Match clock counts down; effective time stops whenever the ball is dead. Two halves with a
  half-time break: teams switch ends and the team that did not kick off the first half kicks off the
  second. By default the view rotates at half-time so your team keeps attacking up the screen
  (setting: "Keep my team attacking up the screen after half-time").
- Full time: result screen with shots, shots on target, possession, passes, saves, corners and
  kick-ins; rematch, new quick match or main menu.
- Team statistics are derived from the simulation's event stream.

- Controllable goalkeeper throw: when your keeper holds the ball in the hands you control him. Aim
  with the direction keys and hold Z (or X/C) for power, release to throw: soft throws are bowled
  along the floor, hard ones are thrown overarm through the air. An aim arrow on the floor grows with
  the power, the HUD shows the power bar and a 4-second countdown (after that the AI throws). The
  teammate on the line of the throw becomes the receiver and you take control of them. With the ball
  at his feet (back pass) your keeper plays like an outfield player.
- Fixed: holding the shoot key after a full-power shot started charging another shot.

- Ball out of play is no longer teleported: it keeps its trajectory off the court, bounces off the
  advertising boards (or flies over them to the hall wall) and is placed on the restart spot once it
  has slowed down. On a goal clearance the keeper fetches the returning ball if it rolls back into the
  area. While the ball is out the camera follows it and frames the end of the hall.
- Goalkeeper hands: a ball gathered from the opponents in the own penalty area (saves included) is
  held in the hands and cannot be challenged; distribution releases it. A back pass from a teammate is
  played with the feet and can be won by a pressing opponent, like an outfield player. Outside the
  area the keeper never uses the hands. Nobody presses a keeper holding the ball.

- Kick-off: play starts only when every player is in their own half and the defending team is
  outside the centre circle; nobody can cross the halfway line while the kick-off is pending, and a
  human player left out of position is walked back.
- Goalkeepers: a failed save no longer lets the ball pass through the keeper's body; saves are timed
  at closest approach; long shots give the keeper more reaction time (no goals from the own half in
  tests); shot reaction delay, keeper speed cap and dive reach make close-range finishing fair.
- AI is more direct: a forward pass to a teammate free in a scoring position is played at once,
  otherwise the ball is carried into space or circulated to a safe teammate. The AI's shooting lane
  no longer counts the goalkeeper as a blocker (it rarely shot before).
- Player model: shorter legs (hip height 0.88 m) and a slightly longer torso.

- Defending: the controlled player now defaults to the outfield player nearest the ball. New
  setting "Player selection when defending" (nearest / assisted / manual), persisted locally.
- Kick-ins, corners and kick-offs can no longer be dribbled: the ball must be kicked; no double
  touch; four-second rule for kick-ins and corners.
- Fixed: very quick key taps could be lost between input samples.

## 0.1.0 — Milestone 0 + 1 (2026-11-24)

- Project foundation: Vite, React 19, strict TypeScript 7, Three.js, Zustand, Vitest, Playwright,
  Oxlint, Prettier, pinned dependencies.
- Deterministic 60 Hz match simulation with seeded RNG, typed commands/events and interpolated
  rendering snapshots.
- Ball physics with substepped collisions (posts, crossbar, nets, players), low-bounce futsal ball.
- Player movement physics, dribbling spring, sole control, first touch, steals and tackles.
- Assisted passing with lead prediction, through passes, tap/hold shooting with seeded error,
  one-touch input buffering.
- Basic AI with anti-ball-chasing, goalkeepers, restarts (kick-off, kick-in, corner, goal clearance).
- Vertical Smart 78° orthographic camera and three further vertical presets.
- Procedural semi-realistic players with procedural animation; procedural parquet court and
  Finnish Classic Hall.
- HUD, pause menu, Finnish/English localisation.
- 48 unit/integration tests and 2 browser smoke tests.
