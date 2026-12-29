import type { ReactNode } from "react";
import { ResourcePanel } from "./forms";
import { ErrorBanner, JsonView, Panel, Spinner, StatCard, isRecord, navigate, useApi } from "./ui";

const STAT_LABELS: Record<string, string> = {
  salons: "Salons",
  clients: "Clients",
  staff: "Membres d'équipe",
  visits: "Visites",
  revenueXaf: "Chiffre d'affaires (FCFA)",
  activeSubscriptions: "Abonnements actifs",
  subscriptions: "Abonnements",
};

/** Vue d'ensemble : statistiques globales (super admin) et classement par salon. */
export function OverviewScreen(): ReactNode {
  const globalStats = useApi<unknown>("/api/v1/admin/stats/global");

  const numericEntries: Array<[string, number]> = isRecord(globalStats.data)
    ? Object.entries(globalStats.data).filter((entry): entry is [string, number] => typeof entry[1] === "number")
    : [];

  return (
    <div className="stack">
      <div className="hero-panel">
        <div>
          <h2>Vue d'ensemble de la plateforme</h2>
          <p className="muted">
            Pilotez tous les salons, leurs abonnements et l'ensemble des endpoints de l'API FideliSalon.
          </p>
        </div>
        <div className="button-row">
          <button type="button" className="btn btn-primary" onClick={() => navigate("#admin/salons")}>
            Gérer les salons
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => navigate("#admin/api")}>
            Explorateur d'API
          </button>
        </div>
      </div>

      {globalStats.error ? <ErrorBanner message={globalStats.error} /> : null}

      {globalStats.loading && numericEntries.length === 0 ? <Spinner /> : null}

      {numericEntries.length > 0 ? (
        <div className="stats-grid">
          {numericEntries.map(([key, value]) => (
            <StatCard key={key} label={STAT_LABELS[key] ?? key} value={value.toLocaleString("fr-FR")} />
          ))}
        </div>
      ) : null}

      {globalStats.data !== null ? (
        <Panel title="Réponse brute — GET /api/v1/admin/stats/global">
          <details className="json-details">
            <summary>Voir le JSON</summary>
            <JsonView value={globalStats.data} />
          </details>
        </Panel>
      ) : null}

      <ResourcePanel
        title="Statistiques par salon"
        description="GET /api/v1/admin/stats/bysalon — cliquez sur « Ouvrir » pour accéder à l'espace d'un salon."
        listPath="/api/v1/admin/stats/bysalon"
        columns={["salonName", "salonStatus", "clientCount", "visitCount", "salonId"]}
        rowActions={(row) => (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              if (typeof row.salonId === "string") navigate(`#admin/salons/${encodeURIComponent(row.salonId)}/overview`);
            }}
          >
            Ouvrir
          </button>
        )}
        emptyText="Aucune donnée par salon."
      />
    </div>
  );
}
