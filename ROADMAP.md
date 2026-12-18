# Roadmap

| #   | Milestone                                                                                                                                                | Status  |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| 0   | Project foundation (Vite, strict TS, Three.js, React, Zustand, Vitest, lint, docs, RNG, vectors)                                                         | ✅ Done |
| 1   | Playable 3D prototype (court, goals, procedural players, ball physics, 78° camera, keyboard, pass, shoot, goals, animations)                             | ✅ Done |
| 2   | Complete basic arcade match (match clock + halves, full restarts, match end, Quick Match menu with team/length choice)                                   | ✅ Done |
| 3   | Gameplay physics and controls polish (touch-based dribbling, shielding, interceptions, gamepad completeness, assistance levels)                          | ✅ Done |
| 4   | Camera and visual identity (all presets incl. horizontal, Camera Lab, radar, graphics settings UI, polished hall)                                        | ✅ Done |
| 5   | Tactical AI foundation (utility AI, phases, spatial grid, time-to-reach model, role assignment, coverage)                                                | ✅ Done |
| 6   | Advanced futsal tactics (formations, rotation library of 25 movement families, pivot play, back post, pressing triggers, Tactical Lab, AI debug overlay) | ✅ Done |
| 7   | Rules and tactical editor (versioned rules engine, fouls, cards, substitutions, stamina, timeouts, flying GK, AI coach)                                  |         |
| 8   | Presentation and analysis (arenas, audio, crowd, replays, statistics, analysis, coach/spectator/training modes)                                          |         |
| 9   | Career mode (clubs, players, competitions, saves, transfers, training, finances, multi-season)                                                           |         |
| 10  | Release preparation (performance, compatibility, accessibility, localisation review, offline, deployment)                                                |         |

## Acceptance criteria used so far

- **M0**: dev server starts, type checking passes, tests run, production build succeeds — met.
- **M1**: user can move, pass, shoot and score in the browser; prototype feels responsive — met
  (automated: `tests/integration/simulation.test.ts`, `tests/browser/smoke.spec.ts`; manual check in
  Chromium).
- **M2**: a complete match can be played against AI — met: Quick Match setup (teams, half length,
  clock mode), two halves with half-time and ends switch, full time with a result and statistics
  screen, rematch (automated: `tests/integration/matchClock.test.ts`, browser test "quick match setup,
  half-time and the full-time result screen").

- **M3**: touch-based sprint dribbling, shielding, heavy first touches and AI pass interceptions;
  passing assistance levels (assisted / semi / manual with charged power); difficulty levels that
  change the computer opponent's decision and execution quality; gamepad Start/B and menu navigation;
  rebindable keyboard controls; keeper four-second rule with an indirect free kick — met (automated:
  `tests/unit/dribbling.test.ts`, `passAssist.test.ts`, `bindings.test.ts`,
  `tests/tactical/difficulty.test.ts`, `keeperThrow.test.ts`, browser tests "gamepad…" and
  "settings…").

- **M4**: horizontal camera presets (tactical side view and full court), the playable Camera Lab
  (custom camera tuned live while playing, persisted), radar/minimap oriented like the main view with
  the camera window, graphics quality and camera choice in the settings, a polished hall (stepped
  stands with seat rows and aisles, end stands, substitutes and timekeepers' table, readable boards)
  — met (automated: `tests/unit/camera.test.ts`, browser test "camera and visuals…").

- **M5**: AI split into layers (team defending / attacking / phases / roles, player carrier /
  goalkeeper / off-ball, passing, movement, restarts, spatial) with an identical behaviour fingerprint;
  explicit team phases with a counter-attack window; pitch-control spatial grid; time-to-reach model
  with turning shared by all AI; dynamic role assignment in attack; utility-scored carrier decisions;
  AI debug overlay on the radar (key 7) — met (automated: `tests/tactical/aiFoundation.test.ts`).

- **M6**: formations 3-1 / 4-0 / 2-2 with their own attacking and defending shapes; pressing height
  (low block, mid-block, high press) and pressing triggers; a rotation library of 26 movement families
  (formation rotations, combinations, individual moves) chosen by context, deterministic, mirrored for
  both sides and directions, cancelled on a lost ball and never moving the human player; tactics and
  rotation settings (frequency, priorities, freedom), also changed from the pause menu during a match;
  pivot play and back-post runs, and a defence that tracks the back-post man; Tactical Lab scenarios
  for the moves (drill moves end in a goal at least nine times in ten; wing clearance, paralela and
  isolation also picked by the normal selection); rotation statistics on the full-time screen; the AI
  view shows intentions, marking and rotations — met (automated: `tests/tactical/rotationLibrary.test.ts`,
  `rotations.test.ts`, `tactics.test.ts`, `pressTriggers.test.ts`, `backPostTracking.test.ts`,
  `tacticalLab.test.ts`, `tests/unit/rotationSummary.test.ts`, browser tests "formation and pressing
  changed in the pause menu…" and "Tactical Lab…").

- **M10a** (Desktop Edition, the first part of M10, done ahead of M8 / M9 at the user's request): the
  same game as an installable, offline Windows 11 x64 program (Electron) beside the browser edition;
  NSIS installer and portable exe install, start offline (no request outside `app://game`) and play a
  quick match as in the browser; settings, tactic slots and the running tournament persist across
  restarts in the user data folder and survive a corrupted settings file through the backups; export /
  import of that data works in both editions; window state, fullscreen, Quit, edition and version in
  the menu; the security baseline is in place and documented (`docs/DESKTOP_SECURITY.md`); a build
  check keeps the git-ignored real rosters out of published builds; the browser edition, all tests and
  the deterministic simulation are unchanged (`src/simulation`, `src/ai` import no platform code) —
  met on Windows 11 x64 2026-12-18 (automated: `tests/unit/platform.test.ts`, `desktopSecurity.test.ts`,
  `desktopStorage.test.ts`, `desktopFiles.test.ts`, browser test "browser: edition note, settings export
  and import", `npm run test:desktop` incl. `packaged.spec.ts` with `FTW_PACKAGED_EXE`). **Not
  verified:** macOS and Linux builds (configured only), code signing (none yet), auto-update (none).

## Dependencies between milestones

M2 builds on the M1 simulation loop; M5 layered the AI (M6 builds the advanced tactics on it); M7 needs the rules edition
decision (RULES_DESIGN.md); M9 needs the headless simulation (already headless) and IndexedDB saves.
