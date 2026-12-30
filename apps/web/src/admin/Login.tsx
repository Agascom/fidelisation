import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ApiError,
  errorMessage,
  getApiUrl,
  getSetupStatus,
  login,
  setApiUrl,
  setupSuperAdmin,
} from "./api";
import { ErrorBanner } from "./ui";

type LoginMode = "checking" | "login" | "setup";

const SETUP_CHECK_TIMEOUT_MS = 8000;

/**
 * Écran d'entrée de l'espace Super Admin.
 * - Première installation (aucun super admin en base) : formulaire de création du compte.
 * - Sinon : formulaire de connexion classique.
 * - L'adresse de l'API est configurable ici sans reconstruire le site.
 */
export function LoginScreen() {
  const [mode, setMode] = useState<LoginMode>("checking");
  const [checkNonce, setCheckNonce] = useState(0);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [setupEmail, setSetupEmail] = useState("");
  const [setupPassword, setSetupPassword] = useState("");
  const [setupConfirm, setSetupConfirm] = useState("");
  const [apiUrlInput, setApiUrlInput] = useState(() => getApiUrl());
  const [showApiConfig, setShowApiConfig] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    setMode("checking");

    const timeout = new Promise<never>((_, reject) => {
      timer = window.setTimeout(
        () => reject(new Error("Le serveur ne répond pas (délai dépassé).")),
        SETUP_CHECK_TIMEOUT_MS
      );
    });

    Promise.race([getSetupStatus(), timeout])
      .then((status) => {
        if (!cancelled) setMode(status.needsSetup ? "setup" : "login");
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setMode("login");
        if (err instanceof ApiError && err.status === 404) {
          setError(
            `L'API FideliSalon (${getApiUrl()}) ne connaît pas la route de première installation : l'API déployée n'est pas à jour. Redéployez le bundle API, ou connectez-vous si le compte existe déjà.`
          );
        } else {
          setError(errorMessage(err));
        }
        setShowApiConfig(true);
      })
      .finally(() => {
        window.clearTimeout(timer);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [checkNonce]);

  const submitLogin = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (busy) return;
    if (!identifier.trim() || !password) {
      setError("Renseignez votre identifiant (email ou téléphone) et votre mot de passe.");
      return;
    }
    setBusy(true);
    setError(null);
    login(identifier.trim(), password)
      .catch((err: unknown) => {
        setError(errorMessage(err));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const submitSetup = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (busy) return;
    if (!fullName.trim() || !setupEmail.trim() || !setupPassword) {
      setError("Renseignez votre nom, votre email et un mot de passe.");
      return;
    }
    if (setupPassword.length < 10) {
      setError("Le mot de passe doit contenir au moins 10 caractères.");
      return;
    }
    if (setupPassword !== setupConfirm) {
      setError("Les deux mots de passe ne correspondent pas.");
      return;
    }
    setBusy(true);
    setError(null);
    setupSuperAdmin({ fullName: fullName.trim(), email: setupEmail.trim(), password: setupPassword })
      .catch((err: unknown) => {
        setError(errorMessage(err));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const applyApiUrl = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const value = apiUrlInput.trim();
    if (value && !/^https?:\/\//i.test(value)) {
      setError("L'adresse de l'API doit commencer par http:// ou https://.");
      return;
    }
    setApiUrl(value);
    setError(null);
    setShowApiConfig(false);
    setCheckNonce((nonce) => nonce + 1);
  };

  const apiConfig: ReactNode = showApiConfig ? (
    <form className="api-config" onSubmit={applyApiUrl}>
      <label htmlFor="api-url-input">Adresse de l'API</label>
      <p className="muted">
        Par exemple <code>https://api.mondomaine.com</code>. Laissez vide pour revenir à l'adresse
        par défaut.
      </p>
      <input
        id="api-url-input"
        type="url"
        placeholder="https://api.mondomaine.com"
        value={apiUrlInput}
        onChange={(event) => setApiUrlInput(event.target.value)}
        disabled={busy}
      />
      <button type="submit" className="btn btn-secondary btn-sm" disabled={busy}>
        Enregistrer et réessayer
      </button>
    </form>
  ) : null;

  const footer = (
    <>
      <p className="login-footer">
        <a href="./">← Retour à la carte client</a>
        {" · "}
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setApiUrlInput(getApiUrl());
            setShowApiConfig((visible) => !visible);
          }}
        >
          {showApiConfig ? "Masquer l'adresse de l'API" : "Configurer l'adresse de l'API"}
        </button>
      </p>
      {apiConfig}
    </>
  );

  if (mode === "checking") {
    return (
      <div className="login-page">
        <div className="login-card">
          <div className="login-brand">
            <span className="brand-mark">F</span>
            <div>
              <h1>FideliSalon</h1>
              <p className="muted">Console Super Admin</p>
            </div>
          </div>
          <p className="login-intro">Vérification de l'installation…</p>
          <p className="login-intro muted">
            API : <code>{getApiUrl()}</code>
          </p>
          {footer}
        </div>
      </div>
    );
  }

  if (mode === "setup") {
    return (
      <div className="login-page">
        <div className="login-card">
          <div className="login-brand">
            <span className="brand-mark">F</span>
            <div>
              <h1>FideliSalon</h1>
              <p className="muted">Première installation</p>
            </div>
          </div>
          <p className="login-intro">
            Aucun compte super administrateur n'existe encore. Créez le vôtre pour commencer à
            gérer les salons, les abonnements et toute la plateforme.
          </p>
          <form onSubmit={submitSetup} className="login-form">
            <div className="form-field">
              <label htmlFor="setup-name">Nom complet</label>
              <input
                id="setup-name"
                type="text"
                autoComplete="name"
                placeholder="Votre nom"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                disabled={busy}
              />
            </div>
            <div className="form-field">
              <label htmlFor="setup-email">Email</label>
              <input
                id="setup-email"
                type="email"
                autoComplete="username"
                placeholder="admin@exemple.ga"
                value={setupEmail}
                onChange={(event) => setSetupEmail(event.target.value)}
                disabled={busy}
              />
            </div>
            <div className="form-field">
              <label htmlFor="setup-password">Mot de passe (10 caractères minimum)</label>
              <input
                id="setup-password"
                type="password"
                autoComplete="new-password"
                placeholder="••••••••••"
                value={setupPassword}
                onChange={(event) => setSetupPassword(event.target.value)}
                disabled={busy}
              />
            </div>
            <div className="form-field">
              <label htmlFor="setup-confirm">Confirmer le mot de passe</label>
              <input
                id="setup-confirm"
                type="password"
                autoComplete="new-password"
                placeholder="••••••••••"
                value={setupConfirm}
                onChange={(event) => setSetupConfirm(event.target.value)}
                disabled={busy}
              />
            </div>
            <ErrorBanner message={error} />
            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy ? "Création…" : "Créer mon compte et ouvrir la console"}
            </button>
          </form>
          {footer}
        </div>
      </div>
    );
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <span className="brand-mark">F</span>
          <div>
            <h1>FideliSalon</h1>
            <p className="muted">Console Super Admin</p>
          </div>
        </div>
        <p className="login-intro">
          Connectez-vous avec votre compte super administrateur pour gérer les salons, les
          abonnements et toute la plateforme.
        </p>
        <form onSubmit={submitLogin} className="login-form">
          <div className="form-field">
            <label htmlFor="login-identifier">Email ou téléphone</label>
            <input
              id="login-identifier"
              type="text"
              autoComplete="username"
              placeholder="admin@exemple.ga"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              disabled={busy}
            />
          </div>
          <div className="form-field">
            <label htmlFor="login-password">Mot de passe</label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••••"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={busy}
            />
          </div>
          <ErrorBanner message={error} />
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? "Connexion…" : "Se connecter"}
          </button>
        </form>
        {footer}
      </div>
    </div>
  );
}
