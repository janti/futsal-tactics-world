# Futsal Tactics World

Browser futsal game: strict TypeScript, Three.js, React, Zustand; deterministic 60 Hz simulation.
Reply to the user in Finnish; code, docs and commits in English; every UI text in both `en.ts` and `fi.ts`.

## Start of a session

Read only `PROGRESS.md`, take one task, then open just the files it names. Do not read the other docs up front.

## Rules that always hold

- `src/simulation` and `src/ai` are deterministic: no `Math.random`, no DOM; use the seeded RNG.
- `state.drill` is the Tactical Lab drill only; it never changes a match.
- The human player is never moved by the AI in open play (exceptions: meeting a pass or loose ball, walking
  back for a kick-off, the goal celebration).
- Commit or push only when the user asks. Never loosen a test limit silently: say it and why.
- Keep all existing docs; add to them, do not delete or rewrite requirements or decisions.

## Saving tokens

- Find with Grep, then Read only the needed line range. Never read these whole: `CHANGELOG.md`,
  `FUTSAL_ROTATIONS.md`, `docs/prompts/*`, `MatchSimulation.ts`, `carrier.ts`, `rotations.ts`,
  `rotationPlanners.ts`, `package-lock.json`. Never open `dist`, `node_modules`, `test-results`.
- No subagents, broad audits or long reports unless asked. Small edits directly; final answer a few sentences.
- One task per session. Do not re-read a file just edited.
- Balance work: at most two measuring rounds per task, then report the numbers and ask.

## Checks (filter the output)

- While working: `npx tsc -b --noEmit` and one file: `npx vitest run tests/tactical/<name>.test.ts --reporter=dot`
- Once at the end: `npx vitest run 2>&1 | grep -E "FAIL|Error:|Tests "`, `npx oxlint src tests`,
  `npx prettier --write <changed files>`
- Only after UI, rendering or input changes: `npm run test:e2e 2>&1 | grep -E " x |passed|failed"`
  ("quick match: move, pass, shoot" is flaky: rerun it once)
- Temporary measurements: `tests/tactical/zz_*.test.ts`, deleted before finishing.

## End of a task

Update `PROGRESS.md` (tick the task, next step) and add 1-4 lines under `## Unreleased` in `CHANGELOG.md`
(Read its first 10 lines only). Change a design doc only when a decision in it changes.
