import { useId } from 'react'
import { useEscape } from './useEscape'

interface Props {
  text: string
  yesLabel: string
  noLabel: string
  disabled?: boolean
  /** Styles the yes button as a destructive action. */
  danger?: boolean
  onYes(): void
  onNo(): void
}

/** A yes/no question in a bottom sheet; Escape or a tap outside answers no. */
export function ConfirmDialog({ text, yesLabel, noLabel, disabled = false, danger = false, onYes, onNo }: Props) {
  const titleId = useId()

  useEscape(onNo)

  return (
    <div className="sheet-overlay" data-testid="sheet-overlay" onClick={onNo}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="sheet"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-grab" aria-hidden="true" />
        <h2 id={titleId} className="sheet-title">
          {text}
        </h2>
        <div className="sheet-actions confirm-actions">
          <button type="button" className="sheet-no" onClick={onNo}>
            {noLabel}
          </button>
          <button type="button" className={danger ? 'sheet-mark danger' : 'sheet-mark'} disabled={disabled} onClick={onYes}>
            {yesLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
