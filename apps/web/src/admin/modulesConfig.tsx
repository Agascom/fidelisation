import { useState, type ReactNode } from "react";
import { apiRequest } from "./api";
import {
  ConfigPanel,
  DynamicForm,
  ResourcePanel,
  type FieldDef,
} from "./forms";
import { SUBSCRIPTION_STATUS_OPTIONS } from "./SalonsSection";
import {
  ErrorBanner,
  JsonView,
  Panel,
  Spinner,
  StatCard,
  extractRows,
  isRecord,
  useApi,
} from "./ui";
import {
  ClientScopedPanel,
  OutputPanel,
  type ActionOutput,
  type ModuleProps,
} from "./widgets";
import type { QueryParams } from "./api";

/* -------------------------------------------------------------------------- */
/* Relances                                                                   */
/* -------------------------------------------------------------------------- */

function hiddenField(name: string): FieldDef {
  return { name, label: name, type: "hidden", required: true };
}

/** Module Relances : configuration salon, préférences client, clients à relancer. */
export function RelancesModule({ salonId, base, sub, onSelectClient }: ModuleProps): ReactNode {
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <div className="stack">
      <ConfigPanel
        title="Configuration des relances d'inactivité"
        description={`GET/PATCH ${base}/relances/config — le cron interne « relances » utilise ces réglages pour mettre en file les messages WhatsApp.`}
        loadPath={`${base}/relances/config`}
        fields={[
          hiddenField("salonId"),
          {
            name: "intervalleJours",
            label: "Intervalle de relance (jours)",
            type: "number",
            required: true,
            defaultValue: "14",
            help: "1 à 365 — nombre de jours d'inactivité avant relance.",
          },
          { name: "actif", label: "Relances activées pour ce salon", type: "bool", required: true, defaultValue: true },
        ]}
        initial={{ salonId }}
        submit={(body) => apiRequest("PATCH", `${base}/relances/config`, { body })}
        successMessage="Configuration des relances enregistrée."
        onDone={() => setRefreshKey((k) => k + 1)}
        refreshKey={refreshKey}
      />

      <ClientScopedPanel
        title="Préférences de relance d'un client"
        description={`GET/PATCH ${base}/relances/clients/{clientId}/preferences`}
        initialClientId={sub}
        onClientChange={(clientId) => onSelectClient?.(clientId)}
        loadPath={(clientId) => `${base}/relances/clients/${clientId}/preferences`}
      >
        {(clientId, reload, stamp) => (
          <ConfigPanel
            key={`relance-prefs-${clientId}-${stamp}`}
            title="Modifier les préférences du client"
            showJson={false}
            loadPath={`${base}/relances/clients/${clientId}/preferences`}
            pick={(data) =>
              isRecord(data) && typeof data.intervalleJours === "number"
                ? { ...data, intervalleJoursOverride: data.intervalleJours }
                : isRecord(data)
                  ? data
                  : {}
            }
            fields={[
              hiddenField("clientId"),
              {
                name: "intervalleJoursOverride",
                label: "Intervalle spécifique au client (jours)",
                type: "number",
                help: "1 à 365 — laisser vide pour utiliser l'intervalle du salon.",
              },
              { name: "actif", label: "Relances actives pour ce client", type: "bool", defaultValue: true },
            ]}
            initial={{ clientId }}
            submit={(body) =>
              apiRequest("PATCH", `${base}/relances/clients/${clientId}/preferences`, { body })
            }
            submitLabel="Enregistrer les préférences"
            successMessage="Préférences du client enregistrées."
            onDone={reload}
          />
        )}
      </ClientScopedPanel>

      <ResourcePanel
        title="Clients à relancer aujourd'hui"
        description={`GET ${base}/relances/a-relancer — calcul à la volée selon la configuration courante`}
        listPath={`${base}/relances/a-relancer`}
        refreshKey={refreshKey}
        emptyText="Aucun client à relancer (ou relances désactivées pour ce salon)."
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Confirmation IA                                                            */
/* -------------------------------------------------------------------------- */

/** Module Confirmation IA : configuration, envoi, réponse client, conversations. */
export function IaModule({ salonId, base }: ModuleProps): ReactNode {
  const [output, setOutput] = useState<ActionOutput | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [clientFilter, setClientFilter] = useState("");

  return (
    <div className="stack">
      <ConfigPanel
        title="Configuration de la confirmation IA"
        description={`GET/PATCH ${base}/ia-confirmation/config — l'activer autorise l'envoi des confirmations de rendez-vous par WhatsApp.`}
        loadPath={`${base}/ia-confirmation/config`}
        fields={[
          hiddenField("salonId"),
          { name: "actif", label: "Confirmation IA activée", type: "bool", required: true, defaultValue: false },
          {
            name: "heureEnvoi",
            label: "Heure d'envoi (HH:MM)",
            type: "text",
            required: true,
            defaultValue: "09:00",
            placeholder: "09:00",
            help: "Format 24 h, ex. 09:00 ou 18:30.",
          },
          {
            name: "delaiAvantRdvHeures",
            label: "Délai avant le rendez-vous (heures)",
            type: "number",
            defaultValue: "24",
            help: "1 à 168.",
          },
        ]}
        initial={{ salonId }}
        submit={(body) => apiRequest("PATCH", `${base}/ia-confirmation/config`, { body })}
        successMessage="Configuration IA enregistrée."
        onDone={() => setRefreshKey((k) => k + 1)}
        refreshKey={refreshKey}
      />

      <OutputPanel output={output} onClose={() => setOutput(null)} />

      <div className="two-col">
        <Panel
          title="Envoyer une confirmation"
          description={`POST ${base}/ia-confirmation/confirmation/envoyer — la confirmation IA doit être activée.`}
        >
          <DynamicForm
            fields={[
              hiddenField("salonId"),
              { name: "clientId", label: "Client (UUID)", type: "text", required: true },
              { name: "telephone", label: "Téléphone (E.164 ou format local)", type: "text", required: true, placeholder: "+241..." },
              { name: "appointmentId", label: "Rendez-vous (UUID)", type: "text", help: "Optionnel." },
              { name: "message", label: "Message", type: "textarea", required: true, help: "1000 caractères max." },
            ]}
            initial={{ salonId }}
            submitLabel="Envoyer la confirmation"
            onSubmit={async (body) => {
              const res = await apiRequest<unknown>("POST", `${base}/ia-confirmation/confirmation/envoyer`, { body });
              setOutput({ title: "Confirmation envoyée", payload: res });
              setRefreshKey((k) => k + 1);
            }}
            compact
          />
        </Panel>

        <Panel
          title="Traiter une réponse client"
          description={`POST ${base}/ia-confirmation/confirmation/repondre — OUI / NON / REPORTER`}
        >
          <DynamicForm
            fields={[
              { name: "conversationId", label: "Conversation (UUID)", type: "text", required: true },
              { name: "reponse", label: "Réponse du client", type: "textarea", required: true, placeholder: "OUI" },
            ]}
            submitLabel="Enregistrer la réponse"
            onSubmit={async (body) => {
              const res = await apiRequest<unknown>("POST", `${base}/ia-confirmation/confirmation/repondre`, { body });
              setOutput({ title: "Réponse client traitée", payload: res });
              setRefreshKey((k) => k + 1);
            }}
            compact
          />
        </Panel>
      </div>

      <ResourcePanel
        title="Conversations IA"
        description={`GET ${base}/ia-confirmation/conversations?clientId=…`}
        listPath={`${base}/ia-confirmation/conversations`}
        listQuery={clientFilter.trim() ? { clientId: clientFilter.trim() } : {}}
        refreshKey={refreshKey}
        toolbar={
          <div className="filter-row">
            <input
              type="text"
              placeholder="Filtrer par client (UUID)"
              value={clientFilter}
              onChange={(event) => setClientFilter(event.target.value)}
            />
          </div>
        }
        emptyText="Aucune conversation IA."
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Abonnement                                                                 */
/* -------------------------------------------------------------------------- */

const subscriptionPatchFields: FieldDef[] = [
  { name: "planCode", label: "Code du plan", type: "text" },
  { name: "status", label: "Statut", type: "select", options: SUBSCRIPTION_STATUS_OPTIONS },
  { name: "periodStart", label: "Début de période", type: "datetime" },
  { name: "periodEnd", label: "Fin de période", type: "datetime" },
  { name: "amountXaf", label: "Montant (FCFA)", type: "number" },
  { name: "paymentMethodManual", label: "Moyen de paiement manuel", type: "text" },
  { name: "notes", label: "Notes", type: "textarea" },
];

const subscriptionCreateFields: FieldDef[] = [
  hiddenField("salonId"),
  { name: "planCode", label: "Code du plan", type: "text", required: true, defaultValue: "STANDARD" },
  { name: "status", label: "Statut", type: "select", required: true, options: SUBSCRIPTION_STATUS_OPTIONS, defaultValue: "TRIAL" },
  { name: "periodStart", label: "Début de période", type: "datetime" },
  { name: "periodEnd", label: "Fin de période", type: "datetime" },
  { name: "amountXaf", label: "Montant (FCFA)", type: "number", defaultValue: "0" },
  { name: "paymentMethodManual", label: "Moyen de paiement manuel", type: "text", placeholder: "Espèces, virement, mobile money…" },
  { name: "notes", label: "Notes", type: "textarea" },
];

/** Module Abonnement : suivi manuel par le salon et par le super admin. */
export function SubscriptionModule({ salonId, base }: ModuleProps): ReactNode {
  const [output, setOutput] = useState<ActionOutput | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <div className="stack">
      <OutputPanel output={output} onClose={() => setOutput(null)} />

      <ConfigPanel
        title="Abonnement du salon"
        description={`GET/PATCH ${base}/subscription — modifier l'abonnement courant`}
        loadPath={`${base}/subscription`}
        pick={(data) => (isRecord(data) && isRecord(data.subscription) ? data.subscription : {})}
        fields={subscriptionPatchFields}
        submit={(body) => apiRequest("PATCH", `${base}/subscription`, { body })}
        successMessage="Abonnement mis à jour."
        onDone={() => setRefreshKey((k) => k + 1)}
        refreshKey={refreshKey}
      />

      <div className="two-col">
        <Panel
          title="Créer un abonnement"
          description={`POST ${base}/subscription`}
        >
          <DynamicForm
            fields={subscriptionCreateFields}
            initial={{ salonId }}
            submitLabel="Créer l'abonnement"
            onSubmit={async (body) => {
              const res = await apiRequest<unknown>("POST", `${base}/subscription`, { body });
              setOutput({ title: "Abonnement créé", payload: res });
              setRefreshKey((k) => k + 1);
            }}
            compact
          />
        </Panel>

        <Panel
          title="Suivi manuel (super admin)"
          description={`PUT /api/v1/admin/salons/${salonId}/subscription — remplace le suivi d'abonnement du salon`}
        >
          <DynamicForm
            fields={[
              { name: "planCode", label: "Code du plan", type: "text", required: true, defaultValue: "STANDARD" },
              { name: "status", label: "Statut", type: "select", required: true, options: SUBSCRIPTION_STATUS_OPTIONS, defaultValue: "ACTIVE" },
              { name: "periodStart", label: "Début de période", type: "datetime", help: "Optionnel." },
              { name: "periodEnd", label: "Fin de période", type: "datetime", required: true },
              { name: "amountXaf", label: "Montant (FCFA)", type: "number", required: true, defaultValue: "0" },
              { name: "paymentMethodManual", label: "Moyen de paiement manuel", type: "text" },
              { name: "notes", label: "Notes", type: "textarea" },
            ]}
            submitLabel="Enregistrer le suivi (PUT admin)"
            onSubmit={async (body) => {
              const res = await apiRequest<unknown>("PUT", `/api/v1/admin/salons/${salonId}/subscription`, { body });
              setOutput({ title: "Suivi d'abonnement enregistré (admin)", payload: res });
              setRefreshKey((k) => k + 1);
            }}
            compact
          />
        </Panel>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Statistiques                                                               */
/* -------------------------------------------------------------------------- */

const SALON_STAT_LABELS: Record<string, string> = {
  revenueXaf: "Chiffre d'affaires (FCFA)",
  visitCount: "Visites",
};

/** Statistiques détaillées d'un salon sur une période. */
function SalonStatsPanel({ salonId }: { salonId: string }): ReactNode {
  const [debut, setDebut] = useState("");
  const [fin, setFin] = useState("");
  const [applied, setApplied] = useState<{ dateDebut?: string; dateFin?: string }>({});

  const query: QueryParams = {};
  if (applied.dateDebut) query.dateDebut = applied.dateDebut;
  if (applied.dateFin) query.dateFin = applied.dateFin;

  const state = useApi<unknown>(`/api/v1/stats/${salonId}`, query);

  const numericEntries: Array<[string, number]> = isRecord(state.data)
    ? Object.entries(state.data).filter((entry): entry is [string, number] => typeof entry[1] === "number")
    : [];

  const monthRows = isRecord(state.data) && Array.isArray(state.data.visitsByMonth)
    ? extractRows(state.data.visitsByMonth)
    : [];

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h3 className="panel-title">Statistiques détaillées du salon</h3>
          <p className="muted panel-desc">
            GET /api/v1/stats/{salonId}?dateDebut=…&amp;dateFin=… — période optionnelle (ISO 8601 avec fuseau).
          </p>
        </div>
        <div className="panel-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={state.reload} disabled={state.loading}>
            Rafraîchir
          </button>
        </div>
      </div>

      <form
        className="filter-row"
        onSubmit={(event) => {
          event.preventDefault();
          const next: { dateDebut?: string; dateFin?: string } = {};
          if (debut) {
            const d = new Date(debut);
            if (!Number.isNaN(d.getTime())) next.dateDebut = d.toISOString();
          }
          if (fin) {
            const d = new Date(fin);
            if (!Number.isNaN(d.getTime())) next.dateFin = d.toISOString();
          }
          setApplied(next);
        }}
      >
        <label className="inline-field">
          <span>Début</span>
          <input type="datetime-local" value={debut} onChange={(event) => setDebut(event.target.value)} />
        </label>
        <label className="inline-field">
          <span>Fin</span>
          <input type="datetime-local" value={fin} onChange={(event) => setFin(event.target.value)} />
        </label>
        <button type="submit" className="btn btn-secondary">
          Appliquer la période
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            setDebut("");
            setFin("");
            setApplied({});
          }}
        >
          Réinitialiser
        </button>
      </form>

      {state.error ? <ErrorBanner message={state.error} /> : null}
      {state.loading && state.data === null ? <Spinner /> : null}

      {numericEntries.length > 0 ? (
        <div className="stats-grid">
          {numericEntries.map(([key, value]) => (
            <StatCard key={key} label={SALON_STAT_LABELS[key] ?? key} value={value.toLocaleString("fr-FR")} />
          ))}
        </div>
      ) : null}

      {monthRows.length > 0 ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Mois</th>
                <th>Visites</th>
                <th>Chiffre d'affaires (FCFA)</th>
              </tr>
            </thead>
            <tbody>
              {monthRows.map((row, index) => (
                <tr key={String(row.month ?? index)}>
                  <td>{String(row.month ?? "—")}</td>
                  <td>{typeof row.count === "number" ? row.count.toLocaleString("fr-FR") : String(row.count ?? "—")}</td>
                  <td>{typeof row.revenueXaf === "number" ? row.revenueXaf.toLocaleString("fr-FR") : String(row.revenueXaf ?? "—")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {state.data !== null ? (
        <details className="json-details">
          <summary>Réponse complète (top prestations, top clients…)</summary>
          <JsonView value={state.data} />
        </details>
      ) : null}
    </section>
  );
}

/** Module Statistiques : détail salon, statistiques globales et par salon (super admin). */
export function StatsModule({ salonId }: ModuleProps): ReactNode {
  return (
    <div className="stack">
      <SalonStatsPanel salonId={salonId} />

      <div className="two-col">
        <ConfigPanel
          title="Synthèse globale"
          description="GET /api/v1/stats/admin/detailed — réponse brute"
          loadPath="/api/v1/stats/admin/detailed"
          fields={[]}
          submit={() => undefined}
          showJson
          hideForm
        />
        <Panel title="Comparaison entre salons" description="GET /api/v1/stats/admin/bysalon">
          <ResourcePanel
            title=""
            listPath="/api/v1/stats/admin/bysalon"
            columns={["salonName", "salonStatus", "clientCount", "visitCount"]}
            emptyText="Aucune donnée."
          />
        </Panel>
      </div>
    </div>
  );
}
