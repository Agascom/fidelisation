import { useMemo, useState, type ReactNode } from "react";
import { apiRequest } from "./api";
import {
  ConfigPanel,
  DownloadButton,
  ResourcePanel,
  type FieldDef,
} from "./forms";
import { salonUpdateFields } from "./SalonsSection";
import {
  ActionButton,
  ErrorBanner,
  JsonView,
  Panel,
  Spinner,
  StatCard,
  isRecord,
  useApi,
} from "./ui";
import type { ModuleProps } from "./widgets";

const SUMMARY_LABELS: Record<string, string> = {
  visitsToday: "Visites aujourd'hui",
  appointmentsToday: "Rendez-vous aujourd'hui",
  activeClients: "Clients actifs",
  activeStaff: "Membres d'équipe actifs",
  dayStartUtc: "Début de journée (UTC)",
  dayEndUtc: "Fin de journée (UTC)",
};

/** Onglet « Vue d'ensemble » d'un salon. */
export function SalonOverviewModule({ salonId, base }: ModuleProps): ReactNode {
  const summary = useApi<unknown>(`${base}/dashboard/summary`);
  const adminDetail = useApi<unknown>(`/api/v1/admin/salons/${salonId}`);
  const [refreshKey, setRefreshKey] = useState(0);

  const numericEntries: Array<[string, number]> = isRecord(summary.data)
    ? Object.entries(summary.data).filter(
        (entry): entry is [string, number] => typeof entry[1] === "number"
      )
    : [];

  return (
    <div className="stack">
      {summary.error ? <ErrorBanner message={summary.error} /> : null}
      {summary.loading && summary.data === null ? <Spinner /> : null}
      {numericEntries.length > 0 ? (
        <div className="stats-grid">
          {numericEntries.map(([key, value]) => (
            <StatCard key={key} label={SUMMARY_LABELS[key] ?? key} value={value.toLocaleString("fr-FR")} />
          ))}
        </div>
      ) : null}

      <div className="two-col">
        <ConfigPanel
          title="Modifier le salon"
          description={`PATCH ${base} — nom, téléphone, adresse et réglages (settings)`}
          loadPath={base}
          pick={(data) => {
            if (!isRecord(data) || !isRecord(data.salon)) return {};
            const salon = data.salon;
            return { ...salon, settings: isRecord(salon.settingsJson) ? salon.settingsJson : {} };
          }}
          fields={salonUpdateFields(false)}
          submit={(body) => apiRequest("PATCH", base, { body })}
          onDone={() => setRefreshKey((k) => k + 1)}
          successMessage="Salon mis à jour."
          refreshKey={refreshKey}
          actions={
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setRefreshKey((k) => k + 1)}
            >
              Recharger
            </button>
          }
        />

        <Panel
          title="Détail administrateur"
          description={`GET /api/v1/admin/salons/${salonId} — salon complet + dernier abonnement`}
        >
          {adminDetail.error ? <ErrorBanner message={adminDetail.error} /> : null}
          {adminDetail.loading && adminDetail.data === null ? <Spinner /> : null}
          {adminDetail.data !== null ? <JsonView value={adminDetail.data} /> : null}
        </Panel>
      </div>

      <Panel title="Résumé du tableau de bord" description={`GET ${base}/dashboard/summary — réponse brute`}>
        {summary.data !== null ? <JsonView value={summary.data} /> : <p className="empty-state">Aucune donnée.</p>}
      </Panel>
    </div>
  );
}

export interface ClientsModuleProps extends ModuleProps {
  onOpenCards: (clientId: string) => void;
  onOpenRewards?: (clientId: string) => void;
}

/** Module Clients : liste/recherche, création, export RGPD, anonymisation. */
export function ClientsModule({ base, onOpenCards }: ClientsModuleProps): ReactNode {
  const [search, setSearch] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const createFields = useMemo<FieldDef[]>(
    () => [
      { name: "firstName", label: "Prénom", type: "text", required: true },
      { name: "lastName", label: "Nom", type: "text" },
      {
        name: "phone",
        label: "Téléphone",
        type: "text",
        required: true,
        placeholder: "06 61 23 45 ou +241…",
        help: "Format gabonais accepté, normalisé en E.164 par l'API.",
      },
      { name: "referralCodeUsed", label: "Code de parrainage utilisé", type: "text", placeholder: "Optionnel" },
      {
        name: "consentService",
        label: "Consentement service (WhatsApp)",
        type: "checkbox",
        defaultValue: true,
        help: "Autorise les messages liés au service (confirmations, rappels).",
      },
      {
        name: "consentMarketing",
        label: "Consentement marketing (WhatsApp)",
        type: "checkbox",
        defaultValue: false,
        help: "Autorise les campagnes marketing.",
      },
    ],
    []
  );

  return (
    <div className="stack">
      <ResourcePanel
        title="Clients"
        description={`GET/POST ${base}/clients — GET/DELETE ${base}/clients/{clientId} — GET ${base}/clients/{clientId}/export`}
        listPath={`${base}/clients`}
        listQuery={search.trim() ? { search: search.trim() } : {}}
        paginated
        columns={["clientNumber", "firstName", "lastName", "phoneE164", "status", "createdAt", "id"]}
        createFields={createFields}
        createLabel="Nouveau client"
        createSuccessMessage="Client créé. Si le salon a un programme actif, une carte a été émise automatiquement (onglet « Cartes »)."
        refreshKey={refreshKey}
        toolbar={
          <div className="filter-row">
            <input
              type="search"
              placeholder="Rechercher : nom, téléphone, n° client…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        }
        rowActions={(row, reload) => {
          const id = String(row.id);
          return (
            <>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenCards(id)}>
                Cartes
              </button>
              <DownloadButton label="Export RGPD" path={`${base}/clients/${id}/export`} />
              <ActionButton
                label="Anonymiser"
                variant="danger"
                confirm={`Anonymiser définitivement ce client (nom, téléphone, données personnelles) ? Action irréversible (RGPD).`}
                onClick={async () => {
                  await apiRequest("DELETE", `${base}/clients/${id}`);
                }}
                onDone={() => {
                  reload();
                  setRefreshKey((k) => k + 1);
                }}
              />
            </>
          );
        }}
        emptyText="Aucun client trouvé pour ce salon."
      />
    </div>
  );
}

const ROLE_OPTIONS = [
  { value: "MANAGER", label: "MANAGER — gérant" },
  { value: "EMPLOYEE", label: "EMPLOYEE — employé" },
];

const MEMBERSHIP_STATUS_OPTIONS = [
  { value: "ACTIVE", label: "ACTIVE" },
  { value: "SUSPENDED", label: "SUSPENDED" },
  { value: "REVOKED", label: "REVOKED" },
];

/** Module Équipe : membres du salon (rôles et statuts). */
export function TeamModule({ base }: ModuleProps): ReactNode {
  const createFields: FieldDef[] = [
    { name: "fullName", label: "Nom complet", type: "text", required: true },
    { name: "email", label: "Email", type: "email", required: true, placeholder: "employe@salon.ga" },
    { name: "phone", label: "Téléphone", type: "text", placeholder: "Optionnel" },
    {
      name: "password",
      label: "Mot de passe initial",
      type: "password",
      required: true,
      help: "10 caractères minimum.",
    },
    { name: "role", label: "Rôle", type: "select", required: true, options: ROLE_OPTIONS, defaultValue: "EMPLOYEE" },
  ];

  const editFields: FieldDef[] = [
    { name: "role", label: "Rôle", type: "select", options: ROLE_OPTIONS },
    { name: "status", label: "Statut", type: "select", options: MEMBERSHIP_STATUS_OPTIONS },
  ];

  return (
    <ResourcePanel
      title="Équipe du salon"
      description={`GET/POST ${base}/memberships — PATCH ${base}/memberships/{membershipId}`}
      listPath={`${base}/memberships`}
      columns={["fullName", "email", "phoneE164", "role", "status", "createdAt", "id"]}
      createFields={createFields}
      createLabel="Ajouter un membre"
      createSuccessMessage="Membre ajouté à l'équipe."
      editFields={editFields}
      editPath={(row) => `${base}/memberships/${String(row.id)}`}
      emptyText="Aucun membre dans ce salon."
    />
  );
}

const PROGRAM_TYPE_OPTIONS = [
  { value: "STAMPS", label: "STAMPS — carte à tampons" },
  { value: "POINTS", label: "POINTS — cumul de points" },
];

/** Module Programmes de fidélité (tampons / points). */
export function ProgramsModule({ base }: ModuleProps): ReactNode {
  const createFields: FieldDef[] = [
    { name: "name", label: "Nom du programme", type: "text", required: true, placeholder: "Carte fidélité 10 tampons" },
    { name: "type", label: "Type de programme", type: "select", required: true, options: PROGRAM_TYPE_OPTIONS },
    {
      name: "stampsTarget",
      label: "Objectif de tampons (STAMPS)",
      type: "number",
      help: "Obligatoire pour STAMPS (2 à 100). Interdit pour POINTS.",
    },
    {
      name: "pointsPerVisit",
      label: "Points par visite (POINTS)",
      type: "number",
      help: "Utilisé seulement pour POINTS.",
    },
    {
      name: "pointsPerXafThreshold",
      label: "Points par tranche de FCFA (POINTS)",
      type: "number",
      help: "Optionnel — ex. 1 point par 1000 FCFA dépensés.",
    },
    {
      name: "rewardPointsThreshold",
      label: "Seuil de points pour la récompense (POINTS)",
      type: "number",
      help: "Obligatoire pour POINTS. Interdit pour STAMPS.",
    },
    {
      name: "rewardLabel",
      label: "Libellé de la récompense",
      type: "text",
      required: true,
      placeholder: "Une coupe offerte",
    },
    {
      name: "minVisitIntervalMinutes",
      label: "Intervalle min. entre 2 visites (minutes)",
      type: "number",
      defaultValue: "120",
      help: "Anti-doublon : 0 à 10080.",
    },
    { name: "isActive", label: "Programme actif", type: "checkbox", defaultValue: true },
  ];

  const editFields: FieldDef[] = [
    { name: "name", label: "Nom", type: "text" },
    { name: "type", label: "Type", type: "select", options: PROGRAM_TYPE_OPTIONS },
    { name: "isActive", label: "Actif", type: "checkbox", defaultValue: false },
    { name: "stampsTarget", label: "Objectif de tampons", type: "number" },
    { name: "pointsPerVisit", label: "Points par visite", type: "number" },
    { name: "pointsPerXafThreshold", label: "Points par tranche FCFA", type: "number" },
    { name: "rewardPointsThreshold", label: "Seuil de récompense (points)", type: "number" },
    { name: "rewardLabel", label: "Libellé de la récompense", type: "text" },
    { name: "minVisitIntervalMinutes", label: "Intervalle min. entre 2 visites (min)", type: "number" },
  ];

  return (
    <div className="stack">
      <ResourcePanel
        title="Programmes de fidélité"
        description={`GET/POST ${base}/programs — PATCH ${base}/programs/{programId}`}
        listPath={`${base}/programs`}
        columns={["name", "type", "stampsTarget", "pointsPerVisit", "rewardPointsThreshold", "rewardLabel", "isActive", "cardsCount", "id"]}
        createFields={createFields}
        createLabel="Nouveau programme"
        createSuccessMessage="Programme créé."
        editFields={editFields}
        editPath={(row) => `${base}/programs/${String(row.id)}`}
        emptyText="Aucun programme de fidélité."
      />
      <p className="muted small-note">
        Rappel des règles validées par l'API : un programme STAMPS exige <code>stampsTarget ≥ 2</code> et
        refuse les seuils de points ; un programme POINTS exige <code>rewardPointsThreshold</code> et au
        moins <code>pointsPerVisit &gt; 0</code> ou <code>pointsPerXafThreshold</code>.
      </p>
    </div>
  );
}

/** Module Catalogue : prestations et services du salon. */
export function CatalogModule({ base }: ModuleProps): ReactNode {
  const [includeInactive, setIncludeInactive] = useState(true);

  const createFields: FieldDef[] = [
    { name: "name", label: "Nom de la prestation", type: "text", required: true, placeholder: "Coupe + brushing" },
    { name: "priceXaf", label: "Prix (FCFA)", type: "number", required: true, defaultValue: "0" },
    { name: "durationMinutes", label: "Durée (minutes)", type: "number", placeholder: "Optionnel" },
    { name: "isHaircut", label: "Prestation de coupe (pour règles anti-doublon)", type: "checkbox", defaultValue: false },
  ];

  const editFields: FieldDef[] = [
    { name: "name", label: "Nom", type: "text" },
    { name: "priceXaf", label: "Prix (FCFA)", type: "number" },
    { name: "durationMinutes", label: "Durée (minutes)", type: "number" },
    { name: "isHaircut", label: "Coupe", type: "checkbox", defaultValue: false },
    { name: "isActive", label: "Active", type: "checkbox", defaultValue: false },
  ];

  return (
    <ResourcePanel
      title="Catalogue des prestations"
      description={`GET/POST ${base}/catalog/services — PATCH ${base}/catalog/services/{serviceId}`}
      listPath={`${base}/catalog/services`}
      listQuery={{ includeInactive: includeInactive ? "true" : "false" }}
      columns={["name", "priceXaf", "durationMinutes", "isHaircut", "isActive", "createdAt", "id"]}
      createFields={createFields}
      createLabel="Nouvelle prestation"
      createSuccessMessage="Prestation ajoutée au catalogue."
      editFields={editFields}
      editPath={(row) => `${base}/catalog/services/${String(row.id)}`}
      toolbar={
        <label className="checkbox-line">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(event) => setIncludeInactive(event.target.checked)}
          />
          <span>Afficher aussi les prestations inactives</span>
        </label>
      }
      emptyText="Aucune prestation dans le catalogue."
    />
  );
}
