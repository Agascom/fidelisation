import type { ReactNode } from "react";
import { getApiUrl } from "./api";
import { ErrorBanner, JsonView, Panel, Spinner, navigate, useApi } from "./ui";

/** Système : état des routes de santé et accès à la documentation OpenAPI. */
export function SystemScreen(): ReactNode {
  const apiUrl = getApiUrl();
  const health = useApi<unknown>("/health");
  const healthDb = useApi<unknown>("/health/db");

  const renderProbe = (
    title: string,
    path: string,
    probe: ReturnType<typeof useApi<unknown>>
  ): ReactNode => (
    <Panel
      title={title}
      description={`GET ${path}`}
      actions={
        <button type="button" className="btn btn-ghost btn-sm" onClick={probe.reload} disabled={probe.loading}>
          {probe.loading ? "Test…" : "Retester"}
        </button>
      }
    >
      {probe.error ? <ErrorBanner message={probe.error} /> : null}
      {probe.loading && probe.data === null ? <Spinner /> : null}
      {probe.data !== null ? (
        <>
          <div className="alert alert-success">Service disponible</div>
          <JsonView value={probe.data} />
        </>
      ) : null}
    </Panel>
  );

  return (
    <div className="stack">
      <Panel
        title="Outils avancés"
        description="Réservé aux besoins techniques (développement, intégration, diagnostic)."
      >
        <div className="button-row">
          <button type="button" className="btn btn-primary" onClick={() => navigate("#admin/api")}>
            Ouvrir l'explorateur d'API
          </button>
        </div>
        <p className="muted">
          L'explorateur liste tous les endpoints de l'API et permet de les appeler. Pour créer un
          autre super administrateur ou réinitialiser un mot de passe, utilisez la commande{" "}
          <code>pnpm superadmin</code> sur le serveur.
        </p>
      </Panel>

      <Panel
        title="Point d'accès API"
        description="Défini par apps/web/dist/config.js, la variable VITE_PUBLIC_API_URL au build, ou l'écran de connexion."
      >
        <div className="kv-grid">
          <div>
            <span className="kv-label">URL de base de l'API</span>
            <span className="kv-value kv-mono">{apiUrl}</span>
          </div>
          <div>
            <span className="kv-label">Documentation interactive</span>
            <span className="kv-value">
              <a href={`${apiUrl}/docs`} target="_blank" rel="noreferrer">
                {apiUrl}/docs ↗
              </a>
            </span>
          </div>
          <div>
            <span className="kv-label">Spécification OpenAPI 3.1</span>
            <span className="kv-value">
              <a href={`${apiUrl}/openapi.json`} target="_blank" rel="noreferrer">
                {apiUrl}/openapi.json ↗
              </a>
            </span>
          </div>
        </div>
        <p className="muted">
          Les routes cron internes (<code>/internal/cron/*</code>) et worker (<code>/internal/worker/*</code>)
          ne sont pas appelables depuis le navigateur : elles exigent le secret cron ou une signature HMAC.
        </p>
      </Panel>

      {renderProbe("Santé du processus API", "/health", health)}
      {renderProbe("Santé de la base PostgreSQL", "/health/db", healthDb)}
    </div>
  );
}
