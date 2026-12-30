import {
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { apiRequest, errorMessage, type QueryParams } from "./api";

export type Row = Record<string, unknown>;

export function isRecord(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Extrait un tableau de lignes d'une réponse API (`{ data }`, `{ items }`, tableau direct…). */
export function extractRows(payload: unknown): Row[] {
  if (Array.isArray(payload)) return payload.filter(isRecord);
  if (!isRecord(payload)) return [];
  const candidates = ["data", "items", "results", "rows", "clients", "visits", "salons", "rewards", "conversations"];
  for (const key of candidates) {
    const value = payload[key];
    if (Array.isArray(value)) return value.filter(isRecord);
  }
  for (const value of Object.values(payload)) {
    if (Array.isArray(value) && value.every(isRecord)) return value;
  }
  return [];
}

/** Extrait le total de pagination éventuel d'une réponse API. */
export function extractTotal(payload: unknown): number | null {
  if (!isRecord(payload)) return null;
  if (typeof payload.total === "number") return payload.total;
  if (isRecord(payload.pagination) && typeof payload.pagination.total === "number") {
    return payload.pagination.total;
  }
  return null;
}

export interface ApiState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  /** Incrémenté à chaque chargement réussi (permet de réinitialiser les formulaires). */
  stamp: number;
  reload: () => void;
}

/** Charge une ressource GET et expose data / error / loading / reload. */
export function useApi<T>(path: string | null, query?: QueryParams): ApiState<T> {
  const queryKey = JSON.stringify(query ?? {});
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean; stamp: number }>({
    data: null,
    error: null,
    loading: path !== null,
    stamp: 0,
  });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!path) {
      setState({ data: null, error: null, loading: false, stamp: 0 });
      return;
    }
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    const parsedQuery = JSON.parse(queryKey) as QueryParams;
    apiRequest<T>("GET", path, { query: parsedQuery })
      .then((data) => {
        if (cancelled) return;
        setState((prev) => ({ data, error: null, loading: false, stamp: prev.stamp + 1 }));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState((prev) => ({ data: null, error: errorMessage(err), loading: false, stamp: prev.stamp }));
      });
    return () => {
      cancelled = true;
    };
  }, [path, queryKey, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data: state.data, error: state.error, loading: state.loading, stamp: state.stamp, reload };
}

/** Lit le hash courant de l'URL (routage sans dépendance). */
export function useHash(): string {
  const [hash, setHash] = useState<string>(() => window.location.hash);
  useEffect(() => {
    const onChange = (): void => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return hash;
}

export function navigate(hash: string): void {
  if (window.location.hash === hash) return;
  window.location.hash = hash;
}

const COLUMN_LABELS: Record<string, string> = {
  id: "ID",
  salonId: "Salon",
  clientId: "Client",
  programId: "Programme",
  cardId: "Carte",
  visitId: "Visite",
  serviceId: "Prestation",
  appointmentId: "RDV",
  campaignId: "Campagne",
  conversationId: "Conversation",
  rewardId: "Récompense",
  referrerClientId: "Parrain",
  referredClientId: "Filleul",
  firstName: "Prénom",
  lastName: "Nom",
  fullName: "Nom complet",
  name: "Nom",
  email: "Email",
  phone: "Téléphone",
  phoneE164: "Téléphone",
  status: "Statut",
  role: "Rôle",
  isActive: "Actif",
  isSuperAdmin: "Super admin",
  createdAt: "Créé le",
  updatedAt: "Modifié le",
  visitedAt: "Visité le",
  startsAt: "Début",
  endsAt: "Fin",
  amountXaf: "Montant (FCFA)",
  priceXaf: "Prix (FCFA)",
  rewardLabel: "Récompense",
  rewardPointsThreshold: "Seuil récompense",
  pointsPerVisit: "Points / visite",
  stampsTarget: "Tampons requis",
  type: "Type",
  slug: "Slug",
  address: "Adresse",
  clientNumber: "N° client",
  clientCount: "Clients",
  visitCount: "Visites",
  salonName: "Salon",
  planCode: "Plan",
  periodEnd: "Fin de période",
  periodStart: "Début de période",
  benefitType: "Type d'avantage",
  benefitValue: "Valeur avantage",
  validatedReferralsRequired: "Filleuls requis",
  remainingUses: "Utilisations restantes",
  expiresAt: "Expire le",
  label: "Libellé",
  bodyFr: "Message (FR)",
  scheduledAt: "Programmée le",
  tokenHash: "Empreinte jeton",
  publicTokenHash: "Empreinte jeton public",
  source: "Source",
  isPaid: "Payée",
  isHaircut: "Coupe",
  isActiveLabel: "Actif",
  sessionLabel: "Unité",
  sessionCount: "Séances",
  validityDays: "Validité (j)",
  totalSessions: "Total",
  remainingSessions: "Restantes",
  reminderReasons: "Rappel",
  "client.firstName": "Prénom",
  "client.phoneE164": "Téléphone",
};

export function columnLabel(column: string): string {
  return COLUMN_LABELS[column] ?? column;
}

/** Formate une valeur de cellule pour l'affichage tabulaire. */
export function formatCell(key: string, value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Oui" : "Non";
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? value : date.toLocaleString("fr-FR");
    }
    if ((key === "id" || key.endsWith("Id")) && value.length === 36) return `${value.slice(0, 8)}…`;
    if (value.length > 64) return `${value.slice(0, 61)}…`;
    return value;
  }
  if (typeof value === "number") return value.toLocaleString("fr-FR");
  try {
    const text = JSON.stringify(value) ?? "—";
    return text.length > 64 ? `${text.slice(0, 61)}…` : text;
  } catch {
    return "—";
  }
}

export function JsonView({ value }: { value: unknown }): ReactNode {
  let text: string;
  try {
    text = JSON.stringify(value, null, 2) ?? "null";
  } catch {
    text = String(value);
  }
  return <pre className="json-view">{text}</pre>;
}

export function ErrorBanner({ message }: { message: string | null }): ReactNode {
  if (!message) return null;
  return (
    <div className="alert alert-error" role="alert">
      {message}
    </div>
  );
}

export function Notice({ children, kind = "info" }: { children: ReactNode; kind?: "info" | "success" | "warning" }): ReactNode {
  return <div className={`alert alert-${kind}`}>{children}</div>;
}

export function Spinner({ label = "Chargement…" }: { label?: string }): ReactNode {
  return <div className="loading-line">{label}</div>;
}

export function Panel({
  title,
  description,
  actions,
  children,
  tone,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  tone?: "default" | "flat";
}): ReactNode {
  return (
    <section className={`panel ${tone === "flat" ? "panel-flat" : ""}`}>
      {title || actions ? (
        <div className="panel-head">
          <div>
            {title ? <h3 className="panel-title">{title}</h3> : null}
            {description ? <p className="muted panel-desc">{description}</p> : null}
          </div>
          {actions ? <div className="panel-actions">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: ReactNode; hint?: string }): ReactNode {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint ? <div className="stat-hint">{hint}</div> : null}
    </div>
  );
}

export interface ActionButtonProps {
  label: string;
  onClick: () => Promise<unknown> | unknown;
  busyLabel?: string;
  confirm?: string;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  disabled?: boolean;
  title?: string;
  onDone?: () => void;
}

/** Bouton d'action asynchrone avec confirmation optionnelle et affichage d'erreur local. */
export function ActionButton({
  label,
  onClick,
  busyLabel,
  confirm,
  variant = "secondary",
  disabled,
  title,
  onDone,
}: ActionButtonProps): ReactNode {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClick = (): void => {
    if (busy || disabled) return;
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    setError(null);
    Promise.resolve()
      .then(() => onClick())
      .then(() => {
        onDone?.();
      })
      .catch((err: unknown) => {
        setError(errorMessage(err));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <span className="action-wrap">
      <button
        type="button"
        className={`btn btn-${variant} btn-sm`}
        onClick={handleClick}
        disabled={busy || disabled}
        title={title ?? label}
      >
        {busy ? busyLabel ?? "…" : label}
      </button>
      {error ? (
        <span className="inline-error" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}

export function statusBadgeClass(status: unknown): string {
  if (typeof status !== "string") return "badge";
  const s = status.toUpperCase();
  if (["ACTIVE", "QUALIFIED", "CONFIRMED", "DONE", "VALIDATED", "PAID"].includes(s)) return "badge badge-green";
  if (["SUSPENDED", "CANCELLED", "REVOKED", "REJECTED", "NO_SHOW", "ANONYMIZED", "PAST_DUE"].includes(s)) return "badge badge-red";
  if (["TRIAL", "PENDING", "BOOKED", "DRAFT", "PREVIEW"].includes(s)) return "badge badge-amber";
  return "badge badge-blue";
}
