import type { ReactNode } from "react";
import { API_URL } from "./api";
import { ErrorBanner, JsonView, Panel, Spinner, useApi } from "./ui";

/** Système : état des routes de santé et accès à la documentation OpenAPI. */
export function SystemScreen(): ReactNode {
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
      <Panel title="Point d'accès API" description="Configuré via VITE_PUBLIC_API_URL au build du frontend.">
        <div className="kv-grid">
          <div>
            <span className="kv-label">URL de base de l'API</span>
            <span className="kv-value kv-mono">{API_URL}</span>
          </div>
          <div>
            <span className="kv-label">Documentation interactive</span>
            <span className="kv-value">
              <a href={`${API_URL}/docs`} target="_blank" rel="noreferrer">
                {API_URL}/docs ↗
              </a>
            </span>
          </div>
          <div>
            <span className="kv-label">Spécification OpenAPI 3.1</span>
            <span className="kv-value">
              <a href={`${API_URL}/openapi.json`} target="_blank" rel="noreferrer">
                {API_URL}/openapi.json ↗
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
