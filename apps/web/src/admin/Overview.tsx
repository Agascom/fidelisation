import type { ReactNode } from "react";
import { ResourcePanel } from "./forms";
import { ErrorBanner, Panel, Spinner, StatCard, isRecord, navigate, useApi } from "./ui";

const STAT_LABELS: Record<string, string> = {
  salons: "Salons",
  clients: "Clients",
  staff: "Membres d'équipe",
  visits: "Visites",
  subscriptions: "Abonnements",
};

/** Vue d'ensemble : l'essentiel de l'activité et accès direct aux espaces salons. */
export function OverviewScreen(): ReactNode {
  const globalStats = useApi<unknown>("/api/v1/admin/stats/global");

  const numericEntries: Array<[string, number]> = isRecord(globalStats.data)
    ? Object.entries(globalStats.data).filter(
        (entry): entry is [string, number] => typeof entry[1] === "number"
      )
    : [];

  const salonCount =
    isRecord(globalStats.data) && typeof globalStats.data.salons === "number"
      ? globalStats.data.salons
      : null;

  return (
    <div className="stack">
      <div className="hero-panel">
        <div>
          <h2>Pilotez FideliSalon</h2>
          <p className="muted">
            Gérez les salons, leurs clients et leur activité. Ouvrez un salon pour accéder à tous
            ses modules (clients, fidélité, visites, campagnes, abonnement…).
          </p>
        </div>
        <div className="button-row">
          <button type="button" className="btn btn-primary" onClick={() => navigate("#admin/salons")}>
            Gérer les salons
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

      {salonCount === 0 ? (
        <Panel title="Pour démarrer">
          <ol className="checklist">
            <li>
              Cliquez sur <strong>Gérer les salons</strong> puis sur <strong>Nouveau salon</strong>{" "}
              pour créer votre premier salon (et éventuellement son compte gérant).
            </li>
            <li>Ouvrez l'espace du salon pour configurer ses programmes, prestations et son équipe.</li>
            <li>
              Partagez la carte client : le client ouvre la page d'accueil et saisit le jeton de sa
              carte.
            </li>
          </ol>
        </Panel>
      ) : null}

      <ResourcePanel
        title="Statistiques par salon"
        description="Activité de chaque salon — cliquez sur « Ouvrir » pour accéder à son espace."
        listPath="/api/v1/admin/stats/bysalon"
        columns={["salonName", "salonStatus", "clientCount", "visitCount", "salonId"]}
        rowActions={(row) => (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              if (typeof row.salonId === "string") {
                navigate(`#admin/salons/${encodeURIComponent(row.salonId)}/overview`);
              }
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
