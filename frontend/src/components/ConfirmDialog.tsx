import { useEffect, useId } from 'react'

interface Props {
  text: string
  yesLabel: string
  noLabel: string
  disabled?: boolean
  onYes(): void
  onNo(): void
}

/** A yes/no question in a bottom sheet; Escape or a tap outside answers no. */
export function ConfirmDialog({ text, yesLabel, noLabel, disabled = false, onYes, onNo }: Props) {
  const titleId = useId()

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onNo()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onNo])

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
        <div className="sheet-actions" style={{ marginTop: 16 }}>
          <button type="button" className="sheet-no" onClick={onNo}>
            {noLabel}
          </button>
          <button type="button" className="sheet-mark" disabled={disabled} onClick={onYes}>
            {yesLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
