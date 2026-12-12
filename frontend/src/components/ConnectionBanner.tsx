import { useT } from '../i18n/I18n'

/** Red strip shown at the top while the live connection is down. */
export function ConnectionBanner() {
  const { t } = useT()
  return (
    <div role="status" className="banner">
      {t('banner.reconnecting')}
    </div>
  )
}
