import { useEffect, useState } from 'react'
import { platform } from '../../platform'
import {
  applySettingsImport,
  buildSettingsExport,
  exportFileName,
  parseSettingsImport,
} from '../../platform/settingsTransfer'
import type { TranslationKey } from '../../localization/i18n'
import { useT } from '../useT'

/** Title-screen settings: fullscreen, export and import of the stored game data (both editions). */
export function AppDataSection() {
  const t = useT()
  const [fullscreen, setFullscreen] = useState(() => platform.isFullscreen())
  const [message, setMessage] = useState<{ key: TranslationKey; error: boolean } | null>(null)
  useEffect(() => platform.onFullscreenChange(setFullscreen), [])

  const exportNow = async () => {
    const ok = await platform.exportFile(
      exportFileName(),
      buildSettingsExport(platform.storage, platform.appInfo().version),
    )
    setMessage(
      ok ? { key: 'settings.export.done', error: false } : { key: 'settings.export.failed', error: true },
    )
  }
  const importNow = async () => {
    setMessage(null)
    const text = await platform.importFile()
    if (text === null) return
    const result = parseSettingsImport(text)
    if (!result.ok) {
      setMessage({
        key: result.reason === 'version' ? 'settings.import.version' : 'settings.import.invalid',
        error: true,
      })
      return
    }
    if (!window.confirm(t('settings.import.confirm'))) return
    applySettingsImport(platform.storage, result.data)
    // Every store reads its data at start-up: reload once the changes have reached the storage.
    setTimeout(() => location.reload(), 50)
  }

  return (
    <section className="dialog-section" data-testid="app-data">
      <h3>{t('settings.app')}</h3>
      <label className="setup-check">
        <input
          type="checkbox"
          data-testid="setting-fullscreen"
          checked={fullscreen}
          onChange={(e) => void platform.setFullscreen(e.target.checked)}
        />
        <span>{t('settings.fullscreen')}</span>
      </label>
      {platform.kind === 'desktop' && <p className="setting-help">{t('settings.fullscreen.help')}</p>}
      <div className="app-data-buttons">
        <button data-testid="settings-export" onClick={() => void exportNow()}>
          {t('settings.export')}
        </button>
        <button data-testid="settings-import" onClick={() => void importNow()}>
          {t('settings.import')}
        </button>
      </div>
      <p className="setting-help">{t('settings.transfer.help')}</p>
      {message && (
        <p
          className={message.error ? 'setting-help error' : 'setting-help'}
          role="status"
          data-testid="app-data-message"
        >
          {t(message.key)}
        </p>
      )}
    </section>
  )
}

/** "Desktop Edition · v0.1.0" in the main menu (both editions). */
export function EditionNote() {
  const t = useT()
  const { kind, version } = platform.appInfo()
  return (
    <p className="note edition" data-testid="edition">
      {t(kind === 'desktop' ? 'menu.edition.desktop' : 'menu.edition.browser')} · v{version}
    </p>
  )
}

/** Quit, only in the desktop edition (a browser tab is closed by the browser). */
export function QuitButton() {
  const t = useT()
  if (!platform.quit) return null
  return (
    <button data-testid="quit" onClick={() => platform.quit?.()}>
      {t('menu.quitApp')}
    </button>
  )
}
