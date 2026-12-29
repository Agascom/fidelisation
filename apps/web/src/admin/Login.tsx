import { useEffect, useState, type FormEvent } from "react";
import { errorMessage, getSetupStatus, login, setupSuperAdmin } from "./api";
import { ErrorBanner } from "./ui";

type LoginMode = "checking" | "login" | "setup";

/**
 * Écran d'entrée de l'espace Super Admin.
 * - Première installation (aucun super admin en base) : formulaire de création du compte.
 * - Sinon : formulaire de connexion classique.
 */
export function LoginScreen() {
  const [mode, setMode] = useState<LoginMode>("checking");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [setupEmail, setSetupEmail] = useState("");
  const [setupPassword, setSetupPassword] = useState("");
  const [setupConfirm, setSetupConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getSetupStatus()
      .then((status) => {
        if (!cancelled) setMode(status.needsSetup ? "setup" : "login");
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setMode("login");
        setError(
          `Impossible de vérifier si la plateforme est déjà installée : ${errorMessage(err)}`
        );
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
          <p className="login-footer">
            <a href="./">← Retour à la carte client</a>
          </p>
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
        <p className="login-footer">
          <a href="./">← Retour à la carte client</a>
        </p>
      </div>
    </div>
  );
}
