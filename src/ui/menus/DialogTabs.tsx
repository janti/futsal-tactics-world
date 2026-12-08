import type { TranslationKey } from '../../localization/i18n'
import { useT } from '../useT'

/**
 * Tab buttons of a dialog. Only the active tab's content is rendered by the caller, so keyboard and
 * gamepad navigation (`data-menu`) never lands on a hidden control. Every tab has the same weight, so
 * switching tabs never changes the dialog's size.
 */
export function DialogTabs<T extends string>(props: {
  tabs: readonly { id: T; label: TranslationKey }[]
  value: T
  onChange(id: T): void
  testId: string
}) {
  const t = useT()
  return (
    <div className="dialog-tabs" role="tablist" data-testid={props.testId}>
      {props.tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={tab.id === props.value}
          data-testid={`${props.testId}-${tab.id}`}
          className={tab.id === props.value ? 'active' : ''}
          onClick={() => props.onChange(tab.id)}
        >
          {t(tab.label)}
        </button>
      ))}
    </div>
  )
}
