import { useT } from "../i18n/I18n";

/** A dismissible error message bar. */
export function Toast({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss: () => void;
}) {
  const { t } = useT();
  return (
    <div role="alert" className="toast">
      <span>{message}</span>
      <button
        type="button"
        className="toast-close"
        aria-label={t("toast.dismiss")}
        onClick={onDismiss}
      >
        ×
      </button>
    </div>
  );
}
