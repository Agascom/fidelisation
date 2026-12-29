import { useState, type ReactNode } from "react";
import { ResourcePanel, type FieldDef } from "./forms";
import { navigate } from "./ui";

export const SALON_STATUS_OPTIONS = [
  { value: "ACTIVE", label: "ACTIF" },
  { value: "SUSPENDED", label: "SUSPENDU" },
];

export const BENEFIT_TYPE_OPTIONS = [
  { value: "PERCENT", label: "Pourcentage (%)" },
  { value: "AMOUNT", label: "Montant (FCFA)" },
  { value: "FREE_SERVICE", label: "Prestation offerte" },
];

export const SUBSCRIPTION_STATUS_OPTIONS = [
  { value: "TRIAL", label: "TRIAL — essai" },
  { value: "ACTIVE", label: "ACTIVE — actif" },
  { value: "PAST_DUE", label: "PAST_DUE — en retard" },
  { value: "SUSPENDED", label: "SUSPENDED — suspendu" },
  { value: "CANCELLED", label: "CANCELLED — résilié" },
];

/** Champs de création d'un salon (POST /api/v1/admin/salons). */
export const salonCreateFields: FieldDef[] = [
  { name: "name", label: "Nom du salon", type: "text", required: true, placeholder: "Salon Élégance Libreville" },
  {
    name: "slug",
    label: "Slug",
    type: "text",
    required: true,
    placeholder: "salon-elegance-libreville",
    help: "Minuscules, chiffres et tirets uniquement (3 à 80 caractères).",
  },
  { name: "phone", label: "Téléphone du salon", type: "text", placeholder: "+241..." },
  { name: "address", label: "Adresse", type: "text", placeholder: "Quartier, ville" },
  {
    name: "manager.fullName",
    label: "Gérant — nom complet",
    type: "text",
    help: "Optionnel : pour créer le compte gérant, renseignez aussi son email et son mot de passe (10 caractères min.).",
  },
  { name: "manager.email", label: "Gérant — email", type: "email", placeholder: "gerant@salon.ga" },
  { name: "manager.phone", label: "Gérant — téléphone", type: "text" },
  { name: "manager.password", label: "Gérant — mot de passe", type: "password" },
  { name: "subscriptionPlanCode", label: "Code du plan d'abonnement", type: "text", defaultValue: "TRIAL" },
  { name: "trialDays", label: "Jours d'essai", type: "number", defaultValue: "14" },
];

/** Champs de mise à jour d'un salon (PATCH admin ou PATCH scopé). */
export function salonUpdateFields(allowStatusChange: boolean): FieldDef[] {
  const fields: FieldDef[] = [
    { name: "name", label: "Nom du salon", type: "text" },
    { name: "phone", label: "Téléphone", type: "text" },
    { name: "address", label: "Adresse", type: "text" },
  ];
  if (allowStatusChange) {
    fields.push({ name: "status", label: "Statut du salon", type: "select", options: SALON_STATUS_OPTIONS });
  }
  fields.push(
    {
      name: "settings.minVisitIntervalMinutes",
      label: "Intervalle min. entre deux visites (minutes)",
      type: "number",
      help: "1 à 10080.",
    },
    {
      name: "settings.dailyMessageCap",
      label: "Plafond quotidien de messages WhatsApp",
      type: "number",
      help: "1 à 5000.",
    },
    {
      name: "settings.minSendDelaySeconds",
      label: "Délai minimum d'envoi (secondes)",
      type: "number",
      help: "1 à 3600.",
    },
    {
      name: "settings.maxSendDelaySeconds",
      label: "Délai maximum d'envoi (secondes)",
      type: "number",
      help: "1 à 7200.",
    },
    { name: "settings.referralWelcomeEnabled", label: "Activer le bonus de bienvenue parrainage", type: "bool" },
    {
      name: "settings.referralWelcomeBenefitValue",
      label: "Valeur du bonus de bienvenue",
      type: "number",
      help: "1 à 1000000.",
    },
    {
      name: "settings.referralWelcomeBenefitType",
      label: "Type du bonus de bienvenue",
      type: "select",
      options: BENEFIT_TYPE_OPTIONS,
    }
  );
  return fields;
}

/** Liste des salons (espace super admin) + création + édition rapide. */
export function SalonsSection(): ReactNode {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");

  const listQuery = {
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(status ? { status } : {}),
  };

  return (
    <div className="stack">
      <div className="section-head">
        <div>
          <h2>Salons</h2>
          <p className="muted">
            Créez, modifiez, suspendez ou réactivez les salons de la plateforme. Ouvrez l'espace d'un
            salon pour gérer tous ses modules (clients, fidélité, visites, campagnes, abonnement…).
          </p>
        </div>
      </div>

      <ResourcePanel
        title="Liste des salons"
        description="GET /api/v1/admin/salons — POST /api/v1/admin/salons — PATCH /api/v1/admin/salons/{salonId}"
        listPath="/api/v1/admin/salons"
        listQuery={listQuery}
        paginated
        columns={["name", "slug", "status", "phoneE164", "address", "createdAt", "id"]}
        createFields={salonCreateFields}
        createLabel="Nouveau salon"
        createSuccessMessage="Salon créé. Vous pouvez ouvrir son espace pour configurer ses programmes et prestations."
        editFields={salonUpdateFields(true)}
        editPath={(row) => `/api/v1/admin/salons/${String(row.id)}`}
        toolbar={
          <div className="filter-row">
            <input
              type="search"
              placeholder="Rechercher un salon par nom…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Tous les statuts</option>
              <option value="ACTIVE">Actif</option>
              <option value="SUSPENDED">Suspendu</option>
            </select>
          </div>
        }
        rowActions={(row) => (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => navigate(`#admin/salons/${encodeURIComponent(String(row.id))}/overview`)}
          >
            Ouvrir l'espace
          </button>
        )}
        emptyText="Aucun salon trouvé."
      />
    </div>
  );
}
