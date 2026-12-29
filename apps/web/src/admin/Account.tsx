import { useState, type FormEvent, type ReactNode } from "react";
import {
  changePassword,
  errorMessage,
  logout,
  logoutAll,
  reloadMe,
  type AuthUser,
} from "./api";
import { ActionButton, ErrorBanner, JsonView, Panel } from "./ui";

/** Mon compte : profil, changement de mot de passe, déconnexion. */
export function AccountScreen({ user }: { user: AuthUser }): ReactNode {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const submitPassword = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (busy) return;
    if (newPassword.length < 10) {
      setError("Le nouveau mot de passe doit contenir au moins 10 caractères.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("La confirmation ne correspond pas au nouveau mot de passe.");
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    changePassword(currentPassword, newPassword)
      .then(() => {
        setSuccess("Mot de passe modifié. Les autres sessions ont été révoquées par l'API.");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      })
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setBusy(false));
  };

  const refreshProfile = (): void => {
    setRefreshing(true);
    reloadMe()
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setRefreshing(false));
  };

  return (
    <div className="stack">
      <Panel
        title="Profil connecté"
        description="GET /api/v1/auth/me"
        actions={
          <button type="button" className="btn btn-ghost btn-sm" onClick={refreshProfile} disabled={refreshing}>
            {refreshing ? "Actualisation…" : "Actualiser le profil"}
          </button>
        }
      >
        <div className="kv-grid">
          <div>
            <span className="kv-label">Nom</span>
            <span className="kv-value">{user.fullName}</span>
          </div>
          <div>
            <span className="kv-label">Email</span>
            <span className="kv-value">{user.email}</span>
          </div>
          <div>
            <span className="kv-label">Téléphone</span>
            <span className="kv-value">{user.phoneE164 ?? "—"}</span>
          </div>
          <div>
            <span className="kv-label">Super administrateur</span>
            <span className="kv-value">
              {user.isSuperAdmin ? (
                <span className="badge badge-green">Oui</span>
              ) : (
                <span className="badge badge-red">Non</span>
              )}
            </span>
          </div>
          <div>
            <span className="kv-label">Statut</span>
            <span className="kv-value">{user.status}</span>
          </div>
          <div>
            <span className="kv-label">Identifiant</span>
            <span className="kv-value kv-mono">{user.id}</span>
          </div>
        </div>
        <details className="json-details">
          <summary>Voir la réponse brute</summary>
          <JsonView value={user} />
        </details>
      </Panel>

      <Panel title="Changer le mot de passe" description="POST /api/v1/auth/password/change">
        <form onSubmit={submitPassword} className="narrow-form">
          <div className="form-field">
            <label htmlFor="pwd-current">Mot de passe actuel</label>
            <input
              id="pwd-current"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              disabled={busy}
            />
          </div>
          <div className="form-field">
            <label htmlFor="pwd-new">Nouveau mot de passe (10 caractères min.)</label>
            <input
              id="pwd-new"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              disabled={busy}
            />
          </div>
          <div className="form-field">
            <label htmlFor="pwd-confirm">Confirmer le nouveau mot de passe</label>
            <input
              id="pwd-confirm"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              disabled={busy}
            />
          </div>
          <ErrorBanner message={error} />
          {success ? (
            <div className="alert alert-success" role="status">
              {success}
            </div>
          ) : null}
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Modification…" : "Modifier le mot de passe"}
            </button>
          </div>
        </form>
      </Panel>

      <Panel title="Sessions" description="POST /api/v1/auth/logout et /api/v1/auth/logout-all">
        <p className="muted">
          La déconnexion révoque le refresh token courant. « Toutes les sessions » révoque tous les
          refresh tokens de votre compte (tous appareils confondus).
        </p>
        <div className="button-row">
          <ActionButton
            label="Se déconnecter"
            variant="secondary"
            onClick={() => logout()}
          />
          <ActionButton
            label="Révoquer toutes mes sessions"
            variant="danger"
            confirm="Révoquer toutes les sessions de votre compte, y compris celle-ci ?"
            onClick={() => logoutAll()}
          />
        </div>
      </Panel>
    </div>
  );
}
