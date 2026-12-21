import gamepadEn from '../../docs/images/controls-gamepad-en.svg?url'
import gamepadFi from '../../docs/images/controls-gamepad-fi.svg?url'
import keyboardEn from '../../docs/images/controls-keyboard-en.svg?url'
import keyboardFi from '../../docs/images/controls-keyboard-fi.svg?url'
import { EXPERIMENT } from '../simulation/SimulationConfig'
import { useEffect, useRef, useState } from 'react'
import { GameSession } from './GameSession'
import { GamepadMenu } from '../input/GamepadMenu'
import { KeyBindingsPanel } from '../ui/menus/KeyBindingsPanel'
import { CameraLab } from '../ui/menus/CameraLab'
import { TacticalLab } from '../ui/menus/TacticalLab'
import { RoutineEditor } from '../ui/menus/RoutineEditor'
import { RotationEditor } from '../ui/menus/RotationEditor'
import { PauseLineupEditor, SubstitutionsPanel } from '../ui/menus/SubstitutionsPanel'
import { DialogTabs } from '../ui/menus/DialogTabs'
import { TacticsSelect } from '../ui/menus/TacticsSelect'
import { TacticalEditor } from '../ui/menus/TacticalEditor'
import { PlayerScaleSelect } from '../ui/menus/PlayerScaleSelect'
import { CAMERA_PRESET_ORDER, type CameraPresetId } from '../camera/CameraSettings'
import { GRAPHICS_PRESET_ORDER, type GraphicsPreset } from '../rendering/ThreeRenderer'
import { Hud, ControlsPanel } from '../ui/hud/Hud'
import { ReplayOverlay } from '../ui/hud/ReplayOverlay'
import { HalfTime, MatchEnd } from '../ui/hud/MatchEnd'
import { QuickMatchSetupScreen } from '../ui/menus/QuickMatchSetup'
import { TournamentScreen } from '../ui/menus/TournamentScreen'
import { CareerScreen } from '../ui/menus/CareerScreen'
import { useCareer } from '../ui/careerStore'
import { AppDataSection, EditionNote, QuitButton } from '../ui/menus/AppDataSection'
import { useTournament } from '../ui/tournamentStore'
import { MATCH_SEED_BASE, useUi } from '../ui/store'
import { useT } from '../ui/useT'
import {
  DEFENSIVE_SWITCH_MODES,
  PASS_ASSIST_MODES,
  type DefensiveSwitchMode,
  type PassAssistMode,
} from '../simulation/ControlOptions'
import type { TranslationKey } from '../localization/i18n'

export function App() {
  const screen = useUi((s) => s.screen)
  useEffect(() => new GamepadMenu().start(), [])
  if (screen === 'title') return <TitleScreen />
  if (screen === 'setup') return <QuickMatchSetupScreen />
  if (screen === 'tournament') return <TournamentScreen />
  if (screen === 'career') return <CareerScreen />
  return <MatchScreen />
}

function LanguageSwitch() {
  const lang = useUi((s) => s.lang)
  const setLang = useUi((s) => s.setLang)
  const t = useT()
  return (
    <div className="lang-switch" role="group" aria-label={t('menu.language')}>
      {(['fi', 'en'] as const).map((l) => (
        <button key={l} className={l === lang ? 'active' : ''} onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

/** Control settings. Changes apply to a running match immediately and are remembered. */
function SettingsPanel() {
  const t = useT()
  const controls = useUi((s) => s.controls)
  const setControls = useUi((s) => s.setControls)
  const keepUp = useUi((s) => s.keepAttackingUp)
  const autoReplay = useUi((s) => s.autoReplay)
  const setAutoReplay = useUi((s) => s.setAutoReplay)
  const setKeepUp = useUi((s) => s.setKeepAttackingUp)
  const camera = useUi((s) => s.cameraPreset)
  const setCamera = useUi((s) => s.setCameraPreset)
  const showRadar = useUi((s) => s.showRadar)
  const setShowRadar = useUi((s) => s.setShowRadar)
  const vibration = useUi((s) => s.vibration)
  const setVibration = useUi((s) => s.setVibration)
  const graphics = useUi((s) => s.graphics)
  const setGraphics = useUi((s) => s.setGraphics)
  const volume = useUi((s) => s.volume)
  const setVolume = useUi((s) => s.setVolume)
  return (
    <div className="settings-panel dialog-cols">
      <section className="dialog-section">
        <h3>{t('settings.gameplay')}</h3>
        <label className="setting-row">
          <span>{t('settings.defensiveSwitch')}</span>
          <select
            data-testid="setting-defensive-switch"
            value={controls.defensiveSwitch}
            onChange={(e) => setControls({ defensiveSwitch: e.target.value as DefensiveSwitchMode })}
          >
            {DEFENSIVE_SWITCH_MODES.map((m) => (
              <option key={m} value={m}>
                {t(`settings.defensiveSwitch.${m}` as TranslationKey)}
              </option>
            ))}
          </select>
        </label>
        <p className="setting-help">
          {t(`settings.defensiveSwitch.${controls.defensiveSwitch}.help` as TranslationKey)}
        </p>
        <label className="setting-row">
          <span>{t('settings.passAssist')}</span>
          <select
            data-testid="setting-pass-assist"
            value={controls.passAssist}
            onChange={(e) => setControls({ passAssist: e.target.value as PassAssistMode })}
          >
            {PASS_ASSIST_MODES.map((m) => (
              <option key={m} value={m}>
                {t(`settings.passAssist.${m}` as TranslationKey)}
              </option>
            ))}
          </select>
        </label>
        <p className="setting-help">
          {t(`settings.passAssist.${controls.passAssist}.help` as TranslationKey)}
        </p>
        <label className="setup-check">
          <input
            type="checkbox"
            data-testid="setting-celebration"
            checked={controls.goalCelebration}
            onChange={(e) => setControls({ goalCelebration: e.target.checked })}
          />
          <span>{t('settings.goalCelebration')}</span>
        </label>
        <label className="setup-check">
          <input
            type="checkbox"
            data-testid="setting-keep-up"
            checked={keepUp}
            onChange={(e) => setKeepUp(e.target.checked)}
          />
          <span>{t('settings.keepAttackingUp')}</span>
        </label>
        <label className="setup-check">
          <input
            type="checkbox"
            data-testid="setting-auto-replay"
            checked={autoReplay}
            onChange={(e) => setAutoReplay(e.target.checked)}
          />
          <span>{t('settings.autoReplay')}</span>
        </label>
      </section>
      <section className="dialog-section">
        <h3>{t('settings.display')}</h3>
        <label className="setting-row">
          <span>{t('settings.volume')}</span>
          <span className="setting-volume">
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              data-testid="setting-volume"
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
            />
            <span>{volume === 0 ? t('settings.volume.off') : `${Math.round(volume * 100)} %`}</span>
          </span>
        </label>
        <label className="setting-row">
          <span>{t('settings.playerScale')}</span>
          <PlayerScaleSelect />
        </label>
        <label className="setting-row">
          <span>{t('settings.camera')}</span>
          <select
            data-testid="setting-camera"
            value={camera}
            onChange={(e) => setCamera(e.target.value as CameraPresetId)}
          >
            {CAMERA_PRESET_ORDER.map((c) => (
              <option key={c} value={c}>
                {t(`camera.${c}` as TranslationKey)}
              </option>
            ))}
          </select>
        </label>
        <label className="setup-check">
          <input
            type="checkbox"
            data-testid="setting-radar"
            checked={showRadar}
            onChange={(e) => setShowRadar(e.target.checked)}
          />
          <span>{t('settings.radar')}</span>
        </label>
        {EXPERIMENT.vibration && (
          <label className="setup-check">
            <input
              type="checkbox"
              data-testid="setting-vibration"
              checked={vibration}
              onChange={(e) => setVibration(e.target.checked)}
            />
            <span>{t('settings.vibration')}</span>
          </label>
        )}
        <label className="setting-row">
          <span>{t('settings.graphics')}</span>
          <select
            data-testid="setting-graphics"
            value={graphics}
            onChange={(e) => setGraphics(e.target.value as GraphicsPreset)}
          >
            {GRAPHICS_PRESET_ORDER.map((g) => (
              <option key={g} value={g}>
                {t(`settings.graphics.${g}` as TranslationKey)}
              </option>
            ))}
          </select>
        </label>
        <p className="setting-help">{t('settings.graphics.help')}</p>
      </section>
    </div>
  )
}

/** Key bindings next to the full controls list. */
function ControlsTab() {
  return (
    <div className="dialog-cols controls-tab">
      <KeyBindingsPanel />
      <ControlsPanel />
      <ControlsPictures />
    </div>
  )
}

const CONTROLS_PICTURES = {
  en: { gamepad: gamepadEn, keyboard: keyboardEn },
  fi: { gamepad: gamepadFi, keyboard: keyboardFi },
} as const

/** The gamepad and keyboard drawn with what every button does (X1.9, `tools/controls_svg.py`). */
function ControlsPictures() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const pics = CONTROLS_PICTURES[lang]
  return (
    <section className="dialog-section controls-pictures" data-testid="controls-pictures">
      <h3>{t('controls.pictures')}</h3>
      <img src={pics.gamepad} alt={t('controls.gamepadAlt')} />
      <img src={pics.keyboard} alt={t('controls.keyboardAlt')} />
    </section>
  )
}

type MenuTab = 'tactics' | 'editor' | 'subs' | 'lineup' | 'settings' | 'controls'
const TITLE_TABS = [
  { id: 'settings', label: 'settings.title' },
  { id: 'controls', label: 'controls.title' },
] as const satisfies readonly { id: MenuTab; label: TranslationKey }[]
const PAUSE_TABS = [
  { id: 'tactics', label: 'tab.tactics' },
  { id: 'editor', label: 'tab.editor' },
  { id: 'subs', label: 'subs.title' },
  { id: 'lineup', label: 'tab.lineup' },
  ...TITLE_TABS,
] as const satisfies readonly { id: MenuTab; label: TranslationKey }[]
/** The tabs shown when the menus open again (kept for the session). */
let lastTitleTab: MenuTab = 'settings'
let lastPauseTab: MenuTab = 'tactics'

function useMenuTab(initial: MenuTab, remember: (t: MenuTab) => void): [MenuTab, (t: MenuTab) => void] {
  const [tab, setTab] = useState(initial)
  return [
    tab,
    (id) => {
      remember(id)
      setTab(id)
    },
  ]
}

function TitleScreen() {
  const t = useT()
  const openSetup = useUi((s) => s.openSetup)
  const openLab = useUi((s) => s.openLab)
  const openTraining = useUi((s) => s.openTraining)
  const openTournament = useTournament((s) => s.open)
  const openCareer = useCareer((s) => s.open)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' && (e.target as HTMLElement | null)?.tagName !== 'BUTTON') openSetup()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openSetup])
  const [tab, setTab] = useMenuTab(lastTitleTab, (id) => (lastTitleTab = id))
  return (
    <div className="title-screen">
      <div className="dialog title-card" data-menu>
        <header className="dialog-header">
          <div>
            <h1>{t('app.title')}</h1>
            <p className="subtitle">{t('app.subtitle')}</p>
          </div>
          <LanguageSwitch />
        </header>
        <div className="menu-layout">
          <nav className="menu-actions">
            <button className="primary" data-testid="quick-match" autoFocus onClick={openSetup}>
              {t('menu.quickMatch')}
            </button>
            <button data-testid="career-open" onClick={openCareer}>
              {t('menu.career')}
            </button>
            <button data-testid="tournament-open" onClick={openTournament}>
              {t('menu.tournament')}
            </button>
            <button
              data-testid="coach-mode-open"
              onClick={() => {
                // Coach mode (M8): the Quick Match setup with the coach role picked.
                useUi.getState().setQuickMatch({ coach: true, spectate: false })
                openSetup()
              }}
            >
              {t('menu.coach')}
            </button>
            <button data-testid="training-open" onClick={() => openTraining()}>
              {t('menu.training')}
            </button>
            <button data-testid="tactical-lab-open" onClick={openLab}>
              {t('menu.tacticalLab')}
            </button>
            <QuitButton />
            <p className="note">{t('menu.prototypeNote')}</p>
            <EditionNote />
          </nav>
          <div className="menu-content">
            <DialogTabs tabs={TITLE_TABS} value={tab} onChange={setTab} testId="title-tab" />
            <div className="dialog-body">
              {tab === 'settings' && (
                <>
                  <SettingsPanel />
                  <AppDataSection />
                </>
              )}
              {tab === 'controls' && <ControlsTab />}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function MatchScreen() {
  const containerRef = useRef<HTMLDivElement>(null)
  const matchKey = useUi((s) => s.matchKey)
  const paused = useUi((s) => s.paused)
  const replay = useUi((s) => s.replay !== null)
  const result = useUi((s) => s.result)
  const halftime = useUi((s) => s.halftime !== null)
  const labOpen = useUi((s) => s.cameraLabOpen)
  const routineEditor = useUi((s) => s.routineEditorOpen)
  const rotationEditor = useUi((s) => s.rotationEditorOpen)
  const tacticalLab = useUi((s) => s.lab !== null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const session = new GameSession(el, MATCH_SEED_BASE + matchKey)
    return () => session.dispose()
  }, [matchKey])

  return (
    <div className={tacticalLab ? 'match-screen in-lab' : 'match-screen'}>
      <div className="viewport" ref={containerRef} />
      <Hud />
      {replay && <ReplayOverlay />}
      {tacticalLab && !paused && !routineEditor && !rotationEditor && <TacticalLab />}
      {tacticalLab && !paused && routineEditor && <RoutineEditor />}
      {tacticalLab && !paused && rotationEditor && !routineEditor && <RotationEditor />}
      {labOpen && !result && !tacticalLab && <CameraLab />}
      {result ? <MatchEnd /> : halftime ? <HalfTime /> : paused && <PauseMenu />}
    </div>
  )
}

function PauseMenu() {
  const t = useT()
  const setPaused = useUi((s) => s.setPaused)
  const restartMatch = useUi((s) => s.restartMatch)
  const startReplay = useUi((s) => s.startReplay)
  const quitToTitle = useUi((s) => s.quitToTitle)
  // A tournament match left from the pause menu goes back to the tournament (it can be played again).
  const inTournament = useTournament((s) => s.playing !== null)
  const leaveMatch = useTournament((s) => s.leaveMatch)
  // ...and a career match to the career.
  const inCareer = useCareer((s) => s.playing !== null)
  const leaveCareerMatch = useCareer((s) => s.leaveMatch)
  const quit = inCareer ? leaveCareerMatch : inTournament ? leaveMatch : quitToTitle
  const labOpen = useUi((s) => s.cameraLabOpen)
  const toggleLab = useUi((s) => s.toggleCameraLab)
  const inTacticalLab = useUi((s) => s.lab !== null)
  const openLab = () => {
    if (!labOpen) toggleLab()
  }
  const [chosen, setTab] = useMenuTab(lastPauseTab, (id) => (lastPauseTab = id))
  // The Tactical Lab has no match to manage: only the settings tabs.
  const tabs = inTacticalLab ? TITLE_TABS : PAUSE_TABS
  const tab = tabs.some((x) => x.id === chosen) ? chosen : tabs[0].id
  return (
    <div className="pause-overlay" data-testid="pause-menu" data-menu>
      <div className="dialog pause-card">
        <header className="dialog-header">
          <h2>{t('menu.paused')}</h2>
          <LanguageSwitch />
        </header>
        <div className="menu-layout">
          <nav className="menu-actions">
            <button className="primary" autoFocus onClick={() => setPaused(false)}>
              {t('menu.resume')}
            </button>
            <button data-testid="open-replay" onClick={() => startReplay('manual')}>
              {t('menu.replay')}
            </button>
            {!inTacticalLab && <button onClick={restartMatch}>{t('menu.restart')}</button>}
            {!inTacticalLab && (
              <button
                data-testid="open-camera-lab"
                onClick={() => {
                  openLab()
                  setPaused(false)
                }}
              >
                {t('menu.cameraLab')}
              </button>
            )}
            <button data-testid="quit" onClick={quit}>
              {t(
                inTacticalLab
                  ? 'menu.quitLab'
                  : inTournament || inCareer
                    ? 'tournament.leaveMatch'
                    : 'menu.quit',
              )}
            </button>
          </nav>
          <div className="menu-content">
            <DialogTabs tabs={tabs} value={tab} onChange={setTab} testId="pause-tab" />
            <div className="dialog-body">
              {tab === 'tactics' && <TacticsSelect />}
              {tab === 'editor' && <TacticalEditor />}
              {tab === 'subs' && <SubstitutionsPanel />}
              {tab === 'lineup' && <PauseLineupEditor />}
              {tab === 'settings' && <SettingsPanel />}
              {tab === 'controls' && <ControlsTab />}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
