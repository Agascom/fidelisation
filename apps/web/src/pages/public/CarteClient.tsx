import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { describeNetworkError, getApiUrl } from "@/apiConfig";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { QRCodeDisplay } from "@/components/ui/QRCodeDisplay";
import {
  Calendar,
  CreditCard,
  Gift,
  Clock,
  CheckCircle,
  XCircle,
  Scissors,
  Bell,
  Megaphone,
} from "lucide-react";
import { formatDateFr, formatCurrencyXaf } from "@/utils/format";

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
  logoUrl?: string | null;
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

interface CardAppointment {
  id?: string;
  startsAt: string;
  serviceName?: string | null;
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
  appointments?: CardAppointment[];
  qrUrl: string;
  publicToken: string;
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
        ? "Carte introuvable ou révoquée. Vérifiez le lien fourni par votre salon."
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
        }
      }
    } catch {
      // Corps non JSON.
    }
    throw new Error(message);
  }
}

export function CarteClientPage() {
  const { token: urlToken } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const token = urlToken || searchParams.get("token") || "";

  const [card, setCard] = useState<CardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [consentService, setConsentService] = useState(true);
  const [consentMarketing, setConsentMarketing] = useState(false);
  const [consentSaving, setConsentSaving] = useState(false);
  const [consentMessage, setConsentMessage] = useState("");
  const [consentError, setConsentError] = useState("");

  useEffect(() => {
    if (!token) {
      setError("Aucun jeton fourni dans le lien.");
      setLoading(false);
      return;
    }
    setLoading(true);
    fetchCard(token)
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
  }, [token]);

  const saveConsents = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || consentSaving) return;
    setConsentSaving(true);
    setConsentMessage("");
    setConsentError("");
    try {
      await patchConsents(token, { serviceOptIn: consentService, marketingOptIn: consentMarketing });
      setConsentMessage("Vos préférences de consentement ont été enregistrées.");
    } catch (err: unknown) {
      setConsentError(err instanceof Error ? err.message : "Impossible d'enregistrer vos préférences.");
    } finally {
      setConsentSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-dark mx-auto mb-4"></div>
          <p className="text-gray-500">Chargement de votre carte…</p>
        </div>
      </div>
    );
  }

  if (error || !card) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <Card className="max-w-md w-full text-center">
          <CardContent className="py-12">
            <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
            <h1 className="text-xl font-bold text-gray-900 mb-2">Carte introuvable</h1>
            <p className="text-gray-600 mb-6">
              {error || "Le lien fourni n'est pas valide ou la carte a été révoquée."}
            </p>
            <p className="text-sm text-gray-500">
              Contactez votre salon pour obtenir un nouveau lien.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const program = card.program;
  const isPoints = program?.type === "POINTS";
  const currentValue = isPoints ? card.card.currentPoints ?? 0 : card.card.currentStamps ?? 0;
  const targetValue = isPoints ? program?.rewardPointsThreshold ?? 0 : program?.stampsTarget ?? 0;
  const unit = isPoints ? "points" : "tampons";
  const clientFirstName = card.client?.firstName ?? "";
  const activePass = card.passes.find((p) => p.status === "ACTIVE");
  const nextAppointment = card.appointments?.find((a) => a.status === "BOOKED" || a.status === "CONFIRMED");

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-lg mx-auto space-y-6">
        {/* En-tête */}
        <div className="text-center">
          <h1 className="text-2xl font-bold text-brand-dark">
            {card.salon?.name || card.brandName || "FideliSalon"}
          </h1>
          {clientFirstName && (
            <p className="text-gray-600 mt-1">
              Bonjour {clientFirstName}
              {card.client?.clientNumber ? ` · Carte n° ${card.client.clientNumber}` : ""}
            </p>
          )}
        </div>

        {/* Carte avec QR Code */}
        <Card>
          <CardContent className="py-6">
            <div className="flex flex-col items-center">
              <QRCodeDisplay token={token} size={160} />
              {card.salon && (
                <div className="mt-4 text-center">
                  {card.salon.address && (
                    <p className="text-sm text-gray-600">{card.salon.address}</p>
                  )}
                  {card.salon.phoneE164 && (
                    <p className="text-sm text-gray-600">{card.salon.phoneE164}</p>
                  )}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Programme de fidélité */}
        <Card>
          <CardContent className="py-6">
            <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-brand-dark" />
              Votre programme de fidélité
            </h2>
            <p className="text-sm text-gray-600 mb-4">{program?.name || "Aucun programme actif"}</p>

            {program && targetValue > 0 && (
              <ProgressBar
                value={currentValue}
                max={targetValue}
                label="Progression"
                unit={unit}
              />
            )}

            {program?.rewardLabel && (
              <div className="mt-4 p-3 bg-amber-50 rounded-lg border border-amber-200">
                <p className="text-sm text-amber-800 flex items-center gap-2">
                  <Gift className="w-4 h-4" />
                  Récompense : <strong>{program.rewardLabel}</strong>
                </p>
              </div>
            )}

            {card.card.rewardsEarned > 0 && (
              <div className="mt-4 p-3 bg-green-50 rounded-lg border border-green-200">
                <p className="text-sm text-green-800 flex items-center gap-2 font-medium">
                  <CheckCircle className="w-4 h-4" />
                  {card.card.rewardsEarned} récompense{card.card.rewardsEarned > 1 ? "s" : ""} disponible
                  {card.card.rewardsEarned > 1 ? "s" : ""} — à réclamer en caisse.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Forfait actif */}
        {activePass && (
          <Card>
            <CardContent className="py-6">
              <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
                <Scissors className="w-5 h-5 text-brand-dark" />
                Votre forfait actif
              </h2>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-gray-600">Formule</span>
                  <span className="font-medium text-gray-900">{activePass.planName || "Forfait"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-gray-600">Séances restantes</span>
                  <Badge variant={activePass.remainingSessions && activePass.remainingSessions > 0 ? "success" : "warning"}>
                    {activePass.remainingSessions} / {activePass.totalSessions} {activePass.sessionLabel}
                  </Badge>
                </div>
                {activePass.expiresAt && (
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600">Valable jusqu'au</span>
                    <span className="text-sm text-gray-900">{formatDateFr(activePass.expiresAt)}</span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Prochain rendez-vous */}
        {nextAppointment && (
          <Card>
            <CardContent className="py-6">
              <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-brand-dark" />
                Prochain rendez-vous
              </h2>
              <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
                <p className="text-sm text-blue-800 flex items-center gap-2">
                  <Clock className="w-4 h-4" />
                  {formatDateFr(nextAppointment.startsAt)}
                  {nextAppointment.serviceName ? ` — ${nextAppointment.serviceName}` : ""}
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Dernières visites */}
        <Card>
          <CardContent className="py-6">
            <h2 className="text-lg font-bold text-gray-900 mb-4">Dernières visites</h2>
            {card.visits.length === 0 ? (
              <p className="text-sm text-gray-500">Aucune visite enregistrée pour l'instant.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {card.visits.slice(0, 5).map((v, i) => (
                  <li key={v.id ?? i} className="py-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-gray-900">
                        {formatDateFr(v.visitedAt)}
                      </span>
                      {v.amountXaf != null && (
                        <span className="text-sm text-gray-600">
                          {formatCurrencyXaf(v.amountXaf)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      {v.serviceName && (
                        <span className="text-xs text-gray-500">{v.serviceName}</span>
                      )}
                      {v.stampsAwarded ? (
                        <Badge variant="success">+{v.stampsAwarded} tampon{v.stampsAwarded > 1 ? "s" : ""}</Badge>
                      ) : null}
                      {v.pointsAwarded ? (
                        <Badge variant="success">+{v.pointsAwarded} point{v.pointsAwarded > 1 ? "s" : ""}</Badge>
                      ) : null}
                      {v.rewardEarned ? (
                        <Badge variant="warning">Récompense obtenue</Badge>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Consentements */}
        <Card>
          <CardContent className="py-6">
            <h2 className="text-lg font-bold text-gray-900 mb-4">Mes préférences WhatsApp</h2>
            <form onSubmit={saveConsents} className="space-y-4">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentService}
                  disabled={!card.consents || consentSaving}
                  onChange={(e) => setConsentService(e.target.checked)}
                  className="mt-1 rounded border-gray-300 text-brand-dark focus:ring-brand"
                />
                <span className="text-sm">
                  <span className="flex items-center gap-2 font-medium text-gray-900">
                    <Bell className="w-4 h-4" /> Messages de service
                  </span>
                  <span className="block text-gray-500 text-xs mt-0.5">
                    Confirmations de rendez-vous, rappels et informations sur vos visites.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentMarketing}
                  disabled={!card.consents || consentSaving}
                  onChange={(e) => setConsentMarketing(e.target.checked)}
                  className="mt-1 rounded border-gray-300 text-brand-dark focus:ring-brand"
                />
                <span className="text-sm">
                  <span className="flex items-center gap-2 font-medium text-gray-900">
                    <Megaphone className="w-4 h-4" /> Offres et promotions
                  </span>
                  <span className="block text-gray-500 text-xs mt-0.5">
                    Promotions, campagnes marketing et bons plans du salon.
                  </span>
                </span>
              </label>
              {card.consents ? (
                <button
                  type="submit"
                  disabled={consentSaving}
                  className="btn-brand w-full disabled:opacity-50"
                >
                  {consentSaving ? "Enregistrement…" : "Enregistrer mes préférences"}
                </button>
              ) : (
                <p className="text-xs text-gray-500">Les préférences ne sont pas disponibles.</p>
              )}
              {consentMessage && <p className="text-sm text-green-600">{consentMessage}</p>}
              {consentError && <p className="text-sm text-red-600">{consentError}</p>}
            </form>
          </CardContent>
        </Card>

        {/* Pied de page */}
        <div className="text-center text-xs text-gray-400 pb-8">
          <p>Propulsé par {card.brandName || "FideliSalon"}</p>
          <p className="mt-1">
            <a href="#unsubscribe" className="text-gray-400 hover:text-gray-600 underline">
              Se désinscrire de toutes les communications
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
