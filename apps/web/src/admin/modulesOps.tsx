import { useEffect, useMemo, useState, type ReactNode } from "react";
import { apiRequest, errorMessage, getApiUrl } from "./api";
import { DynamicForm, ResourcePanel, type FieldDef } from "./forms";
import { BENEFIT_TYPE_OPTIONS } from "./SalonsSection";
import {
  ActionButton,
  ErrorBanner,
  JsonView,
  Panel,
  Spinner,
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

function randomKey(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/* -------------------------------------------------------------------------- */
/* Cartes de fidélité                                                         */
/* -------------------------------------------------------------------------- */

export interface CardsModuleProps extends ModuleProps {
  /** Navigue vers l'onglet Cartes avec un client sélectionné (mis dans le hash). */
  onSelectClient: (clientId: string) => void;
}

/** Module Cartes : émission, rotation de jeton, révocation, lookup, carte publique. */
export function CardsModule({ base, sub, onSelectClient }: CardsModuleProps): ReactNode {
  const clientId = (sub ?? "").trim();
  const [clientInput, setClientInput] = useState(clientId);
  const [programId, setProgramId] = useState("");
  const [issuing, setIssuing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [output, setOutput] = useState<ActionOutput | null>(null);
  const [publicToken, setPublicToken] = useState("");
  const [lookupToken, setLookupToken] = useState("");

  useEffect(() => {
    setClientInput(clientId);
  }, [clientId]);

  const programs = useApi<unknown>(`${base}/programs`);
  const programRows = extractRows(programs.data);

  useEffect(() => {
    if (programId) return;
    const active = programRows.find((row) => row.isActive === true) ?? programRows[0];
    if (active && typeof active.id === "string") setProgramId(active.id);
  }, [programRows, programId]);

  const issueCard = (): void => {
    if (!clientId) {
      setOutput({ title: "Émission de carte", error: "Sélectionnez d'abord un client." });
      return;
    }
    if (!programId) {
      setOutput({ title: "Émission de carte", error: "Choisissez un programme de fidélité." });
      return;
    }
    setIssuing(true);
    apiRequest<unknown>("POST", `${base}/clients/${clientId}/cards`, { body: { programId } })
      .then((res) => {
        setOutput({
          title: "Carte émise — jeton et QR à communiquer au client (visibles une seule fois)",
          payload: res,
        });
        setRefreshKey((k) => k + 1);
      })
      .catch((err: unknown) => {
        setOutput({ title: "Émission de carte", error: errorMessage(err) });
      })
      .finally(() => {
        setIssuing(false);
      });
  };

  const lookup = (): void => {
    if (!clientId) {
      setOutput({ title: "Recherche de carte par jeton", error: "Sélectionnez d'abord un client (le chemin d'API inclut clientId)." });
      return;
    }
    if (lookupToken.trim().length < 32) {
      setOutput({ title: "Recherche de carte par jeton", error: "Jeton invalide (32 caractères minimum)." });
      return;
    }
    setOutput(null);
    apiRequest<unknown>("POST", `${base}/clients/${clientId}/cards/lookup`, {
      body: { token: lookupToken.trim() },
    })
      .then((res) => {
        setOutput({ title: "Carte trouvée pour ce salon", payload: res });
      })
      .catch((err: unknown) => {
        setOutput({ title: "Recherche de carte par jeton", error: errorMessage(err) });
      });
  };

  const publicState = useApi<unknown>(
    publicToken.trim() ? `/api/v1/cards/${encodeURIComponent(publicToken.trim())}` : null
  );

  return (
    <div className="stack">
      <Panel
        title="Client sélectionné"
        description={`${base}/clients/{clientId}/cards — saisissez l'identifiant d'un client (onglet « Clients ») ou cliquez sur « Cartes » depuis la liste des clients.`}
      >
        <form
          className="filter-row"
          onSubmit={(event) => {
            event.preventDefault();
            const next = clientInput.trim();
            if (next) onSelectClient(next);
          }}
        >
          <input
            type="text"
            placeholder="Identifiant client (UUID)"
            value={clientInput}
            onChange={(event) => setClientInput(event.target.value)}
          />
          <button type="submit" className="btn btn-secondary">
            Charger les cartes du client
          </button>
          {clientId ? <span className="badge badge-blue">Client : {clientId}</span> : null}
        </form>
        {!clientId ? (
          <p className="empty-state">
            Aucun client sélectionné. Les cartes, la rotation de jeton et la révocation nécessitent un
            identifiant client.
          </p>
        ) : null}
      </Panel>

      <OutputPanel output={output} onClose={() => setOutput(null)} />

      {clientId ? (
        <>
          <Panel
            title="Émettre une carte"
            description={`POST ${base}/clients/${clientId}/cards — corps { programId }`}
          >
            {programs.error ? <ErrorBanner message={programs.error} /> : null}
            {programs.loading && programRows.length === 0 ? <Spinner /> : null}
            <div className="filter-row">
              <select value={programId} onChange={(event) => setProgramId(event.target.value)}>
                <option value="">— Choisir un programme —</option>
                {programRows.map((row) => (
                  <option key={String(row.id)} value={String(row.id)}>
                    {String(row.name ?? row.id)} {row.isActive === true ? "" : "(inactif)"}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-primary" onClick={issueCard} disabled={issuing || !programId}>
                {issuing ? "Émission…" : "Émettre la carte"}
              </button>
            </div>
            <p className="muted">
              La réponse contient le jeton public, l'URL de la carte et le QR code (data URL). Le jeton
              en clair n'est jamais relisible ensuite : copiez-le immédiatement.
            </p>
          </Panel>

          <ResourcePanel
            title="Cartes du client"
            description={`GET ${base}/clients/${clientId}/cards — POST …/{cardId}/rotate-token — POST …/{cardId}/revoke`}
            listPath={`${base}/clients/${clientId}/cards`}
            columns={["id", "programId", "currentStamps", "currentPoints", "rewardsEarned", "isActive", "tokenRotatedAt", "createdAt"]}
            refreshKey={refreshKey}
            emptyText="Ce client n'a encore aucune carte."
            rowActions={(row, reload) => {
              const cardId = String(row.id);
              const cardPath = `${base}/clients/${clientId}/cards/${cardId}`;
              return (
                <>
                  <ActionButton
                    label="Rotation du jeton"
                    onClick={async () => {
                      const res = await apiRequest<unknown>("POST", `${cardPath}/rotate-token`);
                      setOutput({
                        title: "Nouveau jeton de carte (visible une seule fois)",
                        payload: res,
                      });
                    }}
                    onDone={reload}
                  />
                  <ActionButton
                    label="Révoquer"
                    variant="danger"
                    confirm="Révoquer cette carte ? Le jeton public ne sera plus accepté."
                    onClick={async () => {
                      const res = await apiRequest<unknown>("POST", `${cardPath}/revoke`);
                      setOutput({ title: "Carte révoquée", payload: res });
                    }}
                    onDone={reload}
                  />
                </>
              );
            }}
          />

          <Panel
            title="Recherche d'une carte par jeton (staff)"
            description={`POST ${base}/clients/${clientId}/cards/lookup — corps { token }`}
          >
            <div className="filter-row">
              <input
                type="text"
                placeholder="Jeton public complet (≥ 32 caractères)"
                value={lookupToken}
                onChange={(event) => setLookupToken(event.target.value)}
              />
              <button type="button" className="btn btn-secondary" onClick={lookup}>
                Rechercher
              </button>
            </div>
          </Panel>
        </>
      ) : null}

      <Panel
        title="Carte publique par jeton"
        description="GET /api/v1/cards/{publicToken} — PATCH /api/v1/cards/{publicToken}/consents — GET /api/v1/cards/{publicToken}/qr"
      >
        <div className="filter-row">
          <input
            type="text"
            placeholder="Jeton public de la carte"
            value={publicToken}
            onChange={(event) => setPublicToken(event.target.value)}
          />
        </div>
        {publicState.error ? <ErrorBanner message={publicState.error} /> : null}
        {publicState.loading ? <Spinner /> : null}
        {publicToken.trim() && publicState.data !== null ? (
          <div className="two-col">
            <div>
              <h4>Réponse de la carte publique</h4>
              <JsonView value={publicState.data} />
            </div>
            <div>
              <h4>QR code</h4>
              <img
                className="qr-preview"
                src={`${getApiUrl()}/api/v1/cards/${encodeURIComponent(publicToken.trim())}/qr`}
                alt="QR code de la carte"
              />
              <DynamicForm
                fields={[
                  { name: "serviceOptIn", label: "Consentement service", type: "bool" },
                  { name: "marketingOptIn", label: "Consentement marketing", type: "bool" },
                ]}
                submitLabel="Mettre à jour les consentements (PATCH public)"
                onSubmit={async (body) => {
                  await apiRequest("PATCH", `/api/v1/cards/${encodeURIComponent(publicToken.trim())}/consents`, {
                    auth: false,
                    body,
                  });
                  publicState.reload();
                }}
                compact
              />
            </div>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Visites                                                                    */
/* -------------------------------------------------------------------------- */

const VISIT_STATUS_OPTIONS = [
  { value: "VALIDATED", label: "VALIDATED" },
  { value: "CANCELLED", label: "CANCELLED" },
];

/** Module Visites : enregistrement idempotent, liste, annulation motivée. */
export function VisitsModule({ base }: ModuleProps): ReactNode {
  const [status, setStatus] = useState("");
  const [clientFilter, setClientFilter] = useState("");
  const [cancelVisitId, setCancelVisitId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [output, setOutput] = useState<ActionOutput | null>(null);

  const createFields = useMemo<FieldDef[]>(
    () => [
      { name: "clientId", label: "Client (UUID)", type: "text", required: true },
      { name: "programId", label: "Programme (UUID)", type: "text", help: "Optionnel — programme à créditer." },
      { name: "cardId", label: "Carte (UUID)", type: "text", help: "Optionnel — carte à créditer." },
      { name: "serviceId", label: "Prestation (UUID)", type: "text", help: "Optionnel." },
      {
        name: "visitedAt",
        label: "Date et heure de la visite",
        type: "datetime",
        help: "Optionnel — par défaut, maintenant.",
      },
      { name: "amountXaf", label: "Montant (FCFA)", type: "number", help: "Optionnel." },
      { name: "isPaid", label: "Visite payée", type: "checkbox", defaultValue: true },
      {
        name: "idempotencyKey",
        label: "Clé d'idempotence",
        type: "text",
        required: true,
        defaultValue: randomKey("visit"),
        help: "Unique par visite (8 à 128 caractères : lettres, chiffres, . _ : -). Un rejeu renvoie la même visite.",
      },
      {
        name: "source",
        label: "Source",
        type: "select",
        required: true,
        options: [
          { value: "MANUAL", label: "MANUAL — saisie manuelle" },
          { value: "QR_SCAN", label: "QR_SCAN — scan QR" },
        ],
        defaultValue: "MANUAL",
      },
    ],
    []
  );

  const listQuery = {
    ...(status ? { status } : {}),
    ...(clientFilter.trim() ? { clientId: clientFilter.trim() } : {}),
  };

  return (
    <div className="stack">
      <OutputPanel output={output} onClose={() => setOutput(null)} />
      <ResourcePanel
        title="Visites"
        description={`GET/POST ${base}/visits — POST ${base}/visits/{visitId}/cancel`}
        listPath={`${base}/visits`}
        listQuery={listQuery}
        paginated
        columns={["id", "clientId", "serviceId", "visitedAt", "amountXaf", "isPaid", "status", "source", "stampsAwarded", "pointsAwarded", "rewardEarned"]}
        createFields={createFields}
        createLabel="Enregistrer une visite"
        createSuccessMessage="Visite enregistrée (tampons / points / récompense calculés par l'API)."
        refreshKey={refreshKey}
        toolbar={
          <div className="stack-tight">
            <div className="filter-row">
              <select value={status} onChange={(event) => setStatus(event.target.value)}>
                <option value="">Tous les statuts</option>
                {VISIT_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Filtrer par client (UUID)"
                value={clientFilter}
                onChange={(event) => setClientFilter(event.target.value)}
              />
            </div>
            {cancelVisitId ? (
              <div className="sub-panel">
                <h4>
                  Annuler la visite <code>{cancelVisitId}</code>
                </h4>
                <DynamicForm
                  fields={[
                    {
                      name: "reason",
                      label: "Motif d'annulation",
                      type: "textarea",
                      required: true,
                      help: "3 à 300 caractères. L'annulation est tracée dans l'audit.",
                    },
                  ]}
                  submitLabel="Confirmer l'annulation"
                  onCancel={() => setCancelVisitId(null)}
                  onSubmit={async (body) => {
                    const res = await apiRequest<unknown>("POST", `${base}/visits/${cancelVisitId}/cancel`, { body });
                    setOutput({ title: "Visite annulée", payload: res });
                    setCancelVisitId(null);
                    setRefreshKey((k) => k + 1);
                  }}
                />
              </div>
            ) : null}
          </div>
        }
        rowActions={(row) => {
          const visitStatus = String(row.status ?? "");
          if (visitStatus !== "VALIDATED") return null;
          return (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => setCancelVisitId(String(row.id))}
            >
              Annuler
            </button>
          );
        }}
        emptyText="Aucune visite."
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Parrainage                                                                 */
/* -------------------------------------------------------------------------- */

const REFERRAL_STATUS_OPTIONS = ["PENDING", "QUALIFIED", "REJECTED"];

/** Module Parrainage : parrainages, paliers, progression d'un client. */
export function ReferralsModule({ base }: ModuleProps): ReactNode {
  const [status, setStatus] = useState("");

  const tierCreateFields: FieldDef[] = [
    {
      name: "validatedReferralsRequired",
      label: "Filleuls validés requis",
      type: "number",
      required: true,
      help: "1 à 100.",
    },
    { name: "benefitType", label: "Type d'avantage", type: "select", required: true, options: BENEFIT_TYPE_OPTIONS },
    { name: "benefitValue", label: "Valeur de l'avantage", type: "number", required: true, help: "1 à 1000000." },
    { name: "serviceScope", label: "Périmètre", type: "text", defaultValue: "ALL", help: "ALL ou identifiant de périmètre." },
    {
      name: "serviceIdsJson",
      label: "Prestations ciblées (UUID séparés par des virgules)",
      type: "list",
      help: "Optionnel — laisser vide pour toutes les prestations.",
    },
    { name: "maxUsesPerReward", label: "Utilisations max. par récompense", type: "number", defaultValue: "1" },
    { name: "validityDays", label: "Validité (jours)", type: "number", defaultValue: "30" },
    { name: "sortOrder", label: "Ordre d'affichage", type: "number", defaultValue: "0" },
    { name: "isActive", label: "Palier actif", type: "checkbox", defaultValue: true },
  ];

  const tierEditFields: FieldDef[] = [
    { name: "validatedReferralsRequired", label: "Filleuls validés requis", type: "number" },
    { name: "benefitType", label: "Type d'avantage", type: "select", options: BENEFIT_TYPE_OPTIONS },
    { name: "benefitValue", label: "Valeur de l'avantage", type: "number" },
    { name: "serviceScope", label: "Périmètre", type: "text" },
    { name: "serviceIdsJson", label: "Prestations ciblées (UUID séparés par des virgules)", type: "list" },
    { name: "maxUsesPerReward", label: "Utilisations max.", type: "number" },
    { name: "validityDays", label: "Validité (jours)", type: "number" },
    { name: "sortOrder", label: "Ordre d'affichage", type: "number" },
    { name: "isActive", label: "Palier actif", type: "checkbox", defaultValue: false },
  ];

  return (
    <div className="stack">
      <ResourcePanel
        title="Parrainages"
        description={`GET ${base}/referrals?status=PENDING|QUALIFIED|REJECTED — qualification après la 1re visite payée du filleul`}
        listPath={`${base}/referrals`}
        listQuery={status ? { status } : {}}
        paginated
        columns={["id", "referrerClientId", "referredClientId", "status", "qualifiedAt", "createdAt"]}
        toolbar={
          <div className="filter-row">
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Tous les statuts</option>
              {REFERRAL_STATUS_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>
        }
        emptyText="Aucun parrainage."
      />

      <ResourcePanel
        title="Paliers de parrainage"
        description={`GET/POST ${base}/referrals/tiers — PATCH ${base}/referrals/tiers/{tierId}`}
        listPath={`${base}/referrals/tiers`}
        columns={["validatedReferralsRequired", "benefitType", "benefitValue", "serviceScope", "maxUsesPerReward", "validityDays", "isActive", "sortOrder", "id"]}
        createFields={tierCreateFields}
        createLabel="Nouveau palier"
        createSuccessMessage="Palier créé."
        editFields={tierEditFields}
        editPath={(row) => `${base}/referrals/tiers/${String(row.id)}`}
        emptyText="Aucun palier configuré."
      />

      <ClientScopedPanel
        title="Progression de parrainage d'un client"
        description={`GET ${base}/referrals/clients/{clientId}/progress`}
        loadPath={(clientId) => `${base}/referrals/clients/${clientId}/progress`}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Récompenses / redemptions                                                  */
/* -------------------------------------------------------------------------- */

/** Module Récompenses : récompenses disponibles d'un client + utilisation (redemption). */
export function RewardsModule({ base, sub }: ModuleProps): ReactNode {
  const [output, setOutput] = useState<ActionOutput | null>(null);

  return (
    <div className="stack">
      <OutputPanel output={output} onClose={() => setOutput(null)} />
      <ClientScopedPanel
        title="Récompenses disponibles d'un client"
        description={`GET ${base}/redemptions/clients/{clientId}/rewards`}
        initialClientId={sub}
        loadPath={(clientId) => `${base}/redemptions/clients/${clientId}/rewards`}
      >
        {(clientId, reload, stamp) => (
          <div className="sub-panel">
            <h4>Utiliser une récompense</h4>
            <DynamicForm
              key={`redeem-${clientId}-${stamp}`}
              fields={[
                { name: "rewardId", label: "Récompense (rewardId)", type: "text", required: true },
                { name: "visitId", label: "Visite associée (visitId)", type: "text", help: "Optionnel." },
                { name: "amountBeforeXaf", label: "Montant avant réduction (FCFA)", type: "number", required: true, defaultValue: "0" },
                {
                  name: "idempotencyKey",
                  label: "Clé d'idempotence",
                  type: "text",
                  required: true,
                  defaultValue: randomKey("redeem"),
                  help: "8 à 128 caractères (lettres, chiffres, . _ : -).",
                },
              ]}
              submitLabel={`Utiliser la récompense — POST ${base}/redemptions`}
              onSubmit={async (body) => {
                const res = await apiRequest<unknown>("POST", `${base}/redemptions`, { body });
                setOutput({ title: "Récompense utilisée", payload: res });
                reload();
              }}
              compact
            />
          </div>
        )}
      </ClientScopedPanel>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Rendez-vous                                                                */
/* -------------------------------------------------------------------------- */

export const APPOINTMENT_STATUS_OPTIONS = [
  { value: "BOOKED", label: "BOOKED — réservé" },
  { value: "CONFIRMED", label: "CONFIRMED — confirmé" },
  { value: "CANCELLED", label: "CANCELLED — annulé" },
  { value: "DONE", label: "DONE — honoré" },
  { value: "NO_SHOW", label: "NO_SHOW — absent" },
];

/** Module Rendez-vous : liste, création, changement de statut. */
export function AppointmentsModule({ base }: ModuleProps): ReactNode {
  const [status, setStatus] = useState("");
  const [clientFilter, setClientFilter] = useState("");

  const createFields: FieldDef[] = [
    { name: "clientId", label: "Client (UUID)", type: "text", required: true },
    { name: "serviceId", label: "Prestation (UUID)", type: "text", help: "Optionnel." },
    { name: "startsAt", label: "Début", type: "datetime", required: true },
    { name: "endsAt", label: "Fin", type: "datetime", help: "Optionnel." },
    { name: "notes", label: "Notes", type: "textarea", help: "500 caractères max." },
  ];

  const editFields: FieldDef[] = [
    { name: "status", label: "Nouveau statut", type: "select", required: true, options: APPOINTMENT_STATUS_OPTIONS },
  ];

  const listQuery = {
    ...(status ? { status } : {}),
    ...(clientFilter.trim() ? { clientId: clientFilter.trim() } : {}),
  };

  return (
    <ResourcePanel
      title="Rendez-vous"
      description={`GET/POST ${base}/appointments — PATCH ${base}/appointments/{appointmentId}/status`}
      listPath={`${base}/appointments`}
      listQuery={listQuery}
      paginated
      columns={["id", "clientId", "serviceId", "startsAt", "endsAt", "status", "notes"]}
      createFields={createFields}
      createLabel="Nouveau rendez-vous"
      createSuccessMessage="Rendez-vous créé."
      editFields={editFields}
      editPath={(row) => `${base}/appointments/${String(row.id)}/status`}
      toolbar={
        <div className="filter-row">
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">Tous les statuts</option>
            {APPOINTMENT_STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Filtrer par client (UUID)"
            value={clientFilter}
            onChange={(event) => setClientFilter(event.target.value)}
          />
        </div>
      }
      emptyText="Aucun rendez-vous."
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Campagnes                                                                  */
/* -------------------------------------------------------------------------- */

const CAMPAIGN_STATUS_OPTIONS = ["DRAFT", "PREVIEW", "RUNNING", "PAUSED", "DONE", "CANCELLED"];

/** Module Campagnes : création, confirmation, exécution (mise en file WhatsApp). */
export function CampaignsModule({ base }: ModuleProps): ReactNode {
  const [status, setStatus] = useState("");
  const [output, setOutput] = useState<ActionOutput | null>(null);

  const createFields: FieldDef[] = [
    { name: "name", label: "Nom de la campagne", type: "text", required: true },
    {
      name: "type",
      label: "Type",
      type: "select",
      required: true,
      defaultValue: "MARKETING",
      options: [
        { value: "MARKETING", label: "MARKETING — consentement marketing requis" },
        { value: "SERVICE", label: "SERVICE — consentement service" },
      ],
    },
    {
      name: "bodyFr",
      label: "Message (français)",
      type: "textarea",
      required: true,
      help: "Jusqu'à 1000 caractères.",
    },
    {
      name: "scheduledAt",
      label: "Programmée pour",
      type: "datetime",
      help: "Optionnel — sinon exécution manuelle ou immédiate.",
    },
  ];

  return (
    <div className="stack">
      <OutputPanel output={output} onClose={() => setOutput(null)} />
      <ResourcePanel
        title="Campagnes WhatsApp"
        description={`GET/POST ${base}/campaigns — POST ${base}/campaigns/{campaignId}/confirm — POST ${base}/campaigns/{campaignId}/execute`}
        listPath={`${base}/campaigns`}
        listQuery={status ? { status } : {}}
        paginated
        columns={["id", "name", "type", "status", "scheduledAt", "bodyFr", "createdAt"]}
        createFields={createFields}
        createLabel="Nouvelle campagne"
        createSuccessMessage="Campagne créée (statut initial DRAFT/PREVIEW)."
        toolbar={
          <div className="filter-row">
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Tous les statuts</option>
              {CAMPAIGN_STATUS_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>
        }
        rowActions={(row, reload) => {
          const campaignId = String(row.id);
          return (
            <>
              <ActionButton
                label="Confirmer"
                onClick={async () => {
                  const res = await apiRequest<unknown>("POST", `${base}/campaigns/${campaignId}/confirm`);
                  setOutput({ title: "Campagne confirmée", payload: res });
                }}
                onDone={reload}
              />
              <ActionButton
                label="Exécuter"
                variant="primary"
                confirm="Exécuter cette campagne maintenant ? Les messages seront mis en file d'attente WhatsApp pour les clients consentis."
                onClick={async () => {
                  const res = await apiRequest<unknown>("POST", `${base}/campaigns/${campaignId}/execute`);
                  setOutput({ title: "Campagne exécutée", payload: res });
                }}
                onDone={reload}
              />
            </>
          );
        }}
        emptyText="Aucune campagne."
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Forfaits prépayés                                                          */
/* -------------------------------------------------------------------------- */

const PASS_STATUS_OPTIONS = [
  { value: "ACTIVE", label: "ACTIVE" },
  { value: "EXHAUSTED", label: "EXHAUSTÉ" },
  { value: "EXPIRED", label: "EXPIRÉ" },
  { value: "CANCELLED", label: "ANNULÉ" },
];

/** Module Forfaits prépayés : catalogue, attribution, consommation, gestes, relances. */
export function PassesModule({ salonId, base, sub, onSelectClient }: ModuleProps): ReactNode {
  const [clientId, setClientId] = useState((sub ?? "").trim());
  const [refreshKey, setRefreshKey] = useState(0);
  const [output, setOutput] = useState<ActionOutput | null>(null);

  const plans = useApi<unknown>(`${base}/pass-plans?includeInactive=true`);
  const planRows = extractRows(plans.data);

  return (
    <div className="stack">
      <OutputPanel output={output} onClose={() => setOutput(null)} />

      {/* Catalogue des forfaits */}
      <ResourcePanel
        title="Catalogue des forfaits prépayés"
        description={`GET/POST ${base}/pass-plans — PATCH ${base}/pass-plans/{planId}`}
        listPath={`${base}/pass-plans`}
        columns={["name", "sessionLabel", "sessionCount", "validityDays", "priceXaf", "isActive", "id"]}
        createFields={[
          { name: "name", label: "Nom du forfait", type: "text", required: true, placeholder: "Carte 10 séances" },
          { name: "sessionLabel", label: "Libellé d'unité", type: "text", defaultValue: "séance", help: "séance, soin, prestation…" },
          { name: "sessionCount", label: "Nombre de séances", type: "number", required: true, defaultValue: "5", help: "1 à 100." },
          { name: "validityDays", label: "Validité (jours)", type: "number", required: true, defaultValue: "30", help: "1 à 730." },
          { name: "priceXaf", label: "Prix (FCFA)", type: "number", defaultValue: "0", help: "0 à 10 000 000." },
          { name: "serviceId", label: "Prestation liée (UUID)", type: "text", help: "Optionnel — restreint le forfait à une prestation." },
          { name: "isActive", label: "Actif", type: "checkbox", defaultValue: true },
        ]}
        createLabel="Nouveau forfait"
        createSuccessMessage="Forfait créé au catalogue."
        refreshKey={refreshKey}
        emptyText="Aucun forfait au catalogue."
      />

      {/* Forfaits des clients */}
      <ClientScopedPanel
        title="Forfaits d'une cliente"
        description={`GET/POST ${base}/clients/{clientId}/passes — consommer, offrir, prolonger, annuler`}
        initialClientId={clientId}
        onClientChange={(next) => setClientId(next)}
        loadPath={(cid) => `${base}/clients/${cid}/passes`}
      >
        {(cid, reload, stamp) => (
          <div className="client-scoped-children">
            <ResourcePanel
              title="Forfaits détenus"
              description={`GET ${base}/clients/${cid}/passes`}
              listPath={`${base}/clients/${cid}/passes`}
              columns={["planName", "sessionLabel", "totalSessions", "remainingSessions", "status", "expiresAt", "id"]}
              extract={(payload) => {
                if (!isRecord(payload) || !Array.isArray(payload.data)) return [];
                return payload.data;
              }}
              refreshKey={refreshKey}
              emptyText="Ce client n'a aucun forfait."
              rowActions={(row, r) => {
                const pid = String(row.id);
                const status = String(row.status ?? "");
                const remaining = Number(row.remainingSessions ?? 0);
                return (
                  <>
                    <ActionButton
                      label="Décompter"
                      variant="secondary"
                      disabled={status !== "ACTIVE" || remaining <= 0}
                      onClick={async () => {
                        const res = await apiRequest<unknown>(
                          "POST",
                          `${base}/clients/${cid}/passes/${pid}/consume`,
                          { body: { sessions: 1, reason: "Visite validée" } }
                        );
                        setOutput({ title: "Séance décomptée", payload: res });
                        r();
                      }}
                    />
                    {status === "ACTIVE" ? (
                      <>
                        <ActionButton
                          label="Offrir une séance"
                          variant="secondary"
                          onClick={async () => {
                            const reason = window.prompt("Motif du geste commercial :", "Geste commercial");
                            if (!reason) return;
                            const res = await apiRequest<unknown>(
                              "POST",
                              `${base}/clients/${cid}/passes/${pid}/gift`,
                              { body: { sessions: 1, reason } }
                            );
                            setOutput({ title: "Séance offerte", payload: res });
                            r();
                          }}
                        />
                        <ActionButton
                          label="Prolonger"
                          variant="secondary"
                          onClick={async () => {
                            const days = window.prompt("Nombre de jours à ajouter :", "30");
                            if (!days) return;
                            const res = await apiRequest<unknown>(
                              "POST",
                              `${base}/clients/${cid}/passes/${pid}/extend`,
                              { body: { additionalDays: Number(days), reason: "Prolongation manuelle" } }
                            );
                            setOutput({ title: "Forfait prolongé", payload: res });
                            r();
                          }}
                        />
                      </>
                    ) : null}
                    <ActionButton
                      label="Annuler"
                      variant="danger"
                      confirm="Annuler ce forfait ? Les séances restantes sont perdues."
                      disabled={status === "CANCELLED"}
                      onClick={async () => {
                        const reason = window.prompt("Motif d'annulation :", "");
                        if (!reason) return;
                        const res = await apiRequest<unknown>(
                          "POST",
                          `${base}/clients/${cid}/passes/${pid}/cancel`,
                          { body: { reason } }
                        );
                        setOutput({ title: "Forfait annulé", payload: res });
                        r();
                      }}
                    />
                  </>
                );
              }}
            />

            {/* Achat d'un nouveau forfait */}
            <Panel
              title="Vendre / attribuer un forfait"
              description={`POST ${base}/clients/${cid}/passes — corps { planId, priceXaf?, notes? }`}
            >
              {planRows.length === 0 ? (
                <p className="empty-state">Créez d'abord un forfait au catalogue.</p>
              ) : (
                <>
                  <form className="filter-row" onSubmit={(event) => {
                    event.preventDefault();
                  }}>
                    <select>
                      <option value="">Choisir un forfait</option>
                      {planRows.map((row) => (
                        <option key={String(row.id)} value={String(row.id)}>
                          {String(row.name ?? row.id)} ({String(row.sessionCount ?? 0)} {String(row.sessionLabel ?? "séance")}s)
                        </option>
                      ))}
                    </select>
                    <input type="number" placeholder="Prix payé (FCFA)" />
                    <input type="text" placeholder="Notes (optionnel)" />
                    <button type="button" className="btn btn-primary" disabled>
                      Attribuer le forfait
                    </button>
                  </form>
                  <p className="muted">
                    Utilisez l'explorateur d'API (ApiExplorer) pour attribuer un forfait avec le corps JSON
                    <code>{ JSON.stringify({ planId: "", priceXaf: 0, notes: "" }) }</code>.
                  </p>
                </>
              )}
            </Panel>
          </div>
        )}
      </ClientScopedPanel>

      {/* Relances */}
      <ResourcePanel
        title="Forfaits à relancer"
        description={`GET ${base}/passes/a-relancer — solde faible ou expiration proche`}
        listPath={`${base}/passes/a-relancer?days=7&lowThreshold=1`}
        refreshKey={refreshKey}
        columns={["planName", "sessionLabel", "remainingSessions", "expiresAt", "reminderReasons", "client.firstName", "client.phoneE164"]}
        emptyText="Aucun forfait à relancer."
      />
    </div>
  );
}
