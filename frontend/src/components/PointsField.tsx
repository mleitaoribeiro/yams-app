import { parseAllowed } from '../game/rules'
import type { Category } from '../game/types'
import { useT } from '../i18n/I18n'

interface Props {
  category: Category
  value: string
  onChange(value: string): void
}

/** The points input of a box without a fixed score, with its hint and the reason a value is refused. */
export function PointsField({ category, value, onChange }: Props) {
  const { t, categoryName, hint } = useT()
  const showInvalid = value.trim() !== '' && parseAllowed(category, value) === null

  return (
    <>
      <p className="sheet-hint">{hint(category)}</p>
      <input
        className="sheet-field"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        autoFocus
        aria-label={t('entry.field')}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <p className="sheet-error" role="alert">
        {showInvalid ? t('entry.invalid', { category: categoryName(category), allowed: hint(category) }) : ''}
      </p>
    </>
  )
}
