# Local rosters (not in version control)

The published game uses fictional, generated players for every team. For **private, local play** you
can give teams real squads with JSON files in this folder:

- Every `*.json` file here is git-ignored (see `.gitignore`); only `rosters.example.json` is
  committed, and it contains fictional names.
- Team ids: clubs `KFU`, `HCF`, `TAM`, `ONS`; national teams `<CODE>-M` (men) and `<CODE>-W`
  (women), e.g. `FIN-M`, `FIN-W`, `ESP-M`, `BRA-W`. See `src/data/teams.ts`.
- `players`: `name`, optional `number` and `position` as your source writes it. `GK` → keeper,
  `DF`/Fixo/Defender → fixo, `MF`/Ala/Winger/Universal → ala, `FW`/Pivot → pivot, anything else
  (e.g. `FP`) → any outfield slot. The first player of each role starts; the rest fill the remaining
  slots in list order.
- `primaryPosition` (optional): the player's primary futsal position, `GK`, `Fixo`, `Ala` or `Pivot`.
  It wins over `position`; empty or missing → `position` decides.
- The bench is filled by position too: the spare keeper slot takes only a keeper (the next one listed),
  the outfield slots never a keeper; keepers beyond that stay out of the squad.
- Names and shirt numbers replace the generated ones; attributes stay generated from the team's
  rating.
- Local rosters are read by the dev server (`npm run dev`) only. A production build leaves them out
  (no real names in `dist/`) unless you set `VITE_LOCAL_ROSTERS=1` for a private build.
- Restart the dev server after adding or editing a file. The Quick Match screen shows a note when
  local rosters are loaded.

Do not publish a build made with local rosters: real players' names are not licensed for the game.

# Local tournament draws (not in version control)

The Euro and World Cup modes draw their groups at random from the game's national teams. A local
`tournaments.json` here (git-ignored, read by the dev server only like the rosters) adds ready draws,
e.g. a real tournament's participants and groups, to the tournament setup's draw list:

- Format: see `tournaments.example.json` (fictional groupings). `competition` is `euro-men`,
  `euro-women`, `world-men` or `world-women`; `groups` must have as many groups as that format
  (2 for the women's Euro, 4 for the men's Euro and the women's World Cup, 6 for the men's World Cup).
- Team ids as for rosters (`FIN-W`, `ESP-M`...); unknown teams and teams of the wrong category are left out.
- The groups can still be edited in the setup before the tournament starts.

Do not commit official participant lists or draws.
