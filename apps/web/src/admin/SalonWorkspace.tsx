import type { ReactNode } from "react";
import {
  CatalogModule,
  ClientsModule,
  ProgramsModule,
  SalonOverviewModule,
  TeamModule,
} from "./modulesCore";
import {
  RelancesModule,
  IaModule,
  StatsModule,
  SubscriptionModule,
} from "./modulesConfig";
import {
  AppointmentsModule,
  CampaignsModule,
  CardsModule,
  ReferralsModule,
  RewardsModule,
  VisitsModule,
} from "./modulesOps";
import { ErrorBanner, navigate, statusBadgeClass, useApi } from "./ui";

interface SalonDetailResponse {
  salon?: {
    id?: string;
    name?: string;
    slug?: string;
    status?: string;
  };
  subscription?: {
    planCode?: string;
    status?: string;
  } | null;
}

const TABS = [
  { id: "overview", label: "Vue d'ensemble" },
  { id: "clients", label: "Clients" },
  { id: "team", label: "Équipe" },
  { id: "programs", label: "Programmes" },
  { id: "catalog", label: "Catalogue" },
  { id: "cards", label: "Cartes" },
  { id: "visits", label: "Visites" },
  { id: "referrals", label: "Parrainage" },
  { id: "rewards", label: "Récompenses" },
  { id: "appointments", label: "Rendez-vous" },
  { id: "campaigns", label: "Campagnes" },
  { id: "relances", label: "Relances" },
  { id: "ia", label: "Confirmation IA" },
  { id: "subscription", label: "Abonnement" },
  { id: "stats", label: "Statistiques" },
] as const;

type SalonTab = (typeof TABS)[number]["id"];

function isSalonTab(value: string): value is SalonTab {
  return TABS.some((tab) => tab.id === value);
}

/** Espace de travail d'un salon : tous les modules scopés `/api/v1/salons/{salonId}/*`. */
export function SalonWorkspace({
  salonId,
  tab,
  sub,
}: {
  salonId: string;
  tab: string;
  sub?: string;
}): ReactNode {
  const detail = useApi<SalonDetailResponse>(`/api/v1/admin/salons/${encodeURIComponent(salonId)}`);
  const activeTab: SalonTab = isSalonTab(tab) ? tab : "overview";
  const base = `/api/v1/salons/${encodeURIComponent(salonId)}`;

  const go = (target: SalonTab, clientId?: string): void => {
    navigate(
      `#admin/salons/${encodeURIComponent(salonId)}/${target}${clientId ? `/${encodeURIComponent(clientId)}` : ""}`
    );
  };

  const salon = detail.data?.salon;
  const subscription = detail.data?.subscription;
  const selectClientOnCurrentTab = (clientId: string): void => {
    if (clientId) go(activeTab, clientId);
  };

  return (
    <div className="stack">
      <div className="salon-banner">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate("#admin/salons")}>
          ← Tous les salons
        </button>
        <h2>{salon?.name ?? "Salon"}</h2>
        <div className="salon-meta">
          {salon?.slug ? <span className="kv-mono">/{salon.slug}</span> : null}
          {salon?.status ? <span className={statusBadgeClass(salon.status)}>{salon.status}</span> : null}
          {subscription ? (
            <span className="badge badge-blue">
              Abonnement : {subscription.planCode ?? "?"} ({subscription.status ?? "?"})
            </span>
          ) : (
            <span className="badge badge-amber">Aucun abonnement</span>
          )}
          <span className="kv-mono muted">{salonId}</span>
        </div>
      </div>

      {detail.error ? <ErrorBanner message={detail.error} /> : null}

      <nav className="tabs" aria-label="Modules du salon">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`tab ${activeTab === item.id ? "tab-active" : ""}`}
            onClick={() => go(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {activeTab === "overview" ? <SalonOverviewModule salonId={salonId} base={base} /> : null}
      {activeTab === "clients" ? (
        <ClientsModule salonId={salonId} base={base} onOpenCards={(clientId) => go("cards", clientId)} />
      ) : null}
      {activeTab === "team" ? <TeamModule salonId={salonId} base={base} /> : null}
      {activeTab === "programs" ? <ProgramsModule salonId={salonId} base={base} /> : null}
      {activeTab === "catalog" ? <CatalogModule salonId={salonId} base={base} /> : null}
      {activeTab === "cards" ? (
        <CardsModule
          salonId={salonId}
          base={base}
          sub={sub}
          onSelectClient={(clientId) => go("cards", clientId)}
        />
      ) : null}
      {activeTab === "visits" ? <VisitsModule salonId={salonId} base={base} /> : null}
      {activeTab === "referrals" ? <ReferralsModule salonId={salonId} base={base} /> : null}
      {activeTab === "rewards" ? (
        <RewardsModule
          salonId={salonId}
          base={base}
          sub={sub}
          onSelectClient={selectClientOnCurrentTab}
        />
      ) : null}
      {activeTab === "appointments" ? <AppointmentsModule salonId={salonId} base={base} /> : null}
      {activeTab === "campaigns" ? <CampaignsModule salonId={salonId} base={base} /> : null}
      {activeTab === "relances" ? (
        <RelancesModule
          salonId={salonId}
          base={base}
          sub={sub}
          onSelectClient={selectClientOnCurrentTab}
        />
      ) : null}
      {activeTab === "ia" ? <IaModule salonId={salonId} base={base} /> : null}
      {activeTab === "subscription" ? <SubscriptionModule salonId={salonId} base={base} /> : null}
      {activeTab === "stats" ? <StatsModule salonId={salonId} base={base} /> : null}
    </div>
  );
}
