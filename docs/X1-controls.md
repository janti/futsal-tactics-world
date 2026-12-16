# Controls on the experimental branch (X1)

What every button and key does on `experiment/advanced-gameplay` (served on port 5174). The stable game
on `main` (port 5173) has the same buttons without the X1 additions marked **new** below. Pictures in
Finnish: [gamepad](images/controls-gamepad-fi.svg), [keyboard](images/controls-keyboard-fi.svg). The
pictures are drawn by `tools/controls_svg.py` (`python tools/controls_svg.py docs/images`): change the
texts there, not in the SVG files.

## Gamepad (Xbox layout)

![Gamepad controls](images/controls-gamepad-en.svg)

| Button                                     | With the ball                                                                                                                                | Without the ball       |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Left stick / D-pad                         | Move and dribble; the ball is an independent ball you touch on                                                                               | Move                   |
| Left stick, just after your shot (**new**) | Aftertouch for 0.3 s: across the flight curls it, pulled back keeps a lifted shot down                                                       | –                      |
| A                                          | Pass along the floor (hold = firmer, to a further man)                                                                                       | Tackle                 |
| B                                          | Shoot: tap = placed, hold = power                                                                                                            | –                      |
| X                                          | Chip pass (hold = higher, longer)                                                                                                            | –                      |
| Y                                          | –                                                                                                                                            | Switch player          |
| RT (**analog, new**)                       | Sprint: the further it is pressed, the faster and the longer the touches                                                                     | Sprint                 |
| LT (**analog, new**)                       | Sole / close control: released stick stops the ball dead, or rolls it away from a near opponent (shield); with the stick: drag and pull back | Jockey (side-on, slow) |
| LT + B (**new**)                           | Chip shot over the keeper                                                                                                                    | –                      |
| RB                                         | Call a teammate's run in behind; with a pass: give-and-go                                                                                    | –                      |
| RB + B (**new**)                           | Finesse shot: launched outside the post, curls back in                                                                                       | –                      |
| RB + right stick (**new**)                 | Directed run: the called runner (or the one already running) runs 9 m that way                                                               | –                      |
| Right stick (**new**)                      | Flick touch: pushes the ball that way                                                                                                        | –                      |
| L3 / R3 (**new**)                          | Stop the ball dead                                                                                                                           | –                      |
| LB                                         | Change the whole line                                                                                                                        | Change the whole line  |
| Back                                       | Suggested substitution                                                                                                                       | Suggested substitution |
| Start                                      | Pause / menu                                                                                                                                 | Pause / menu           |
| Keeper, ball in hands                      | Hold A / B / X to throw, the stick aims                                                                                                      | –                      |

With both triggers held the sole wins below half RT. The first touch of a pass follows the stick (sprint
held: a longer one). Controller vibration (**new**) can be switched off in Settings → Display.

## Keyboard

![Keyboard controls](images/controls-keyboard-en.svg)

| Key              | Action                                             |
| ---------------- | -------------------------------------------------- |
| W A S D / arrows | Move; just after your shot: aftertouch             |
| Z / J            | Pass (hold = firmer) / tackle                      |
| X / K            | Shoot (tap = placed, hold = power)                 |
| C / L            | Chip pass (hold = higher, longer)                  |
| Shift            | Sprint (full)                                      |
| Space            | Sole / close control; with the shot: chip shot     |
| B / U            | Call a run; with the shot: finesse shot            |
| V / I            | Switch player                                      |
| N / M            | Suggested substitution / change the whole line     |
| Esc / P          | Pause                                              |
| 5 or F5, 6, 7    | Camera preset, camera lab, AI overlay on the radar |
| H                | Help                                               |
| R                | Tactical Lab: restart the scenario                 |

The keyboard has no right stick: flick touches and directed runs need a gamepad. Movement, pass, shoot,
chip, switch, sprint, sole and run keys can be rebound in the Controls tab.
