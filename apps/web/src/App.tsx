import { useState, useEffect } from "react";

const PUBLIC_API_URL =
  import.meta.env.VITE_PUBLIC_API_URL ?? "http://localhost:3000";

interface CardData {
  brandName: string;
  salon: {
    name: string;
    address: string | null;
    phoneE164: string | null;
  };
  client: {
    firstName: string;
    clientNumber: number;
  };
  program: {
    name: string;
    type: string;
    stampsTarget: number | null;
    rewardPointsThreshold: number | null;
    rewardLabel: string;
    isActive: boolean;
  };
  card: {
    currentStamps: number;
    currentPoints: number;
    rewardsEarned: number;
    isActive: boolean;
  };
  consents: {
    serviceOptIn: boolean;
    marketingOptIn: boolean;
  };
  visits: Array<{
    visitedAt: string;
    amountXaf: number | null;
    serviceName: string | null;
    stampsAwarded: number;
    pointsAwarded: number;
    rewardEarned: boolean;
  }>;
  cardUrl: string;
  qrUrl: string;
}

function getTokenFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  return params.get("token") ?? null;
}

export default function App() {
  const [card, setCard] = useState<CardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [consentService, setConsentService] = useState(false);
  const [consentMarketing, setConsentMarketing] = useState(false);

  useEffect(() => {
    const token = getTokenFromUrl();
    if (!token) {
      setError("Aucun jeton de carte dans l'URL (ex: ?token=XXXX)");
      setLoading(false);
      return;
    }
    fetch(
      `${PUBLIC_API_URL}/api/v1/cards/${encodeURIComponent(token)}`,
      {
        headers: { Accept: "application/json" },
      }
    )
      .then((r) => {
        if (!r.ok) throw new Error("Carte introuvable ou révoquée");
        return r.json() as Promise<CardData>;
      })
      .then((data) => {
        setCard(data);
        setConsentService(data.consents.serviceOptIn);
        setConsentMarketing(data.consents.marketingOptIn);
        setLoading(false);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Erreur inconnue");
        setLoading(false);
      });
  }, []);

  const updateConsents = async () => {
    const token = getTokenFromUrl();
    if (!token || !card) return;
    try {
      const res = await fetch(
        `${PUBLIC_API_URL}/api/v1/cards/${encodeURIComponent(token)}/consents`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            serviceOptIn: consentService,
            marketingOptIn: consentMarketing,
          }),
        }
      );
      if (!res.ok)
        throw new Error("Échec de la mise à jour des consentements");
      alert("Préférences enregistrées.");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur inconnue");
    }
  };

  const stampsProgress =
    card && card.program.stampsTarget
      ? Math.min(
          100,
          Math.round(
            (card.card.currentStamps / card.program.stampsTarget) * 100
          )
        )
      : 0;

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <h1 style={styles.brand}>
          {card?.brandName ?? "FideliSalon"}
        </h1>
        {loading ? (
          <p style={styles.loading}>Chargement de votre carte...</p>
        ) : error ? (
          <p style={styles.error}>{error}</p>
        ) : (
          <>
            <div style={styles.card}>
              <div style={styles.salonInfo}>
                <h2 style={styles.salonName}>{card.salon.name}</h2>
                <p style={styles.salonAddress}>
                  {card.salon.address ?? "Adresse non renseignée"}
                </p>
                <p style={styles.salonPhone}>
                  {card.salon.phoneE164 ?? ""}
                </p>
              </div>
              <div style={styles.qrBlock}>
                <img
                  src={`${card.qrUrl}`}
                  alt="QR code de votre carte"
                  style={styles.qrImage}
                />
                <p style={styles.qrLabel}>
                  Scannez ce QR en caisse
                </p>
              </div>
            </div>

            <div style={styles.program}>
              <h3 style={styles.sectionTitle}>
                Votre programme de fidélité
              </h3>
              <p style={styles.programName}>
                {card.program.name}
              </p>
              {card.program.type === "STAMPS" &&
                card.program.stampsTarget ? (
                <>
                  <div style={styles.stampsBar}>
                    <div
                      style={{
                        ...styles.stampsProgress,
                        width: `${stampsProgress}%`,
                      }}
                    />
                  </div>
                  <p style={styles.stampsText}>
                    {card.card.currentStamps} /
                    {card.program.stampsTarget} passages
                  </p>
                </>
              )}
              {card.program.type === "POINTS" ? (
                <p style={styles.pointsText}>
                  {card.card.currentPoints} points disponibles
                </p>
              ) : null}
              <p style={styles.rewardText}>
                Récompense : {card.program.rewardLabel}
              </p>
              {card.card.rewardsEarned > 0 && (
                <p style={styles.rewardEarned}>
                  {card.card.rewardsEarned} récompense(s) disponible(s) !
                </p>
              )}
            </div>

            <div style={styles.visits}>
              <h3 style={styles.sectionTitle}>
                Dernières visites
              </h3>
              {card.visits.length === 0 ? (
                <p style={styles.noVisits}>
                  Aucune visite enregistrée pour l'instant.
                </p>
              ) : (
                <ul style={styles.visitList}>
                  {card.visits.map((v, i) => (
                    <li key={i} style={styles.visitItem}>
                      <span style={styles.visitDate}>
                        {new Date(v.visitedAt).toLocaleDateString("fr-FR")}
                      </span>
                      {v.serviceName && (
                        <span style={styles.visitService}>
                          - {v.serviceName}
                        </span>
                      )}
                      {v.amountXaf != null && (
                        <span style={styles.visitAmount}>
                          {v.amountXaf.toLocaleString()} FCFA
                        </span>
                      )}
                      {v.stampsAwarded > 0 && (
                        <span style={styles.visitBonus}>
                          +{v.stampsAwarded} tampon(s)
                        </span>
                      )}
                      {v.pointsAwarded > 0 && (
                        <span style={styles.visitBonus}>
                          +{v.pointsAwarded} pt(s)
                        </span>
                      )}
                      {v.rewardEarned && (
                        <span style={styles.visitReward}>
                          Récompense gagnée !
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div style={styles.consent}>
              <h3 style={styles.sectionTitle}>
                Vos préférences
              </h3>
              <label style={styles.consentLabel}>
                <input
                  type="checkbox"
                  checked={consentService}
                  onChange={(e) =>
                    setConsentService(e.target.checked)
                  }
                />
                {" "}
                Recevoir des messages de service (WhatsApp)
              </label>
              <label style={styles.consentLabel}>
                <input
                  type="checkbox"
                  checked={consentMarketing}
                  onChange={(e) =>
                    setConsentMarketing(e.target.checked)
                  }
                />
                {" "}
                Recevoir des offres et promotions
              </label>
              <button style={styles.saveBtn} onClick={updateConsents}>
                Enregistrer
              </button>
            </div>

            <footer style={styles.footer}>
              <p>
                Votre carte :{" "}
                <a href={card.cardUrl}>{card.cardUrl}</a>
              </p>
              <p style={styles.install}>
                Installez cette page sur votre écran d'accueil (PWA).
              </p>
            </footer>
          </>
        )}
      </header>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    maxWidth: 500,
    margin: "0 auto",
    padding: 16,
    backgroundColor: "#FFFFFF",
    color: "#102A43",
  },
  header: { paddingTop: 8 },
  brand: {
    fontSize: 20,
    fontWeight: "bold",
    marginBottom: 16,
    color: "#102A43",
  },
  loading: { color: "#666", fontSize: 14 },
  error: { color: "#C0392B", fontSize: 14 },
  card: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    background: "#F0F4F8",
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  salonInfo: { flex: 1 },
  salonName: {
    margin: 0,
    fontSize: 18,
    fontWeight: "bold",
  },
  salonAddress: { margin: 4, fontSize: 14, color: "#555" },
  salonPhone: { margin: 4, fontSize: 14, color: "#555" },
  qrBlock: {
    alignSelf: "center",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 6,
  },
  qrImage: { width: 140, height: 140 },
  qrLabel: { fontSize: 12, color: "#666", marginTop: 4 },
  program: {
    background: "#F0F4F8",
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "bold",
    margin: "0 0 10px 0",
    color: "#102A43",
  },
  programName: {
    margin: "0 0 8px 0",
    fontSize: 16,
    fontWeight: "600",
  },
  stampsBar: {
    width: "100%",
    height: 24,
    background: "#E2E8F0",
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 6,
  },
  stampsProgress: {
    height: "100%",
    background: "#2ECC71",
    transition: "width 0.4s ease",
    width: 0,
  },
  stampsText: { fontSize: 14, margin: "0 0 8px 0" },
  pointsText: {
    fontSize: 16,
    fontWeight: "600",
    margin: "0 0 8px 0",
  },
  rewardText: {
    fontSize: 14,
    margin: "0 0 4px 0",
    color: "#555",
  },
  rewardEarned: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#2ECC71",
    margin: 0,
  },
  visits: {
    background: "#F0F4F8",
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  visitList: { listStyle: "none", padding: 0, margin: 0 },
  visitItem: {
    padding: "8px 0",
    borderBottom: "1px solid #E2E8F0",
    fontSize: 14,
    display: "flex",
    justifyContent: "space-between",
    gap: 8,
  },
  visitDate: { fontWeight: "600" },
  visitService: { color: "#555" },
  visitAmount: { color: "#102A43" },
  visitBonus: { color: "#2ECC71", fontWeight: "600" },
  visitReward: { color: "#E67E22", fontWeight: "600" },
  noVisits: { color: "#666", fontSize: 14, margin: 0 },
  consent: {
    background: "#F0F4F8",
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  consentLabel: {
    display: "block",
    marginBottom: 8,
    fontSize: 14,
    cursor: "pointer",
  },
  saveBtn: {
    marginTop: 8,
    padding: "8px 16px",
    backgroundColor: "#102A43",
    color: "#FFFFFF",
    border: "none",
    borderRadius: 6,
    cursor: "pointer",
    fontSize: 14,
  },
  footer: {
    paddingTop: 16,
    borderTop: "1px solid #E2E8F0",
    fontSize: 12,
    color: "#666",
  },
  install: { marginTop: 4 },
};
/ /   R e b u i l d   t r i g g e r  
 