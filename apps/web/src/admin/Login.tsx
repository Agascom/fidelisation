import { useState, type FormEvent } from "react";
import { errorMessage, login } from "./api";
import { ErrorBanner } from "./ui";

/** Écran de connexion de l'espace Super Admin. */
export function LoginScreen() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent<HTMLFormElement>): void => {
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
          Connectez-vous avec un compte super administrateur pour gérer les salons, abonnements et
          tous les endpoints de l'API.
        </p>
        <form onSubmit={submit} className="login-form">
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
