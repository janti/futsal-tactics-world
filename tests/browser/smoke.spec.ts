import { expect, test, type Page } from '@playwright/test'
import type { CustomRotations } from '../../src/simulation/Tactics'

/** Browser smoke test: loads, starts a quick match, moves, passes, shoots, switches camera, no console errors. */

type DebugState = {
  controlledId: number | null
  phase: string
  players: { pos: { x: number; y: number } }[]
  ball: { ownerId: number | null }
}

async function state(page: Page): Promise<DebugState> {
  return page.evaluate(() => {
    const s = window.__FTW__!.getState()
    return {
      controlledId: s.controlledId,
      phase: s.phase,
      players: s.players.map((p) => ({ pos: { ...p.pos } })),
      ball: { ownerId: s.ball.ownerId },
    }
  })
}

async function events(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => ({ ...window.__FTW__!.eventCounts }))
}

/** Kick-off cannot be dribbled: wait until the taker is at the ball, then pass (Z). */
async function takeKickOff(page: Page) {
  await page.waitForFunction(() => window.__FTW__?.getState().restart?.ready === true, undefined, {
    timeout: 15_000,
  })
  await page.keyboard.down('KeyZ')
  await page.waitForTimeout(60)
  await page.keyboard.up('KeyZ')
  await page.waitForFunction(() => window.__FTW__?.getState().phase === 'play', undefined, { timeout: 5_000 })
}

test('quick match: move, pass, shoot, camera, no console errors', async ({ page }) => {
  test.setTimeout(330_000)
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  // (A goal's replay holds the match for seconds: this test chases the ball against the clock.)
  await page.addInitScript(() => localStorage.setItem('ftw.autoReplay', 'false'))

  await page.goto('/?gfx=low')
  await page.getByTestId('quick-match').click()
  await page.getByTestId('start-match').click()
  await expect(page.getByTestId('game-canvas')).toBeVisible()
  await expect(page.getByTestId('scoreboard')).toBeVisible()
  // While waiting at the kick-off, movement input must not move the taker (no dribbling from restarts).
  await page.waitForFunction(() => window.__FTW__?.getState().restart?.ready === true, undefined, {
    timeout: 15_000,
  })
  const ballBefore = await page.evaluate(() => ({ ...window.__FTW__!.getState().ball.pos }))
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(400)
  await page.keyboard.up('ArrowUp')
  const ballAfter = await page.evaluate(() => ({ ...window.__FTW__!.getState().ball.pos }))
  expect(ballAfter).toEqual(ballBefore)
  await takeKickOff(page)

  // Passing and shooting: wait until we have the ball, then act.
  const press = async (key: string, ms = 60) => {
    await page.keyboard.down(key)
    await page.waitForTimeout(ms)
    await page.keyboard.up(key)
  }

  // The controlled outfield player gets the ball handed to him at his feet, opponents a few metres
  // off. (Was: a scripted chase and tackle until he won it. With the free ball (X1) that script often
  // never won it in time, 0-5 down at half-time, so the test failed on luck, not on passing or
  // shooting, which are what it checks; 2026-12-18.)
  const getBall = async () => {
    const deadline = Date.now() + 60_000
    while (Date.now() < deadline) {
      const st = await page.evaluate(() => {
        const s = window.__FTW__!.getState()
        return { phase: s.phase, ours: s.restart?.ready === true && s.controlledId === s.restart.takerId }
      })
      if (st.phase === 'play') break
      // Our restart waits for us (a kick-in, a goal clearance): take it.
      if (st.ours) await press('KeyZ')
      await page.waitForTimeout(200)
    }
    await page.evaluate(() => {
      const s = window.__FTW__!.getState()
      const team = s.humanTeam!
      let c = s.controlledId !== null ? s.players[s.controlledId]! : null
      if (!c || c.role === 'GK') {
        c = s.players.find((p) => p.team === team && p.role !== 'GK' && !p.offCourt && !p.sentOff)!
        s.controlledId = c.id
      }
      for (const p of s.players)
        if (p.team !== team && p.role !== 'GK' && Math.hypot(p.pos.x - c.pos.x, p.pos.y - c.pos.y) < 4)
          p.pos = { x: p.pos.x, y: c.pos.y + (p.pos.y >= c.pos.y ? 4 : -4) }
      const up = s.teams[team].attackDir
      Object.assign(s.ball, {
        ownerId: c.id,
        mode: 'controlled',
        inHands: false,
        pos: { x: c.pos.x, y: c.pos.y + up * 0.4 },
        vel: { x: 0, y: 0 },
        z: 0,
        vz: 0,
        isShot: false,
        intendedReceiverId: null,
        lastTouchTeam: team,
        lastTouchId: c.id,
      })
      s.possessionTeam = team
    })
  }
  // Pass and shoot while our team has the ball after the kick-off; getBall defends and wins it back
  // only if possession was lost.
  const e0 = await events(page)
  await getBall()
  await press('KeyZ')
  await page.waitForFunction((n) => (window.__FTW__!.eventCounts.PassStarted ?? 0) > n, e0.PassStarted ?? 0)

  await getBall()
  const e1 = await events(page)
  await press('KeyX', 200)
  await page.waitForFunction((n) => (window.__FTW__!.eventCounts.ShotTaken ?? 0) > n, e1.ShotTaken ?? 0)

  // Movement: hold "up" (the human team attacks the top of the screen).
  const before = await state(page)
  const id = before.controlledId!
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(600)
  await page.keyboard.up('ArrowUp')
  const after = await state(page)
  const moved = after.players[after.controlledId!]!.pos.y - before.players[id]!.pos.y
  expect(Math.abs(moved)).toBeGreaterThan(0.5)

  // Camera preset change via the browser-safe alternative key; must not touch the simulation.
  const camBefore = await page.evaluate(() => localStorage.getItem('ftw.camera') ?? 'verticalSmart')
  await press('Digit5')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ftw.camera'))).not.toBe(camBefore)

  // Pause menu
  await press('Escape')
  await expect(page.getByTestId('pause-menu')).toBeVisible()
  const t0 = await page.evaluate(() => window.__FTW__!.getState().tick)
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => window.__FTW__!.getState().tick)).toBe(t0)

  expect(errors).toEqual([])
})

test('AI opponents participate and the clock runs; the match sounds play', async ({ page }) => {
  // Counts the synthesised sounds started (the browser plays them silently here).
  await page.addInitScript(() => {
    const w = window as unknown as { __sounds: number }
    w.__sounds = 0
    const start = AudioScheduledSourceNode.prototype.start
    AudioScheduledSourceNode.prototype.start = function (...a: Parameters<typeof start>) {
      w.__sounds++
      return start.apply(this, a)
    }
  })
  await page.goto('/?gfx=low')
  await page.getByTestId('quick-match').click()
  await page.getByTestId('start-match').click()
  await takeKickOff(page)
  // Eight seconds of play; restarts of our own (a ball kicked out) are taken so the effective clock
  // does not stand still waiting for us.
  for (let i = 0; i < 16; i++) {
    await page.waitForTimeout(500)
    const ours = await page.evaluate(() => {
      const s = window.__FTW__!.getState()
      return s.restart?.ready === true && s.restart.team === 0 && s.controlledId === s.restart.takerId
    })
    if (ours) {
      await page.keyboard.down('KeyZ')
      await page.waitForTimeout(60)
      await page.keyboard.up('KeyZ')
    }
  }
  const info = await page.evaluate(() => ({
    playing: window.__FTW__!.getState().playingTime,
    events: { ...window.__FTW__!.eventCounts },
  }))
  expect(info.playing).toBeGreaterThan(4)
  expect(info.events.PassStarted ?? 0).toBeGreaterThan(0)
  expect(await page.evaluate(() => (window as unknown as { __sounds: number }).__sounds)).toBeGreaterThan(3)
  // The volume setting is kept. (Escape during a goal replay closes the replay first: press again.)
  const settingsTab = page.getByTestId('pause-tab-settings')
  for (let i = 0; i < 4 && !(await settingsTab.isVisible()); i++) {
    await page.keyboard.press('Escape')
    await settingsTab.waitFor({ state: 'visible', timeout: 1500 }).catch(() => {})
  }
  await settingsTab.click()
  await page.getByTestId('setting-volume').fill('0')
  expect(await page.evaluate(() => localStorage.getItem('ftw.volume'))).toBe('0')
})

test('replays: a goal replays by itself; the pause menu replays the last seconds', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/?gfx=low')
  await page.getByTestId('quick-match').click()
  await page.getByTestId('start-match').click()
  await takeKickOff(page)
  await page.waitForTimeout(1500)
  // A shot into the far corner (test only: the ball is put in flight, the keeper stands aside).
  await page.evaluate(() => {
    const s = window.__FTW__!.getState()
    const dir = s.teams[0].attackDir
    const b = s.ball
    b.ownerId = null
    b.mode = 'free'
    b.pos = { x: 1.3, y: dir * 17.5 }
    b.vel = { x: 0, y: dir * 26 }
    b.z = 0.9
    b.vz = 0
    b.lastTouchTeam = 0
    for (const p of s.players) if (p.role === 'GK') p.pos = { x: -1.4, y: p.pos.y }
  })
  const replay = page.getByTestId('replay')
  await expect(replay).toBeVisible({ timeout: 8000 })
  await expect(replay.getByTestId('replay-view-tv')).toHaveClass(/active/)
  await page.keyboard.press('Enter')
  await expect(replay).toBeHidden()
  // From the pause menu: paused, stepped, another camera, and back to the menu.
  await page.keyboard.press('Escape')
  await page.getByTestId('open-replay').click()
  await expect(replay).toBeVisible()
  await page.keyboard.press('Space')
  await expect(replay.getByTestId('replay-play')).toHaveText('▶')
  await page.keyboard.press('KeyC')
  await expect(replay.getByTestId('replay-view-horizontal')).toHaveClass(/active/)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('pause-menu')).toBeVisible()
  expect(errors).toEqual([])
})

test('defensive player selection setting persists and reaches the running match', async ({ page }) => {
  await page.goto('/?gfx=low')
  const select = page.getByTestId('setting-defensive-switch')
  await expect(select).toHaveValue('nearest')
  await page.getByTestId('quick-match').click()
  await page.getByTestId('start-match').click()
  await page.waitForFunction(() => window.__FTW__?.getState().restart?.ready === true)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('pause-menu')).toBeVisible()
  await page.getByTestId('pause-tab-settings').click()
  await page.getByTestId('pause-menu').getByTestId('setting-defensive-switch').selectOption('manual')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => window.__FTW__?.getState().control.defensiveSwitch === 'manual')
  await page.reload()
  await expect(page.getByTestId('setting-defensive-switch')).toHaveValue('manual')
})

test('formation and pressing changed in the pause menu reach the running match', async ({ page }) => {
  await page.goto('/?gfx=low')
  await page.getByTestId('quick-match').click()
  await page.getByTestId('start-match').click()
  await page.waitForFunction(() => window.__FTW__?.getState().restart?.ready === true)
  const tactics = () =>
    page.evaluate(() =>
      window.__FTW__!.getState().teams.map((t) => `${t.tactics.formation} ${t.tactics.pressing}`),
    )
  const [own, opponent] = await tactics()
  expect(own).toBe('3-1 mid')
  await page.keyboard.press('Escape')
  const menu = page.getByTestId('pause-menu')
  await menu.getByTestId('formation-4-0').click()
  await menu.getByTestId('pressing-high').click()
  await menu.getByTestId('setpiece-corner-mask').click()
  await menu.getByTestId('patterns-butterfly').click()
  await expect(menu.getByTestId('formation-4-0')).toHaveClass('active')
  // The menu is taller than a small window: it scrolls to the last setting.
  await menu.getByTestId('pause-tab-settings').click()
  await menu.getByTestId('setting-graphics').scrollIntoViewIfNeeded()
  await expect(menu.getByTestId('setting-graphics')).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect.poll(tactics).toEqual(['4-0 high', opponent])
  expect(await page.evaluate(() => window.__FTW__!.getState().teams[0].tactics.setPieces?.corner)).toEqual([
    'mask',
  ])
  expect(await page.evaluate(() => window.__FTW__!.getState().teams[0].tactics.patterns?.['4-0'])).toEqual([
    'butterfly',
  ])
})

test('tactical editor: the shape follows the settings, a saved tactic is taken into the match', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/?gfx=low')
  await page.getByTestId('quick-match').click()
  await page.getByTestId('setup-tab-editor').click()
  const editor = page.getByTestId('tactical-editor')
  await expect(page.getByTestId('editor-court')).toBeVisible()
  await editor.getByTestId('editor-view-defend').click()
  await editor.getByTestId('editor-pressing-high').click()
  await page.getByTestId('tactic-slot-0-name').fill('High 2-2')
  await editor.getByTestId('editor-formation-2-2').click()
  await editor.getByTestId('editor-player-PIVOT').click()
  await editor.getByTestId('editor-duty-getForward').click()
  await page.getByTestId('tactic-slot-0-save').click()
  await expect(page.getByTestId('tactic-slot-0')).toContainText('2-2')
  // The fixed-size dialog does not scroll at 1366x768.
  const fits = await page.evaluate(() => {
    const b = document.querySelector('.dialog-body')!
    return b.scrollHeight <= b.clientHeight
  })
  expect(fits).toBe(true)
  await editor.getByTestId('editor-formation-3-1').click()
  await editor.getByTestId('editor-pressing-mid').click()
  await editor.getByTestId('editor-duty-normal').click()
  await page.getByTestId('start-match').click()
  await page.waitForFunction(() => window.__FTW__?.getState().restart?.ready === true)
  await page.keyboard.press('Escape')
  const menu = page.getByTestId('pause-menu')
  await menu.getByTestId('pause-tab-editor').click()
  await menu.getByTestId('tactic-slot-0-load').click()
  await page.keyboard.press('Escape')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const t = window.__FTW__!.getState().teams[0].tactics
        return `${t.formation} ${t.pressing} ${t.instructions?.PIVOT}`
      }),
    )
    .toBe('2-2 high getForward')
  // Drag the pivot in the pause menu's editor: the match gets the drawn spot.
  await page.keyboard.press('Escape')
  await menu.getByTestId('pause-tab-editor').click()
  await menu.getByTestId('editor-view-attack').click()
  const box = (await menu.getByTestId('editor-player-PIVOT').locator('circle').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x - 40, box.y + 30, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.press('Escape')
  await expect
    .poll(() =>
      page.evaluate(() => window.__FTW__!.getState().teams[0].tactics.customShape?.spots.PIVOT !== undefined),
    )
    .toBe(true)
  // Pressing fine-tuning in the defence view: no scrollbar either way, a switched-off trigger reaches the match.
  await page.keyboard.press('Escape')
  await menu.getByTestId('editor-view-defend').click()
  await menu.getByTestId('press-trigger-touchline').uncheck()
  const fitsPause = await page.evaluate(() => {
    const b = document.querySelector('.pause-card .dialog-body')!
    return b.scrollHeight <= b.clientHeight && b.scrollWidth <= b.clientWidth
  })
  expect(fitsPause).toBe(true)
  await page.keyboard.press('Escape')
  await expect
    .poll(() => page.evaluate(() => window.__FTW__!.getState().teams[0].tactics.pressTuning?.off.join()))
    .toBe('touchline')
})

test('quick match setup, half-time and the full-time result screen', async ({ page }) => {
  await page.goto('/?gfx=low')
  await page.getByTestId('quick-match').click()
  await expect(page.getByTestId('setup-screen')).toBeVisible()
  await page.getByTestId('setup-away').selectOption({ index: 2 })
  await page.getByTestId('half-2').click()
  // (The hall is kept with the setup.)
  await page.getByTestId('arena-school').click()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('ftw.quickMatch') ?? ''))
    .toContain('"arena":"school"')
  await page.getByTestId('start-match').click()
  await expect(page.getByTestId('clock')).toHaveText('20:00')
  await expect(page.getByTestId('half')).toHaveText('1.')
  await takeKickOff(page)
  // Fast-forward the clock to the end of the first half.
  await page.evaluate(() => {
    window.__FTW__!.getState().clock = 0.2
  })
  await page.waitForFunction(() => window.__FTW__!.getState().phase === 'halftime')
  // (The half-time screen opens once the players have walked off, BREAK.walkOff after the siren.)
  await expect(page.getByTestId('half-time')).toBeVisible({ timeout: 10_000 })
  await page.getByTestId('second-half').click()
  await expect(page.getByTestId('half-time')).toBeHidden()
  await page.waitForFunction(() => window.__FTW__!.getState().half === 2, undefined, { timeout: 15_000 })
  await expect(page.getByTestId('half')).toHaveText('2.')
  // ...and to full time.
  await page.evaluate(() => {
    const s = window.__FTW__!.getState()
    Object.assign(s.rotationStats[0].baseEight, { started: 40, completed: 30, shotsAfter: 6, goalsAfter: 2 })
    Object.assign(s.rotationStats[0].wallPass, { started: 25, completed: 11 })
    Object.assign(s.rotationStats[1].butterfly, { started: 33, completed: 20 })
    s.clock = 0.1
  })
  await expect(page.getByTestId('match-end')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('final-score')).toBeInViewport()
  await expect(page.getByTestId('rematch')).toBeFocused()
  await expect(page.getByTestId('rotation-stats')).toContainText('pohjakasi')
  await expect(page.getByTestId('rotation-stats')).toContainText('perhonen')
  await page.getByTestId('rotation-stats').scrollIntoViewIfNeeded()
  // Player statistics open from their button: both teams, a rating with one decimal.
  await expect(page.getByTestId('player-stats')).toBeHidden()
  await page.getByTestId('player-stats-toggle').click()
  await expect(page.getByTestId('player-stats')).toContainText('Rating')
  await expect(page.getByTestId('player-stats').locator('table')).toHaveCount(2)
  await expect(page.getByTestId('player-stats').locator('td.rating').first()).toHaveText(/^\d+\.\d$/)
  // The analysis: shot map, pass network and possession per period.
  await page.getByTestId('analysis-toggle').click()
  await expect(page.getByTestId('analysis-xg')).toContainText('xG')
  await expect(page.getByTestId('analysis-possession').locator('.possession-period')).toHaveCount(8)
  // (It fits a 1280 x 720 screen without a scroll bar.)
  await page.setViewportSize({ width: 1280, height: 720 })
  const fits = await page.evaluate(() => {
    const b = document.querySelector('.end-card .dialog-body')!
    return b.scrollHeight <= b.clientHeight + 1
  })
  expect(fits).toBe(true)
  await page.setViewportSize({ width: 960, height: 540 })
  // Rematch starts a fresh match with the same setup.
  await page.getByTestId('rematch').click()
  await expect(page.getByTestId('match-end')).toBeHidden()
  await expect(page.getByTestId('clock')).toHaveText('20:00')
})

/** A fake standard gamepad the test can press buttons on (window.__pad.buttons[i] = true/false). */
const FAKE_PAD = () => {
  const pad = { buttons: Array.from({ length: 17 }, () => false), axes: [0, 0, 0, 0] }
  ;(window as unknown as { __pad: typeof pad }).__pad = pad
  navigator.getGamepads = () =>
    [
      {
        id: 'fake',
        index: 0,
        connected: true,
        mapping: 'standard',
        timestamp: 0,
        axes: pad.axes,
        buttons: pad.buttons.map((p) => ({ pressed: p, touched: p, value: p ? 1 : 0 })),
        vibrationActuator: null,
        hapticActuators: [],
      },
    ] as unknown as (Gamepad | null)[]
}

async function padPress(page: Page, button: number) {
  await page.evaluate(
    (b) => ((window as unknown as { __pad: { buttons: boolean[] } }).__pad.buttons[b] = true),
    button,
  )
  await page.waitForTimeout(80)
  await page.evaluate(
    (b) => ((window as unknown as { __pad: { buttons: boolean[] } }).__pad.buttons[b] = false),
    button,
  )
  await page.waitForTimeout(80)
}

test('gamepad: Start pauses, B resumes; menus can be navigated and activated with the pad', async ({
  page,
}) => {
  await page.addInitScript(FAKE_PAD)
  await page.goto('/?gfx=low')
  // Title menu: A on the focused Quick Match button opens the setup screen; A again starts.
  await padPress(page, 0)
  await expect(page.getByTestId('setup-screen')).toBeVisible()
  await page.getByTestId('start-match').focus()
  await padPress(page, 0)
  await page.waitForFunction(() => window.__FTW__?.getState() !== undefined)
  await padPress(page, 9) // Start
  await expect(page.getByTestId('pause-menu')).toBeVisible()
  await padPress(page, 1) // B
  await expect(page.getByTestId('pause-menu')).toBeHidden()
})

test('settings: passing assistance, rebound keys and difficulty reach the match', async ({ page }) => {
  await page.goto('/?gfx=low')
  await page.getByTestId('setting-pass-assist').selectOption('manual')
  await page.getByTestId('title-tab-controls').click()
  await page.getByTestId('bind-pass').click()
  await page.keyboard.press('KeyQ')
  await expect(page.getByTestId('bind-pass')).toContainText('Q')
  await page.getByTestId('quick-match').click()
  await page.getByTestId('difficulty-hard').click()
  await page.getByTestId('start-match').click()
  await page.waitForFunction(() => window.__FTW__?.getState().restart?.ready === true, undefined, {
    timeout: 15_000,
  })
  const info = await page.evaluate(() => {
    const s = window.__FTW__!.getState()
    return { assist: s.control.passAssist, difficulty: s.difficulty }
  })
  expect(info).toEqual({ assist: 'manual', difficulty: 'hard' })
  // Kick off with the rebound key (manual passing: tap = soft pass).
  await page.keyboard.down('KeyQ')
  await page.waitForTimeout(60)
  await page.keyboard.up('KeyQ')
  await page.waitForFunction(() => window.__FTW__?.getState().phase === 'play', undefined, { timeout: 5_000 })
  await page.reload()
  await expect(page.getByTestId('setting-pass-assist')).toHaveValue('manual')
})

test('camera and visuals: radar, horizontal camera, Camera Lab and graphics setting', async ({ page }) => {
  await page.goto('/?gfx=low')
  await expect(page.getByTestId('setting-radar')).toBeChecked()
  await page.getByTestId('setting-graphics').selectOption('medium')
  await page.getByTestId('quick-match').click()
  await page.getByTestId('start-match').click()
  await page.waitForFunction(() => window.__FTW__?.getState().restart?.ready === true, undefined, {
    timeout: 15_000,
  })
  await expect(page.getByTestId('radar')).toBeVisible()

  // Horizontal camera from the pause menu: the radar turns landscape.
  await page.keyboard.press('Escape')
  await page.getByTestId('pause-tab-settings').click()
  await page.getByTestId('pause-menu').getByTestId('setting-camera').selectOption('horizontalTactical')
  await page.getByTestId('pause-menu').getByTestId('setting-radar').uncheck()
  await page.keyboard.press('Escape') // closes the menu even with the checkbox focused
  await expect(page.getByTestId('pause-menu')).toBeHidden()
  await expect(page.getByTestId('radar')).toBeHidden()
  await page.keyboard.press('Escape')
  await page.getByTestId('pause-menu').getByTestId('setting-radar').check()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  const box = await page.getByTestId('radar').boundingBox()
  expect(box!.width).toBeGreaterThan(box!.height)

  // Camera Lab with key 6: moving a slider switches to the custom camera and is remembered.
  await page.keyboard.press('Digit6')
  await expect(page.getByTestId('camera-lab')).toBeVisible()
  await page.getByTestId('lab-orientation-vertical').click()
  await page.getByTestId('lab-visibleLength').fill('35')
  // Player size is at hand in the lab too (the same remembered setting).
  await page.getByTestId('lab-player-scale').selectOption('1.06')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ftw.playerScale'))).toBe('1.06')
  await page.getByTestId('lab-player-scale').selectOption('1.12')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ftw.camera'))).toBe('custom')
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ftw.customCamera') ?? '{}'))
  expect(stored.visibleLength).toBe(35)
  await page.keyboard.press('Digit6')
  await expect(page.getByTestId('camera-lab')).toBeHidden()
  expect(await page.evaluate(() => localStorage.getItem('ftw.graphics'))).toBe('medium')

  // Player size still applies after the Camera Lab: the drawn models follow the setting both ways.
  const playerScales = () =>
    page.evaluate(() => {
      type Obj = { type: string; name: string; children: Obj[]; scale: { y: number } }
      const scene = window.__FTW__!.scene as Obj
      const out: number[] = []
      const walk = (o: Obj) => {
        // (Not the hall's seated substitutes and officials, 2026-12-23: they keep their size.)
        if (o.name === 'arena') return
        // Player roots: scaled groups (height / 178 x the visual size) with one child, the body.
        if (o.type === 'Group' && o.children.length === 1 && Math.abs(o.scale.y - 1) > 1e-3)
          out.push(o.scale.y)
        o.children.forEach(walk)
      }
      walk(scene)
      return out.reduce((a, b) => a + b, 0) / out.length
    })
  const big = await playerScales()
  await page.keyboard.press('Escape')
  await page.getByTestId('pause-menu').getByTestId('setting-player-scale').selectOption('1')
  await expect.poll(playerScales).toBeLessThan(big / 1.1)
  // Above the default the horizontal views enlarge the models and the vertical views zoom in: either
  // way the players are drawn larger on screen (model size / view height).
  const onScreen = async () =>
    (await playerScales()) /
    (await page.evaluate(() => {
      const c = window.__FTW__!.camera as { top: number; bottom: number }
      return c.top - c.bottom
    }))
  await page.getByTestId('pause-menu').getByTestId('setting-player-scale').selectOption('1.12')
  const usual = await onScreen()
  await page.getByTestId('pause-menu').getByTestId('setting-player-scale').selectOption('1.3')
  await expect.poll(onScreen).toBeGreaterThan(usual * 1.1)
  await page.getByTestId('pause-menu').getByTestId('setting-player-scale').selectOption('1.12')
  await expect.poll(playerScales).toBeCloseTo(big, 5)
})

test('Tactical Lab: own set piece drawn, tried in the Lab and picked for matches', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/?gfx=low')
  await page.getByTestId('tactical-lab-open').click()
  await page.getByTestId('tlab-routine-editor').click()
  const editor = page.getByTestId('routine-editor')
  await expect(editor).toBeVisible()
  // Drag man 1's start spot across the court.
  const box = (await editor.getByTestId('routine-start-0').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x - 60, box.y + 40, { steps: 5 })
  await page.mouse.up()
  await editor.getByTestId('routine-name').fill('Near post')
  // Man 1 gets two more moves (three in all); the taker two moves after the ball.
  await editor.getByTestId('routine-add-0').click()
  await editor.getByTestId('routine-add-0').click()
  await expect(editor.getByTestId('routine-add-0')).toBeDisabled()
  await expect(editor.getByTestId('routine-to-0-2')).toBeVisible()
  await editor.getByTestId('routine-add-taker').click()
  await editor.getByTestId('routine-add-taker').click()
  await expect(editor.getByTestId('routine-to-taker-1')).toBeVisible()
  const fits = await page.evaluate(() => {
    const b = document.querySelector('.routine-editor .dialog-body')!
    return b.scrollHeight <= b.clientHeight && b.scrollWidth <= b.clientWidth
  })
  expect(fits).toBe(true)
  await editor.getByTestId('routine-try').click()
  await expect(editor).toBeHidden()
  await expect.poll(() => page.evaluate(() => window.__FTW__!.getState().restart?.routine)).toBe('own1')
  await expect(page.getByTestId('tlab-scenario')).toHaveValue('own:corner:own1')
  // Back on the title screen, the routine is one of the corners to pick for a match.
  await page.keyboard.press('Escape')
  await page.getByTestId('quit').click()
  await page.getByTestId('quick-match').click()
  await page.getByTestId('setup-tab-tactics').click()
  await expect(page.getByTestId('setpiece-corner-own1')).toHaveText('Near post')
})

test('Tactical Lab: own rotation drawn, tried in the Lab and picked for matches', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/?gfx=low')
  await page.getByTestId('tactical-lab-open').click()
  await page.getByTestId('tlab-rotation-editor').click()
  const editor = page.getByTestId('rotation-editor')
  await expect(editor).toBeVisible()
  // Drag the pivot's start spot, give him a move and the ball after the fixo.
  const box = (await editor.getByTestId('rotation-start-3').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + 30, box.y + 10, { steps: 5 })
  await page.mouse.up()
  await editor.getByTestId('rotation-add-3').click()
  await expect(editor.getByTestId('rotation-to-3-0')).toBeVisible()
  await editor.getByTestId('rotation-pass-add').click()
  await editor.getByTestId('rotation-pass-1').selectOption('3')
  await editor.getByTestId('rotation-name').fill('Fixo round')
  const fits = await page.evaluate(() => {
    const b = document.querySelector('.rotation-editor .dialog-body')!
    return b.scrollHeight <= b.clientHeight && b.scrollWidth <= b.clientWidth
  })
  expect(fits).toBe(true)
  await editor.getByTestId('rotation-try').click()
  await expect(editor).toBeHidden()
  await expect(page.getByTestId('tlab-scenario')).toHaveValue('rot:3-1:own1')
  await expect
    .poll(() => page.evaluate(() => window.__FTW__!.getState().rotation[0]?.kind ?? null), {
      timeout: 15_000,
    })
    .toBe('custom')
  // Back on the title screen, the rotation is one of the 3-1 rotations to pick for a match.
  await page.keyboard.press('Escape')
  await page.getByTestId('quit').click()
  await page.getByTestId('quick-match').click()
  await page.getByTestId('setup-tab-tactics').click()
  await expect(page.getByTestId('patterns-own1')).toHaveText('Fixo round')
})

test('Tactical Lab: built-in rotation tweaked and copied as an own rotation', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/?gfx=low')
  await page.getByTestId('tactical-lab-open').click()
  await page.getByTestId('tlab-rotation-editor').click()
  const editor = page.getByTestId('rotation-editor')
  await editor.getByTestId('rotation-formation-3-1').click()
  await editor.getByTestId('rotation-mode-library').click()
  await editor.getByTestId('tweak-kind-baseEight').click()
  await editor.getByTestId('tweak-depth').fill('2')
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('ftw.quickMatch') ?? ''))
    .toContain('"tweaks":{"baseEight":{"depth":2')
  const fits = await page.evaluate(() => {
    const b = document.querySelector('.rotation-editor .dialog-body')!
    return b.scrollHeight <= b.clientHeight && b.scrollWidth <= b.clientWidth
  })
  expect(fits).toBe(true)
  // Copied into the open own rotation: its name and drawing, ready to edit and save.
  await editor.getByTestId('tweak-copy').click()
  await expect(editor.getByTestId('rotation-name')).toHaveValue('Pohjakasi')
  await expect(editor.getByTestId('rotation-to-0-1')).toBeVisible()
  // Tried in the Lab: the scenario of that rotation.
  await editor.getByTestId('rotation-mode-library').click()
  await editor.getByTestId('tweak-try').click()
  await expect(editor).toBeHidden()
  await expect(page.getByTestId('tlab-scenario')).toHaveValue('baseEight')
})

test('Tactical Lab: a built-in rotation, situation and set piece edited, used in matches and reset', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/?gfx=low')
  await page.getByTestId('tactical-lab-open').click()
  const stored = () =>
    page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('ftw.quickMatch') ?? '{}') as { customRotations: CustomRotations },
    )
  const drag = async (id: string, dx: number, dy: number) => {
    const box = (await page.getByTestId(id).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 5 })
    await page.mouse.up()
  }
  const fits = (dialog: string) =>
    page.evaluate((d) => {
      const b = document.querySelector(`.${d} .dialog-body`)!
      return b.scrollHeight <= b.clientHeight && b.scrollWidth <= b.clientWidth
    }, dialog)

  // The figure-eight: an opponent moved, the ball once more, tried at once in the Lab.
  await page.getByTestId('tlab-scenario').selectOption('baseEight')
  await page.getByTestId('tlab-edit-this').click()
  const editor = page.getByTestId('rotation-editor')
  await expect(editor.getByTestId('rotation-pass-4')).toBeVisible()
  expect(await fits('rotation-editor')).toBe(true)
  await drag('rotation-opponent-1', 25, -60)
  await editor.getByTestId('rotation-pass-add').click()
  await expect(editor.getByTestId('rotation-pass-5')).toBeVisible()
  expect(await fits('rotation-editor')).toBe(true)
  await editor.getByTestId('rotation-pass-drop-5').click()
  await editor.getByTestId('rotation-try').click()
  await expect(editor).toBeHidden()
  await expect(page.getByTestId('tlab-scenario')).toHaveValue('rot:3-1:baseEight')
  await expect
    .poll(() => page.evaluate(() => window.__FTW__!.getState().rotation[0]?.customId ?? null), {
      timeout: 20_000,
    })
    .toBe('baseEight')
  expect((await stored()).customRotations['3-1']!.baseEight!.passes).toHaveLength(5)

  // The 2 v 1: the back-post man sent wider.
  await page.getByTestId('tlab-scenario').selectOption('twoVOne')
  await page.getByTestId('tlab-edit-this').click()
  await expect(editor.getByTestId('rotation-pick')).toHaveValue('twoVOne')
  await drag('rotation-to-2-1', 12, 0)
  await editor.getByTestId('rotation-save').click()
  await expect.poll(async () => !!(await stored()).customRotations.situations?.twoVOne).toBe(true)
  await editor.getByTestId('rotation-close').click()

  // A corner: the first ball to man 2, then on to man 1; a defender moved.
  await page.getByTestId('tlab-scenario').selectOption('cornerTriangle')
  await page.getByTestId('tlab-edit-this').click()
  const routine = page.getByTestId('routine-editor')
  await routine.getByTestId('routine-pass-0').selectOption({ value: '1' })
  await routine.getByTestId('routine-pass-add').click()
  await drag('routine-opponent-2', 20, 20)
  expect(await fits('routine-editor')).toBe(true)
  await routine.getByTestId('routine-try').click()
  await expect(routine).toBeHidden()
  await expect.poll(() => page.evaluate(() => window.__FTW__!.getState().restart?.routine)).toBe('triangle')

  // After a reload the match has them all.
  await page.reload()
  await page.getByTestId('quick-match').click()
  await page.getByTestId('setup-tab-tactics').click()
  await expect(page.getByTestId('patterns-baseEight')).toContainText('✎')
  await page.getByTestId('start-match').click()
  const inMatch = () =>
    page.evaluate(() => {
      const t = window.__FTW__!.getState().teams.find((x) => x.tactics.customRotations)?.tactics
      return t
        ? [
            t.customRotations?.['3-1']?.baseEight?.passes.length ?? 0,
            t.customRotations?.situations?.twoVOne?.passes.length ?? 0,
            t.customRoutines?.corner?.triangle?.passes?.length ?? 0,
          ]
        : null
    })
  await expect.poll(inMatch, { timeout: 20_000 }).toEqual([5, 1, 2])

  // Reset: the original is back.
  await page.reload()
  await page.getByTestId('tactical-lab-open').click()
  await page.getByTestId('tlab-scenario').selectOption('baseEight')
  await page.getByTestId('tlab-edit-this').click()
  await editor.getByTestId('rotation-reset').click()
  await expect.poll(async () => (await stored()).customRotations['3-1']?.baseEight ?? null).toBeNull()
  expect(errors).toEqual([])
})

test('Tactical Lab: scenario, modes, AI view, attempts counted', async ({ page }) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/?gfx=low')
  await page.getByTestId('tactical-lab-open').click()
  await expect(page.getByTestId('tactical-lab')).toBeVisible()
  // The breakaway: short attempts, started again automatically.
  await page.getByTestId('tlab-scenario').selectOption('breakaway')
  await expect.poll(() => page.evaluate(() => window.__FTW__!.getState().ball.ownerId)).not.toBeNull()
  await expect
    .poll(async () => Number(await page.getByTestId('tlab-attempts').textContent()), { timeout: 60_000 })
    .toBeGreaterThanOrEqual(1)
  // AI view on: the overlay canvas is shown.
  await page.getByTestId('tlab-ai-debug').check()
  await expect(page.getByTestId('ai-debug-overlay')).toBeVisible()
  // Defend: the match is rebuilt with you on the defending team (the opponents have the ball).
  await page.getByTestId('tlab-mode-defend').click()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const s = window.__FTW__!.getState()
        return s.humanTeam === 0 && s.possessionTeam === 1 && s.players[s.controlledId!]!.team === 0
      }),
    )
    .toBe(true)
  // Leave the lab from the pause menu.
  await page.keyboard.press('Escape')
  await page.getByTestId('pause-menu').getByTestId('quit').click()
  await expect(page.getByTestId('tactical-lab-open')).toBeVisible()
  expect(errors).toEqual([])
})

test('spectator mode: the computer plays both teams, the match can run faster', async ({ page }) => {
  await page.goto('/?gfx=low')
  await page.getByTestId('quick-match').click()
  await page.getByTestId('setup-role-watch').click()
  await page.getByTestId('start-match').click()
  await expect
    .poll(() => page.evaluate(() => window.__FTW__?.getState().tick ?? 0), { timeout: 15_000 })
    .toBeGreaterThan(30)
  expect(await page.evaluate(() => window.__FTW__!.getState().humanTeam)).toBeNull()
  await expect(page.getByTestId('controlled-player')).toHaveCount(0)
  await page.getByTestId('watch-speed-4').click()
  const t0 = await page.evaluate(() => window.__FTW__!.getState().tick)
  await page.waitForTimeout(2000)
  const t1 = await page.evaluate(() => window.__FTW__!.getState().tick)
  // (Real time would be about 120 ticks in 2 s.)
  expect(t1 - t0).toBeGreaterThan(200)
})

test('coach mode: from the main menu, the computer plays, the coach sets the pressing', async ({ page }) => {
  await page.goto('/?gfx=low')
  await page.getByTestId('coach-mode-open').click()
  await expect(page.getByTestId('setup-role-coach')).toHaveClass(/active/)
  await expect(page.getByTestId('setup-coach-autosubs')).toBeVisible()
  await page.getByTestId('start-match').click()
  await expect
    .poll(() => page.evaluate(() => window.__FTW__?.getState().tick ?? 0), { timeout: 15_000 })
    .toBeGreaterThan(30)
  expect(await page.evaluate(() => window.__FTW__!.getState().humanTeam)).toBeNull()
  await expect(page.getByTestId('controlled-player')).toHaveCount(0)
  await expect(page.getByTestId('watch-speed')).toHaveCount(0)
  await page.getByTestId('coach-press-high').click()
  await expect
    .poll(() => page.evaluate(() => window.__FTW__!.getState().teams[0].tactics.pressing))
    .toBe('high')
  await page.keyboard.press('Digit1')
  await expect
    .poll(() => page.evaluate(() => window.__FTW__!.getState().teams[0].tactics.pressing))
    .toBe('low')
  await expect(page.getByTestId('coach-press-low')).toHaveClass(/active/)
})

test('tournament: draw, a played match recorded, the rest simulated to the award ceremony', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('ftw.e2e')) {
      localStorage.removeItem('ftw.tournament')
      localStorage.setItem('ftw.autoReplay', 'false')
      sessionStorage.setItem('ftw.e2e', '1')
    }
  })
  await page.goto('/?gfx=low')
  await page.getByTestId('tournament-open').click()
  await expect(page.getByTestId('tournament-setup')).toBeVisible()
  await page.getByTestId('comp-euro-women').click()
  await expect(page.getByTestId('setup-group-1')).toBeVisible()
  await expect(page.getByTestId('setup-group-2')).toHaveCount(0)
  // Removing teams leaves a group too small; random teams fill it again.
  const group = page.getByTestId('setup-group-0')
  for (let i = 0; i < 3; i++) await group.locator('.tg-remove:not([disabled])').first().click()
  await expect(page.getByTestId('tournament-problem')).toBeVisible()
  await expect(page.getByTestId('tournament-start')).toBeDisabled()
  await page.getByTestId('fill-random').click()
  await expect(page.getByTestId('tournament-problem')).toHaveCount(0)
  await page.getByTestId('tournament-start').click()
  await expect(page.getByTestId('tournament-hub')).toBeVisible()
  await expect(page.getByTestId('group-table-0')).toBeVisible()

  // Play the first match: fast-forward to full time, the result goes into the tournament.
  await page.getByTestId('tournament-play').click()
  await expect(page.getByTestId('scoreboard')).toBeVisible()
  await takeKickOff(page)
  await page.evaluate(() => {
    const s = window.__FTW__!.getState()
    s.half = 2
    s.clock = 0.1
  })
  await expect(page.getByTestId('tournament-continue')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('tournament-continue').click()
  await expect(page.getByTestId('tournament-last')).toBeVisible()
  // Saved: a reload comes back to the same tournament.
  await page.reload()
  await page.getByTestId('tournament-open').click()
  await expect(page.getByTestId('tournament-last')).toBeVisible()

  // Simulate the rest (own matches too) to the ceremony.
  for (let i = 0; i < 20; i++) {
    if (await page.getByTestId('tournament-ceremony-screen').isVisible()) break
    const sim = page.getByTestId('tournament-simulate')
    if (await sim.isVisible()) await sim.click()
    else await page.getByTestId('tournament-sim-round').click()
  }
  await expect(page.getByTestId('tournament-ceremony-screen')).toBeVisible()
  await expect(page.getByTestId('podium')).toBeVisible()
  await expect(page.getByTestId('award-top-scorer')).toBeVisible()
  await page.getByTestId('ceremony-tables').click()
  await page.getByTestId('tournament-tab').getByRole('tab').nth(1).click()
  await expect(page.getByTestId('bracket')).toContainText(/Final|Finaali/)
})

test('career: a club picked, its own players in a played match, saved, the season simulated', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => localStorage.setItem('ftw.autoReplay', 'false'))
  await page.goto('/?gfx=low')
  await page.getByTestId('career-open').click()
  await expect(page.getByTestId('career-slots')).toBeVisible()
  await page.getByTestId('career-new-0').click()
  await page.getByTestId('career-club-TAM').check()
  await page.getByTestId('career-start').click()
  await expect(page.getByTestId('career-hub')).toBeVisible()
  await expect(page.getByTestId('career-table')).toContainText('Tampere Athletic')
  await page.getByTestId('career-tab').getByRole('tab').nth(3).click()
  const keeper = (
    await page.getByTestId('career-squad').locator('tbody tr').first().locator('td').nth(1).innerText()
  )
    .trim()
    .split(' ')
    .pop()!

  // Play the first match with the club's own players; the result goes into the league.
  await page.getByTestId('career-play').click()
  await expect(page.getByTestId('scoreboard')).toBeVisible()
  const onCourt = await page.evaluate(() =>
    window
      .__FTW__!.getState()
      .players.filter((p) => p.team === 0)
      .map((p) => p.profile.lastName),
  )
  expect(onCourt).toContain(keeper)
  await takeKickOff(page)
  await page.evaluate(() => {
    const s = window.__FTW__!.getState()
    s.half = 2
    s.clock = 0.1
  })
  await expect(page.getByTestId('career-continue')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('career-continue').click()
  await expect(page.getByTestId('career-last')).toBeVisible()
  // Saved in IndexedDB: a reload comes back to the same career.
  await page.reload()
  await page.getByTestId('career-open').click()
  await page.getByTestId('career-continue-0').click()
  await expect(page.getByTestId('career-last')).toBeVisible()
  await expect(page.getByTestId('career-hub')).toContainText(/Round 2 \/ 22|Kierros 2 \/ 22/)

  // Simulate the rest of the season, then the next one starts.
  await page.getByTestId('career-sim-season').click()
  await expect(page.getByTestId('career-season-over')).toBeVisible()
  await page.getByTestId('career-next-season').click()
  await expect(page.getByTestId('career-hub')).toContainText('2028-29')
  await expect(page.getByTestId('career-table')).toContainText(/Earlier seasons|Aiemmat kaudet/)
})

test('training: drills against the keeper, the rest out of play; the defending drill', async ({ page }) => {
  await page.goto('/?gfx=low')
  await page.getByTestId('training-open').click()
  await expect(page.getByTestId('training')).toBeVisible()
  const onCourt = () =>
    page.evaluate(() =>
      window
        .__FTW__!.getState()
        .players.filter((p) => !p.offCourt)
        .map((p) => `${p.team}${p.role}`)
        .sort()
        .join(','),
    )
  await expect.poll(onCourt).toBe('0ALA_R,0GK,1GK')
  await page.getByTestId('train-drill-defendOneVOne').click()
  await expect.poll(onCourt).toBe('0FIXO,0GK,1ALA_R,1GK')
  // The human defends: he controls the team without the ball.
  const ctl = await page.evaluate(() => {
    const s = window.__FTW__!.getState()
    return s.players[s.controlledId!]!.team === s.humanTeam && s.ball.lastTouchTeam !== s.humanTeam
  })
  expect(ctl).toBe(true)
  await expect.poll(() => page.getByTestId('tlab-attempts').textContent(), { timeout: 20_000 }).not.toBe('0')
})
