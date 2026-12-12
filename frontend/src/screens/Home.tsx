import { useState } from "react";
import { Toast } from "../components/Toast";
import { useT, type Lang } from "../i18n/I18n";
import { normalizeCodeInput } from "../session";

const MAX_NAME = 20;
const CODE_LENGTH = 6;

interface HomeProps {
  onCreate(name: string): void;
  onJoin(code: string, name: string): void;
  onOffline(): void;
  offlineSaved: boolean;
  online: boolean;
  initialCode: string | null;
  message?: string;
}

function LangSwitch() {
  const { t, lang, setLang } = useT();
  const choices: Lang[] = ["pt", "en"];
  return (
    <div className="lang-switch" role="group" aria-label={t("lang.label")}>
      {choices.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          className={lang === l ? "lang-btn active" : "lang-btn"}
          onClick={() => setLang(l)}
        >
          {t(`lang.${l}`)}
        </button>
      ))}
    </div>
  );
}

/** The start screen: name, create or join an online game, or play offline. */
export function Home({
  onCreate,
  onJoin,
  onOffline,
  offlineSaved,
  online,
  initialCode,
  message,
}: HomeProps) {
  const { t } = useT();
  const [name, setName] = useState("");
  const [joining, setJoining] = useState(initialCode !== null);
  const [code, setCode] = useState(initialCode ?? "");
  const [dismissed, setDismissed] = useState<string | undefined>(undefined);

  const trimmed = name.trim();
  const nameOk = trimmed.length >= 1 && trimmed.length <= MAX_NAME;
  const canCreate = online && nameOk;
  const canJoin = online && nameOk && code.length === CODE_LENGTH;

  return (
    <main className="screen">
      <LangSwitch />
      <h1 className="title">{t("app.title")}</h1>
      {message !== undefined && message !== dismissed && (
        <Toast message={message} onDismiss={() => setDismissed(message)} />
      )}
      <div className="paper-card">
        <label className="field">
          <span>{t("home.name")}</span>
          <input
            value={name}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {!nameOk && <p className="hint">{t("home.nameHint")}</p>}
        {!online && <p className="hint offline-note">{t("home.noInternet")}</p>}
        <button
          type="button"
          className="btn primary"
          disabled={!canCreate}
          onClick={() => onCreate(trimmed)}
        >
          {t("home.create")}
        </button>
        {joining ? (
          <>
            <label className="field">
              <span>{t("home.code")}</span>
              <input
                value={code}
                autoCapitalize="characters"
                autoComplete="off"
                onChange={(e) => setCode(normalizeCodeInput(e.target.value))}
              />
            </label>
            <button
              type="button"
              className="btn primary"
              disabled={!canJoin}
              onClick={() => onJoin(code, trimmed)}
            >
              {t("home.enter")}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn secondary"
            disabled={!online}
            onClick={() => setJoining(true)}
          >
            {t("home.join")}
          </button>
        )}
        <button type="button" className="btn secondary" onClick={onOffline}>
          {offlineSaved ? t("home.continueOffline") : t("home.offline")}
        </button>
      </div>
    </main>
  );
}
