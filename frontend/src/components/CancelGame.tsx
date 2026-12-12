import { useState } from 'react'
import { useT } from '../i18n/I18n'
import { ConfirmDialog } from './ConfirmDialog'

interface Props {
  onCancel(): void
  disabled?: boolean
  className?: string
}

/** The host's "Cancelar jogo" button and the question that guards it: it ends the game for everyone. */
export function CancelGame({ onCancel, disabled = false, className }: Props) {
  const { t } = useT()
  const [asking, setAsking] = useState(false)
  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={() => setAsking(true)}>
        {t('game.cancel')}
      </button>
      {asking && (
        <ConfirmDialog
          text={t('cancel.confirm')}
          yesLabel={t('game.cancel')}
          noLabel={t('cancel.no')}
          danger
          onYes={() => {
            setAsking(false)
            onCancel()
          }}
          onNo={() => setAsking(false)}
        />
      )}
    </>
  )
}
