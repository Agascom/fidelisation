import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import AdminApp from "./admin/AdminApp";
import { describeNetworkError, getApiUrl } from "./apiConfig";

interface CardVisit {
  id?: string;
  visitedAt: string;
  serviceName?: string | null;
  amountXaf?: number | null;
  stampsAwarded?: number | null;
  pointsAwarded?: number | null;
  rewardEarned?: boolean | number | null;
}

interface CardSalon {
  name: string;
  address?: string | null;
  phoneE164?: string | null;
}

interface CardProgram {
  name: string;
  type?: string;
  stampsTarget?: number | null;
  rewardPointsThreshold?: number | null;
  rewardLabel?: string | null;
}

interface CardConsents {
  serviceOptIn: boolean;
  marketingOptIn: boolean;
}

interface CardPass {
  id?: string;
  planName?: string | null;
  sessionLabel?: string | null;
  totalSessions?: number | null;
  remainingSessions?: number | null;
  expiresAt?: string | null;
  purchasedAt?: string | null;
  status?: string | null;
}

interface CardData {
  brandName: string;
  salon: CardSalon | null;
  client?: { firstName?: string | null; clientNumber?: string | null } | null;
  program: CardProgram | null;
  card: {
    currentStamps?: number;
    currentPoints?: number;
    rewardsEarned: number;
  };
  consents?: CardConsents;
  visits: CardVisit[];
  passes: CardPass[];
  qrUrl: string;
}

async function fetchCard(token: string): Promise<CardData> {
  let res: Response;
  try {
    res = await fetch(`${getApiUrl()}/api/v1/cards/${encodeURIComponent(token)}`, {
      headers: { Accept: "application/json" },
    });
  } catch (error) {
    throw new Error(describeNetworkError(getApiUrl(), error));
  }
  if (!res.ok) {
    throw new Error(
      res.status === 404
        ? "Carte introuvable ou révoquée. Vérifiez le jeton saisi."
        : `Impossible de charger la carte (erreur ${res.status}).`
    );
  }
  return (await res.json()) as CardData;
}

async function patchConsents(token: string, consents: CardConsents): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${getApiUrl()}/api/v1/cards/${encodeURIComponent(token)}/consents`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(consents),
    });
  } catch (error) {
    throw new Error(describeNetworkError(getApiUrl(), error));
  }
  if (!res.ok) {
    let message = `Impossible d'enregistrer vos préférences (erreur ${res.status}).`;
    try {
      const payload: unknown = await res.json();
      if (payload && typeof payload === "object") {
        const record = payload as Record<string, unknown>;
        const errorValue = record.error;
        if (errorValue && typeof errorValue === "object") {
          const nested = errorValue as Record<string, unknown>;
          if (typeof nested.message === "string") message = nested.message;
        } else if (typeof errorValue === "string") {
          message = errorValue;
        } else if (typeof record.message === "string") {
          message = record.message;
        }
      }
    } catch {
      // Corps non JSON : on conserve le message générique.
    }
    throw new Error(message);
  }
}

/**
 * Point d'entrée : `#admin...` ouvre la console Super Admin,
 * tout le reste affiche la carte de fidélité client (PWA).
 */
export default function App() {
  const [isAdmin, setIsAdmin] = useState(() => window.location.hash.startsWith("#admin"));

  useEffect(() => {
    const onHashChange = () => setIsAdmin(window.location.hash.startsWith("#admin"));
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  if (isAdmin) return <AdminApp />;
  return <CardApp />;
}

const styles: Record<string, CSSProperties> = {
  container: { fontFamily: "sans-serif", maxWidth: 500, margin: "0 auto", padding: 16 },
  header: { textAlign: "center", padding: "32px 16px 16px" },
  brand: { fontSize: 32, fontWeight: "bold", color: "#102A43", margin: "0 0 8px" },
  subtitle: { fontSize: 18, color: "#555", margin: 0 },
  greeting: { fontSize: 14, color: "#555", marginTop: 8 },
  card: { background: "#F0F4F8", borderRadius: 12, padding: 20, marginBottom: 20 },
  salonName: { fontSize: 20, fontWeight: "bold", marginBottom: 4 },
  salonAddress: { fontSize: 14, color: "#555", marginBottom: 4 },
  salonPhone: { fontSize: 14, color: "#555", marginBottom: 16 },
  qrBlock: { display: "flex", flexDirection: "column", alignItems: "center", gap: 8 },
  qrImage: { width: 180, height: 180, background: "#FFFFFF", borderRadius: 8, padding: 6 },
  qrLabel: { fontSize: 13, color: "#555", margin: 0 },
  panel: {
    background: "#FFFFFF",
    borderRadius: 12,
    padding: 20,
    marginBottom: 20,
    border: "1px solid #E2E8F0",
  },
  sectionTitle: { fontSize: 16, fontWeight: "bold", margin: "0 0 10px", color: "#102A43" },
  programName: { fontSize: 16, fontWeight: 600, marginBottom: 10, color: "#102A43" },
  stampsBar: { width: "100%", height: 24, background: "#E2E8F0", borderRadius: 12, overflow: "hidden", marginBottom: 8 },
  stampsProgress: { height: "100%", background: "#2ECC71", borderRadius: 12, transition: "width 0.4s ease" },
  stampsText: { fontSize: 14, margin: "4px 0", color: "#102A43", fontWeight: 600 },
  rewardText: { fontSize: 14, color: "#555", margin: "4px 0 0" },
  rewardEarned: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#1B7F4B",
    background: "#E3F4EA",
    borderRadius: 8,
    padding: "10px 12px",
    margin: "12px 0 0",
  },
  visitList: { listStyle: "none", padding: 0, margin: 0 },
  visitItem: {
    padding: "12px 0",
    borderBottom: "1px solid #E2E8F0",
    fontSize: 14,
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  visitTop: { display: "flex", justifyContent: "space-between", gap: 12 },
  visitDate: { fontWeight: 600, color: "#102A43" },
  visitAmount: { color: "#102A43", whiteSpace: "nowrap" },
  visitMeta: { display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" },
  visitService: { color: "#555" },
  gainBadge: {
    fontSize: 11.5,
    fontWeight: 700,
    padding: "2px 8px",
    borderRadius: 999,
    background: "#E3F4EA",
    color: "#16653F",
  },
  rewardBadge: {
    fontSize: 11.5,
    fontWeight: 700,
    padding: "2px 8px",
    borderRadius: 999,
    background: "#FDF3DC",
    color: "#7C5A10",
  },
  consent: { background: "#F0F4F8", borderRadius: 12, padding: 16, marginBottom: 20 },
  consentLabel: { display: "flex", alignItems: "flex-start", gap: 8, marginBottom: 10, fontSize: 14, cursor: "pointer" },
  consentInput: { marginTop: 3, width: 16, height: 16, flexShrink: 0, accentColor: "#102A43" },
  consentHelp: { display: "block", fontSize: 12, color: "#627D98", marginTop: 2 },
  saveBtn: {
    marginTop: 4,
    padding: "10px 20px",
    backgroundColor: "#102A43",
    color: "#FFFFFF",
    border: "none",
    borderRadius: 6,
    cursor: "pointer",
    fontSize: 14,
    fontWeight: 600,
  },
  footer: { paddingTop: 20, borderTop: "1px solid #E2E8F0", fontSize: 12, color: "#666", textAlign: "center" },
  install: { marginTop: 0, marginBottom: 10 },
  adminLink: { color: "#627D98", textDecoration: "none", fontWeight: 600 },
  tokenForm: {
    background: "#FFFFFF",
    borderRadius: 12,
    padding: 24,
    marginBottom: 24,
    border: "1px solid #E2E8F0",
    textAlign: "center",
  },
  tokenPrompt: { margin: "0 0 16px", fontSize: 14, color: "#555" },
  tokenInput: {
    padding: "10px 12px",
    border: "1px solid #ccc",
    borderRadius: 6,
    fontSize: 14,
    width: "70%",
    maxWidth: 300,
    marginBottom: 12,
  },
  tokenBtn: {
    padding: "10px 24px",
    backgroundColor: "#102A43",
    color: "#FFFFFF",
    border: "none",
    borderRadius: 6,
    cursor: "pointer",
    fontSize: 14,
    fontWeight: 600,
  },
  errorText: { color: "#C0392B", fontSize: 14, marginBottom: 0, marginTop: 12 },
  successText: { color: "#16653F", fontSize: 13.5, margin: "8px 0 0" },
  loading: { textAlign: "center", color: "#555", fontSize: 14, padding: "24px 0" },
  noVisits: { fontSize: 14, color: "#555", marginTop: 8 },
  noPasses: { fontSize: 14, color: "#555", marginTop: 8 },
  passItem: {
    padding: "12px 0",
    borderBottom: "1px solid #E2E8F0",
    fontSize: 14,
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  passTop: { display: "flex", justifyContent: "space-between", gap: 12 },
  passPlan: { fontWeight: 600, color: "#102A43" },
  passSessions: { color: "#102A43", whiteSpace: "nowrap" },
  passMeta: { display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" },
  passStatusBadge: {
    fontSize: 11.5,
    fontWeight: 700,
    padding: "2px 8px",
    borderRadius: 999,
    color: "#FFFFFF",
  },
  passStatusActive: { background: "#16653F" },
  passStatusExhausted: { background: "#7C5A10" },
  passStatusExpired: { background: "#DC2626" },
  passStatusCancelled: { background: "#6B7280" },
  changeCardBtn: {
    background: "transparent",
    border: "1px solid #CBD5E1",
    borderRadius: 6,
    padding: "6px 12px",
    fontSize: 12.5,
    fontWeight: 600,
    color: "#627D98",
    cursor: "pointer",
  },
};

function CardFooter(): ReactNode {
  return (
    <footer style={styles.footer}>
      <p style={styles.install}>Installez cette page sur votre écran d&apos;accueil (PWA).</p>
      <a style={styles.adminLink} href="#admin">
        Espace Super Admin
      </a>
    </footer>
  );
}

function CardApp() {
  const [token, setToken] = useState("");
  const [activeToken, setActiveToken] = useState("");
  const [card, setCard] = useState<CardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [consentService, setConsentService] = useState(true);
  const [consentMarketing, setConsentMarketing] = useState(false);
  const [consentSaving, setConsentSaving] = useState(false);
  const [consentMessage, setConsentMessage] = useState("");
  const [consentError, setConsentError] = useState("");

  const loadCard = (rawToken: string) => {
    const value = rawToken.trim();
    if (!value) {
      setError("Saisissez le jeton inscrit sur votre carte.");
      return;
    }
    setLoading(true);
    setError("");
    setConsentMessage("");
    setConsentError("");
    setActiveToken(value);
    window.history.replaceState({}, "", `${window.location.pathname}?token=${encodeURIComponent(value)}`);
    fetchCard(value)
      .then((data) => {
        setCard(data);
        setConsentService(data.consents?.serviceOptIn ?? false);
        setConsentMarketing(data.consents?.marketingOptIn ?? false);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setCard(null);
        setError(err instanceof Error ? err.message : "Carte introuvable ou révoquée.");
        setLoading(false);
      });
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get("token");
    if (t) {
      setToken(t);
      loadCard(t);
    }
  }, []);

  const submitToken = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    loadCard(token);
  };

  const resetCard = () => {
    setCard(null);
    setActiveToken("");
    setToken("");
    setError("");
    setConsentMessage("");
    setConsentError("");
    window.history.replaceState({}, "", window.location.pathname + window.location.hash);
  };

  const saveConsents = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeToken || consentSaving) return;
    setConsentSaving(true);
    setConsentMessage("");
    setConsentError("");
    patchConsents(activeToken, { serviceOptIn: consentService, marketingOptIn: consentMarketing })
      .then(() => {
        setConsentMessage("Vos préférences de consentement ont été enregistrées.");
      })
      .catch((err: unknown) => {
        setConsentError(err instanceof Error ? err.message : "Impossible d'enregistrer vos préférences.");
      })
      .finally(() => {
        setConsentSaving(false);
      });
  };

  if (!card && !loading) {
    return (
      <div style={styles.container}>
        <header style={styles.header}>
          <h1 style={styles.brand}>FideliSalon</h1>
          <p style={styles.subtitle}>Votre carte de fidélité digitale</p>
        </header>
        <form style={styles.tokenForm} onSubmit={submitToken}>
          <p style={styles.tokenPrompt}>Entrez le jeton de votre carte :</p>
          <input
            type="text"
            id="cardToken"
            placeholder="Ex : ABC123XYZ"
            style={styles.tokenInput}
            value={token}
            autoCapitalize="characters"
            autoComplete="off"
            onChange={(e) => setToken(e.target.value)}
          />
          <div>
            <button type="submit" style={styles.tokenBtn} disabled={loading}>
              {loading ? "Ouverture…" : "Ouvrir ma carte"}
            </button>
          </div>
          {error ? <p style={styles.errorText}>{error}</p> : null}
        </form>
        <CardFooter />
      </div>
    );
  }

  if (!card) {
    return (
      <div style={styles.container}>
        <header style={styles.header}>
          <h1 style={styles.brand}>FideliSalon</h1>
          <p style={styles.loading}>Chargement de votre carte…</p>
        </header>
      </div>
    );
  }

  const qrSrc = /^https?:\/\//i.test(card.qrUrl)
    ? card.qrUrl
    : `${getApiUrl()}${card.qrUrl.startsWith("/") ? "" : "/"}${card.qrUrl}`;
  const clientFirstName = card.client?.firstName ?? "";
  const program = card.program;
  const isPoints = program?.type === "POINTS";
  const currentValue = isPoints ? card.card.currentPoints ?? 0 : card.card.currentStamps ?? 0;
  const targetValue = isPoints ? program?.rewardPointsThreshold ?? 0 : program?.stampsTarget ?? 0;
  const unit = isPoints ? "points" : "tampons";
  const progressPct = targetValue > 0 ? Math.min(100, Math.round((currentValue / targetValue) * 100)) : 0;
  const consentsEditable = Boolean(card.consents);

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <h1 style={styles.brand}>{card.brandName || "FideliSalon"}</h1>
        <p style={styles.subtitle}>Votre carte de fidélité digitale</p>
        {clientFirstName ? (
          <p style={styles.greeting}>
            Bonjour {clientFirstName}
            {card.client?.clientNumber ? ` · Carte n° ${card.client.clientNumber}` : ""}
          </p>
        ) : null}
      </header>

      <div style={styles.card}>
        <h2 style={styles.salonName}>{card.salon ? card.salon.name : "Salon"}</h2>
        <p style={styles.salonAddress}>
          {card.salon ? card.salon.address ?? "Adresse non renseignée" : ""}
        </p>
        <p style={styles.salonPhone}>{card.salon ? card.salon.phoneE164 ?? "" : ""}</p>
        <div style={styles.qrBlock}>
          <img src={qrSrc} alt="QR code de votre carte de fidélité" style={styles.qrImage} />
          <p style={styles.qrLabel}>Présentez ce QR code en caisse pour cumuler vos avantages</p>
        </div>
      </div>

      <div style={styles.panel}>
        <h3 style={styles.sectionTitle}>Votre programme de fidélité</h3>
        <p style={styles.programName}>{program ? program.name : "Aucun programme actif"}</p>
        {program && targetValue > 0 ? (
          <>
            <div style={styles.stampsBar} aria-hidden="true">
              <div style={{ ...styles.stampsProgress, width: `${progressPct}%` }} />
            </div>
            <p style={styles.stampsText}>
              {currentValue} / {targetValue} {unit}
            </p>
          </>
        ) : null}
        {program?.rewardLabel ? (
          <p style={styles.rewardText}>
            Récompense : <strong>{program.rewardLabel}</strong>
          </p>
        ) : null}
        {card.card.rewardsEarned > 0 ? (
          <p style={styles.rewardEarned}>
            {card.card.rewardsEarned} récompense{card.card.rewardsEarned > 1 ? "s" : ""} disponible
            {card.card.rewardsEarned > 1 ? "s" : ""} — à réclamer en caisse.
          </p>
        ) : null}
      </div>

      <div style={styles.panel}>
        <h3 style={styles.sectionTitle}>Dernières visites</h3>
        {card.visits.length === 0 ? (
          <p style={styles.noVisits}>Aucune visite enregistrée pour l&apos;instant.</p>
        ) : (
          <ul style={styles.visitList}>
            {card.visits.map((v, i) => (
              <li key={v.id ?? i} style={styles.visitItem}>
                <div style={styles.visitTop}>
                  <span style={styles.visitDate}>
                    {new Date(v.visitedAt).toLocaleDateString("fr-FR", {
                      day: "2-digit",
                      month: "long",
                      year: "numeric",
                    })}
                  </span>
                  {v.amountXaf != null ? (
                    <span style={styles.visitAmount}>{v.amountXaf.toLocaleString("fr-FR")} FCFA</span>
                  ) : null}
                </div>
                <div style={styles.visitMeta}>
                  {v.serviceName ? <span style={styles.visitService}>{v.serviceName}</span> : null}
                  {v.stampsAwarded ? (
                    <span style={styles.gainBadge}>+{v.stampsAwarded} tampon{v.stampsAwarded > 1 ? "s" : ""}</span>
                  ) : null}
                  {v.pointsAwarded ? (
                    <span style={styles.gainBadge}>+{v.pointsAwarded} point{v.pointsAwarded > 1 ? "s" : ""}</span>
                  ) : null}
                  {v.rewardEarned ? <span style={styles.rewardBadge}>Récompense obtenue</span> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div style={styles.panel}>
        <h3 style={styles.sectionTitle}>Vos forfaits prépayés</h3>
        {card.passes.length === 0 ? (
          <p style={styles.noPasses}>Aucun forfait prépayé pour l&apos;instant.</p>
        ) : (
          <ul style={styles.visitList}>
            {card.passes.map((p) => {
              const status = String(p.status ?? "").toUpperCase();
              const statusStyle = status === "ACTIVE"
                ? styles.passStatusActive
                : status === "EXHAUSTED"
                  ? styles.passStatusExhausted
                  : status === "EXPIRED"
                    ? styles.passStatusExpired
                    : styles.passStatusCancelled;
              const expiresAt = p.expiresAt ? new Date(p.expiresAt) : null;
              const isExpired = expiresAt ? expiresAt.getTime() <= Date.now() : false;
              return (
                <li key={p.id ?? ""} style={styles.passItem}>
                  <div style={styles.passTop}>
                    <span style={styles.passPlan}>
                      {p.planName ?? "Forfait"}
                      {p.sessionLabel ? ` · ${p.totalSessions} ${p.sessionLabel}(s)` : ""}
                    </span>
                    <span
                      style={{
                        ...styles.passStatusBadge,
                        ...statusStyle,
                      }}
                    >
                      {status === "ACTIVE" && isExpired ? "EXPIRÉ" : status}
                    </span>
                  </div>
                  <div style={styles.passMeta}>
                    <span style={styles.passSessions}>
                      {p.remainingSessions} / {p.totalSessions} restante(s)
                    </span>
                    {expiresAt ? (
                      <span>Expire le {expiresAt.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" })}</span>
                    ) : null}
                    {p.purchasedAt ? (
                      <span>Acheté le {new Date(p.purchasedAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" })}</span>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <form style={styles.consent} onSubmit={saveConsents}>
        <h3 style={styles.sectionTitle}>Mes consentements WhatsApp</h3>
        <label style={styles.consentLabel}>
          <input
            type="checkbox"
            style={styles.consentInput}
            checked={consentService}
            disabled={!consentsEditable || consentSaving}
            onChange={(e) => setConsentService(e.target.checked)}
          />
          <span>
            Messages de service
            <span style={styles.consentHelp}>
              Confirmations de rendez-vous, rappels et informations sur vos visites.
            </span>
          </span>
        </label>
        <label style={styles.consentLabel}>
          <input
            type="checkbox"
            style={styles.consentInput}
            checked={consentMarketing}
            disabled={!consentsEditable || consentSaving}
            onChange={(e) => setConsentMarketing(e.target.checked)}
          />
          <span>
            Offres et nouveautés
            <span style={styles.consentHelp}>Promotions, campagnes marketing et bons plans du salon.</span>
          </span>
        </label>
        {consentsEditable ? (
          <button type="submit" style={styles.saveBtn} disabled={consentSaving}>
            {consentSaving ? "Enregistrement…" : "Enregistrer mes préférences"}
          </button>
        ) : (
          <p style={styles.consentHelp}>Les préférences de consentement ne sont pas disponibles.</p>
        )}
        {consentMessage ? <p style={styles.successText}>{consentMessage}</p> : null}
        {consentError ? <p style={styles.errorText}>{consentError}</p> : null}
      </form>

      <div style={{ textAlign: "center", marginBottom: 20 }}>
        <button type="button" style={styles.changeCardBtn} onClick={resetCard}>
          Changer de carte
        </button>
      </div>

      <CardFooter />
    </div>
  );
}
