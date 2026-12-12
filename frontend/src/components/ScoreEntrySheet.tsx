import { useEffect, useId, useState, type FormEvent } from "react";
import { isAllowed, parsePoints } from "../game/rules";
import type { Category } from "../game/types";
import { useT } from "../i18n/I18n";

interface Props {
  playerName: string;
  category: Category;
  pending: boolean;
  onSubmit(points: number): void;
  onClose(): void;
}

/** Bottom sheet where a player types the points for one box, or crosses it out. */
export function ScoreEntrySheet({
  playerName,
  category,
  pending,
  onSubmit,
  onClose,
}: Props) {
  const { t, categoryName, hint } = useT();
  const [raw, setRaw] = useState("");
  const titleId = useId();
  const points = parsePoints(raw);
  const valid = points !== null && isAllowed(category, points);
  const showInvalid = raw.trim() !== "" && !valid;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (points !== null && valid && !pending) onSubmit(points);
  };

  return (
    <div
      className="sheet-overlay"
      data-testid="sheet-overlay"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="sheet"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-grab" aria-hidden="true" />
        <form onSubmit={submit}>
          <h2 id={titleId} className="sheet-title">
            {t("entry.title", {
              name: playerName,
              category: categoryName(category),
            })}
          </h2>
          <p className="sheet-hint">{hint(category)}</p>
          <input
            className="sheet-field"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            aria-label={t("entry.field")}
            value={raw}
            onChange={(event) => setRaw(event.target.value)}
          />
          <p className="sheet-error" role="alert">
            {showInvalid
              ? t("entry.invalid", {
                  category: categoryName(category),
                  allowed: hint(category),
                })
              : ""}
          </p>
          <div className="sheet-actions">
            <button
              type="button"
              className="sheet-cross"
              disabled={pending}
              onClick={() => onSubmit(0)}
            >
              {t("entry.cross")}
            </button>
            <button
              type="submit"
              className="sheet-mark"
              disabled={!valid || pending}
            >
              {valid ? `${t("entry.mark")} ${points}` : t("entry.mark")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
