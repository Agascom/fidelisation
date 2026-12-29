import { useState, useEffect } from "react";

const PUBLIC_API_URL =
  import.meta.env.VITE_PUBLIC_API_URL ?? "http://localhost:3000";

export default function App() {
  const [token, setToken] = useState("");
  const [card, setCard] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get("token");
    if (t) {
      setToken(t);
      loadCard(t);
    }
  }, []);

  const loadCard = (token: string) => {
    setLoading(true);
    setError("");
    fetch(`${PUBLIC_API_URL}/api/v1/cards/${encodeURIComponent(token)}`, {
      headers: { Accept: "application/json" },
    })
      .then((r) => {
        if (!r.ok) throw new Error("Carte introuvable ou revokee");
        return r.json();
      })
      .then((data) => {
        setCard(data);
        setLoading(false);
      })
      .catch(() => {
        setError("Carte introuvable ou revokee");
        setLoading(false);
      });
  };

  const submitToken = () => {
    const el = document.getElementById("cardToken") as HTMLInputElement | null;
    if (!el || !el.value.trim()) return;
    const t = el.value.trim();
    window.location.search = `?token=${encodeURIComponent(t)}`;
  };

  const styles: Record<string, React.CSSProperties> = {
    container: { fontFamily: "sans-serif", maxWidth: 500, margin: "0 auto", padding: 16 },
    header: { textAlign: "center", padding: "40px 16px" },
    brand: { fontSize: 32, fontWeight: "bold", color: "#102A43", marginBottom: 8 },
    subtitle: { fontSize: 18, color: "#555", marginBottom: 32 },
    card: { background: "#F0F4F8", borderRadius: 12, padding: 20, marginBottom: 24 },
    salonName: { fontSize: 20, fontWeight: "bold", marginBottom: 4 },
    salonAddress: { fontSize: 14, color: "#555", marginBottom: 4 },
    salonPhone: { fontSize: 14, color: "#555", marginBottom: 16 },
    qrBlock: { display: "flex", flexDirection: "column", alignItems: "center", gap: 8 },
    qrImage: { width: 160, height: 160 },
    qrLabel: { fontSize: 12, color: "#666", marginTop: 4 },
    program: { background: "#FFFFFF", borderRadius: 12, padding: 20, marginBottom: 24, border: "1px solid #E2E8F0" },
    sectionTitle: { fontSize: 16, fontWeight: "bold", marginBottom: 8, color: "#102A43" },
    stampsBar: { width: "100%", height: 24, background: "#E2E8F0", borderRadius: 12, overflow: "hidden", marginBottom: 6 },
    stampsProgress: { height: "100%", background: "#2ECC71", width: "0%" },
    stampsText: { fontSize: 14, marginTop: 4 },
    rewardText: { fontSize: 14, color: "#555", marginBottom: 4 },
    rewardEarned: { fontSize: 14, fontWeight: "bold", color: "#2ECC71" },
    visits: { background: "#FFFFFF", borderRadius: 12, padding: 20, marginBottom: 24, border: "1px solid #E2E8F0" },
    visitItem: { padding: "12px 0", borderBottom: "1px solid #E2E8F0", fontSize: 14, display: "flex", justifyContent: "space-between" },
    visitDate: { fontWeight: "600" },
    visitAmount: { color: "#102A43" },
    visitBonus: { color: "#2ECC71", fontWeight: "600" },
    visitReward: { color: "#E67E22", fontWeight: "600" },
    consent: { background: "#F0F4F8", borderRadius: 12, padding: 16, marginBottom: 24 },
    consentLabel: { display: "block", marginBottom: 8, fontSize: 14, cursor: "pointer" },
    consentInput: { marginRight: 8 },
    saveBtn: { marginTop: 12, padding: "10px 20px", backgroundColor: "#102A43", color: "#FFFFFF", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 14 },
    footer: { paddingTop: 20, borderTop: "1px solid #E2E8F0", fontSize: 12, color: "#666", textAlign: "center" },
    install: { marginTop: 8 },
    tokenForm: { background: "#FFFFFF", borderRadius: 12, padding: 24, marginBottom: 24, border: "1px solid #E2E8F0", textAlign: "center" },
    tokenInput: { padding: "10px 12px", border: "1px solid #ccc", borderRadius: 6, fontSize: 14, width: "70%", maxWidth: 300, marginBottom: 12 },
    tokenBtn: { padding: "10px 24px", backgroundColor: "#102A43", color: "#FFFFFF", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 14 },
    errorText: { color: "#C0392B", fontSize: 14, marginBottom: 16 },
  };

  if (!card && !loading) {
    return (
      <div style={styles.container}>
        <header style={styles.header}>
          <h1 style={styles.brand}>FideliSalon</h1>
          <p style={styles.subtitle}>Votre carte de fidelite digitale</p>
        </header>
        <div style={styles.tokenForm}>
          <p style={{ marginBottom: 16, fontSize: 14, color: "#555" }}>Entrez le jeton de votre carte :</p>
          <input
            type="text"
            id="cardToken"
            placeholder="Ex: ABC123XYZ"
            style={styles.tokenInput}
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitToken()}
          />
          <button style={styles.tokenBtn} onClick={submitToken}>Ouvrir ma carte</button>
          {error && <p style={styles.errorText}>{error}</p>}
        </div>
        <footer style={styles.footer}>
          <p style={styles.install}>Installez cette page sur votre ecran d accueil (PWA).</p>
        </footer>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <h1 style={styles.brand}>{card.brandName}</h1>
        {loading ? (
          <p style={styles.loading}>Chargement...</p>
        ) : (
          <>
            <div style={styles.card}>
              <div style={styles.salonInfo}>
                <h2 style={styles.salonName}>{card.salon.name}</h2>
                <p style={styles.salonAddress}>{card.salon.address ?? "Adresse non renseignee"}</p>
                <p style={styles.salonPhone}>{card.salon.phoneE164 ?? ""}</p>
              </div>
              <div style={styles.qrBlock}>
                <img src={`${card.qrUrl}`} alt="QR code" style={styles.qrImage} />
                <p style={styles.qrLabel}>Scannez ce QR en caisse</p>
              </div>
            </div>

            <div style={styles.program}>
              <h3 style={styles.sectionTitle}>Votre programme de fidelite</h3>
              <p style={styles.programName}>{card.program.name}</p>
              {card.card.rewardsEarned > 0 && (
                <p style={styles.rewardEarned}>{card.card.rewardsEarned} recompense(s) disponible(s) !</p>
              )}
            </div>

            <div style={styles.visits}>
              <h3 style={styles.sectionTitle}>Dernieres visites</h3>
              {card.visits.length === 0 ? (
                <p style={styles.noVisits}>Aucune visite enregistree.</p>
              ) : (
                <ul style={styles.visitList}>
                  {card.visits.map((v, i) => (
                    <li key={i} style={styles.visitItem}>
                      <span style={styles.visitDate}>{new Date(v.visitedAt).toLocaleDateString("fr-FR")}</span>
                      {v.serviceName && <span style={styles.visitService}> - {v.serviceName}</span>}
                      {v.amountXaf != null && <span style={styles.visitAmount}>{v.amountXaf.toLocaleString()} FCFA</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div style={styles.consent}>
              <h3 style={styles.sectionTitle}>Vos preferences</h3>
              <label style={styles.consentLabel}>
                <input type="checkbox" checked={consentService} onChange={(e) => setConsentService(e.target.checked)} />
                {" "} Recevoir des messages de service (WhatsApp)
              </label>
              <label style={styles.consentLabel}>
                <input type="checkbox" checked={consentMarketing} onChange={(e) => setConsentMarketing(e.target.checked)} />
                {" "} Recevoir des offres et promotions
              </label>
              <button style={styles.saveBtn} onClick={updateConsents}>Enregistrer</button>
            </div>

            <footer style={styles.footer}>
              <p>Votre carte : <a href={card.cardUrl}>{card.cardUrl}</a></p>
              <p style={styles.install}>Installez cette page sur votre ecran d accueil (PWA).</p>
            </footer>
          </>
        )}
      </header>
    </div>
  );
}
