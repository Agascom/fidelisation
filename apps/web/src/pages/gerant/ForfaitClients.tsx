import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiError } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Table, TableHeader, TableRow, TableHead, TableCell } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import {
  Plus,
  Gift,
  Clock,
  XCircle,
  Scissors,
  Users,
  CreditCard,
  CheckCircle,
  AlertTriangle,
} from "lucide-react";
import { formatDateFr, formatCurrencyXaf } from "@/utils/format";
import { useSalon } from "@/hooks/useAuth";

interface ClientPassRow {
  id: string;
  clientId: string;
  client?: {
    id: string;
    clientNumber?: string;
    firstName?: string;
    lastName?: string;
    phoneE164?: string;
  };
  planId: string;
  planName?: string;
  sessionLabel?: string;
  totalSessions: number;
  remainingSessions: number;
  giftedSessions?: number;
  expiresAt: string;
  purchasedAt: string;
  priceXaf?: number;
  status: "ACTIVE" | "EXHAUSTED" | "EXPIRED" | "CANCELLED";
}

const STATUS_LABELS: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" }> = {
  ACTIVE: { label: "Actif", variant: "success" },
  EXHAUSTED: { label: "Épuisé", variant: "warning" },
  EXPIRED: { label: "Expiré", variant: "danger" },
  CANCELLED: { label: "Annulé", variant: "default" },
};

export function GerantForfaitClients() {
  const { activeSalonId } = useSalon();
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");

  // Dialogs
  const [activateDialogOpen, setActivateDialogOpen] = useState(false);
  const [giftDialogOpen, setGiftDialogOpen] = useState(false);
  const [extendDialogOpen, setExtendDialogOpen] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [selectedPass, setSelectedPass] = useState<ClientPassRow | null>(null);

  // Liste des forfaits du salon
  const { data: passesData, isLoading } = useQuery({
    queryKey: ["salon-passes", activeSalonId, statusFilter],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.getSalonPasses(activeSalonId, {
        status: statusFilter || undefined,
        page: 1,
        limit: 100,
      });
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  // Formules actives pour l'activation
  const { data: plansData } = useQuery({
    queryKey: ["pass-plans", activeSalonId],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.getPassPlans(activeSalonId);
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  // Clients pour l'activation
  const { data: clientsData } = useQuery({
    queryKey: ["clients-for-activation", activeSalonId, search],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.getClients(activeSalonId, { search, page: 1, limit: 50 });
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId && activateDialogOpen,
  });

  // Activation manuelle
  const activateMutation = useMutation({
    mutationFn: async ({ clientId, planId }: { clientId: string; planId: string }) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.activatePassForClient(activeSalonId, clientId, { planId });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["salon-passes"] });
      setError("");
      setSuccess("Forfait activé avec succès.");
      setActivateDialogOpen(false);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de l'activation du forfait.");
    },
  });

  // Déduction d'une séance
  const consumeMutation = useMutation({
    mutationFn: async ({ clientId, passId }: { clientId: string; passId: string }) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.consumePassSession(activeSalonId, clientId, passId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["salon-passes"] });
      setError("");
      setSuccess("Séance déduite avec succès.");
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la déduction.");
    },
  });

  // Séances offertes
  const giftMutation = useMutation({
    mutationFn: async ({ clientId, passId, sessions, reason }: { clientId: string; passId: string; sessions: number; reason: string }) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.giftPassSessions(activeSalonId, clientId, passId, { sessions, reason });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["salon-passes"] });
      setError("");
      setSuccess("Séances offertes ajoutées.");
      setGiftDialogOpen(false);
      setSelectedPass(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de l'ajout des séances offertes.");
    },
  });

  // Prolongation
  const extendMutation = useMutation({
    mutationFn: async ({ clientId, passId, additionalDays }: { clientId: string; passId: string; additionalDays: number }) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.extendPass(activeSalonId, clientId, passId, { additionalDays });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["salon-passes"] });
      setError("");
      setSuccess("Validité prolongée.");
      setExtendDialogOpen(false);
      setSelectedPass(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la prolongation.");
    },
  });

  // Annulation
  const cancelMutation = useMutation({
    mutationFn: async ({ clientId, passId, reason }: { clientId: string; passId: string; reason: string }) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.cancelPass(activeSalonId, clientId, passId, { reason });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["salon-passes"] });
      setError("");
      setSuccess("Forfait annulé.");
      setCancelDialogOpen(false);
      setSelectedPass(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de l'annulation.");
    },
  });

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  const allPasses = (passesData?.data || []) as ClientPassRow[];
  const passes = search
    ? allPasses.filter((p) =>
        `${p.client?.firstName ?? ""} ${p.client?.lastName ?? ""} ${p.client?.clientNumber ?? ""}`.toLowerCase().includes(search.toLowerCase())
      )
    : allPasses;

  const activePlans = (plansData?.data || []).filter((p: any) => p.isActive);
  const clients = clientsData?.data || [];

  const stats = {
    total: allPasses.length,
    active: allPasses.filter((p) => p.status === "ACTIVE").length,
    exhausted: allPasses.filter((p) => p.status === "EXHAUSTED").length,
    expired: allPasses.filter((p) => p.status === "EXPIRED").length,
  };

  return (
    <div className="space-y-6">
      {!activeSalonId && (
        <div className="text-center py-20">
          <p className="text-gray-500">Aucun salon sélectionné.</p>
        </div>
      )}

      {activeSalonId && (
        <>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Forfaits clients</h1>
              <p className="text-gray-600">
                Gérez les forfaits actifs de vos clients : activation, déduction, séance offerte, prolongation.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={() => { window.location.href = "/gerant/forfaits"; }}
                leftIcon={<CreditCard className="w-4 h-4 mr-2" />}
              >
                Formules
              </Button>
              <Button onClick={() => setActivateDialogOpen(true)}>
                <Plus className="w-4 h-4 mr-2" /> Activer un forfait
              </Button>
            </div>
          </div>

          {error && <Alert variant="error">{error}</Alert>}
          {success && <Alert variant="success">{success}</Alert>}

          {/* Statistiques */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="p-4">
              <p className="text-sm text-gray-500">Total forfaits</p>
              <p className="text-2xl font-bold text-gray-900">{stats.total}</p>
            </Card>
            <Card className="p-4">
              <p className="text-sm text-gray-500">Actifs</p>
              <p className="text-2xl font-bold text-green-600">{stats.active}</p>
            </Card>
            <Card className="p-4">
              <p className="text-sm text-gray-500">Épuisés</p>
              <p className="text-2xl font-bold text-amber-600">{stats.exhausted}</p>
            </Card>
            <Card className="p-4">
              <p className="text-sm text-gray-500">Expirés</p>
              <p className="text-2xl font-bold text-red-600">{stats.expired}</p>
            </Card>
          </div>

          {/* Filtres */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">Statut :</span>
              {["", "ACTIVE", "EXHAUSTED", "EXPIRED", "CANCELLED"].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                    statusFilter === s ? "bg-brand-dark text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  {s === "" ? "Tous" : STATUS_LABELS[s]?.label || s}
                </button>
              ))}
            </div>
            <div className="flex-1 max-w-xs">
              <Input
                placeholder="Rechercher un client…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {/* Tableau des forfaits */}
          <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Client</TableHead>
                  <TableHead>Formule</TableHead>
                  <TableHead>Séances</TableHead>
                  <TableHead>Expire le</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <tbody>
                {passes.length === 0 ? (
                  <tr>
                    <TableCell colSpan={6} className="text-center py-8 text-gray-500">
                      Aucun forfait trouvé.
                    </TableCell>
                  </tr>
                ) : (
                  passes.map((pass) => {
                    const statusInfo = STATUS_LABELS[pass.status] || { label: pass.status, variant: "default" as const };
                    const isExpired = new Date(pass.expiresAt) <= new Date();
                    return (
                      <TableRow key={pass.id}>
                        <TableCell className="font-medium">
                          {pass.client?.firstName} {pass.client?.lastName}
                          {pass.client?.clientNumber && (
                            <span className="text-xs text-gray-400 ml-1">#{pass.client.clientNumber}</span>
                          )}
                        </TableCell>
                        <TableCell>{pass.planName || "—"}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className={`font-medium ${pass.remainingSessions === 0 ? "text-red-600" : "text-gray-900"}`}>
                              {pass.remainingSessions}
                            </span>
                            <span className="text-gray-400">/</span>
                            <span className="text-gray-500">{pass.totalSessions}</span>
                            {pass.giftedSessions && pass.giftedSessions > 0 && (
                              <Badge variant="info">+{pass.giftedSessions} offerte{pass.giftedSessions > 1 ? "s" : ""}</Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className={isExpired ? "text-red-600" : "text-gray-600"}>
                            {formatDateFr(pass.expiresAt)}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            {pass.status === "ACTIVE" && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => consumeMutation.mutate({ clientId: pass.clientId, passId: pass.id })}
                                disabled={consumeMutation.isPending || pass.remainingSessions === 0}
                                leftIcon={<Scissors className="w-3 h-3" />}
                              >
                                Séance
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => { setSelectedPass(pass); setGiftDialogOpen(true); }}
                              leftIcon={<Gift className="w-3 h-3" />}
                            >
                              Offrir
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => { setSelectedPass(pass); setExtendDialogOpen(true); }}
                              leftIcon={<Clock className="w-3 h-3" />}
                            >
                              Prolonger
                            </Button>
                            {pass.status === "ACTIVE" && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => { setSelectedPass(pass); setCancelDialogOpen(true); }}
                                leftIcon={<XCircle className="w-3 h-3" />}
                              >
                                Annuler
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </tbody>
            </Table>
          </div>

          {/* Dialog : Activation manuelle */}
          <Dialog
            isOpen={activateDialogOpen}
            onClose={() => setActivateDialogOpen(false)}
            title="Activer un forfait pour un client"
          >
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Rechercher un client</label>
                <Input
                  placeholder="Nom ou téléphone…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1">
                {clients.length === 0 ? (
                  <p className="text-sm text-gray-500 text-center py-4">Aucun client trouvé.</p>
                ) : (
                  clients.map((client: any) => (
                    <button
                      key={client.id}
                      type="button"
                      onClick={() => {
                        // Pour l'activation, on doit sélectionner une formule
                        const planId = activePlans[0]?.id;
                        if (planId) {
                          activateMutation.mutate({ clientId: client.id, planId });
                        }
                      }}
                      className="w-full text-left p-2 rounded hover:bg-gray-50 text-sm"
                    >
                      {client.firstName} {client.lastName} — {client.phoneE164}
                    </button>
                  ))
                )}
              </div>
              {activePlans.length === 0 && (
                <Alert variant="warning">
                  Aucune formule active. Créez d&apos;abord une formule de forfait.
                </Alert>
              )}
            </div>
          </Dialog>

          {/* Dialog : Séances offertes */}
          <Dialog
            isOpen={giftDialogOpen}
            onClose={() => { setGiftDialogOpen(false); setSelectedPass(null); }}
            title="Ajouter des séances offertes"
          >
            {selectedPass && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const formData = new FormData(e.currentTarget);
                  const sessions = Number(formData.get("sessions"));
                  const reason = String(formData.get("reason") ?? "").trim();
                  if (sessions > 0 && reason.length >= 3) {
                    giftMutation.mutate({
                      clientId: selectedPass.clientId,
                      passId: selectedPass.id,
                      sessions,
                      reason,
                    });
                  }
                }}
                className="space-y-4"
              >
                <p className="text-sm text-gray-600">
                  Client : <strong>{selectedPass.client?.firstName} {selectedPass.client?.lastName}</strong>
                </p>
                <p className="text-sm text-gray-600">
                  Forfait : <strong>{selectedPass.planName}</strong> — {selectedPass.remainingSessions} séances restantes
                </p>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Nombre de séances offertes</label>
                  <Input name="sessions" type="number" min="1" placeholder="1" required />
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Motif (obligatoire)</label>
                  <Input name="reason" placeholder="Ex : geste commercial, retard…" required minLength={3} />
                </div>
                <div className="pt-4 border-t border-gray-200 flex items-center justify-end">
                  <Button variant="outline" type="button" onClick={() => { setGiftDialogOpen(false); setSelectedPass(null); }}>
                    Annuler
                  </Button>
                  <Button
                    variant="brand"
                    type="submit"
                    disabled={giftMutation.isPending}
                    leftIcon={<Gift className="w-4 h-4 mr-2" />}
                  >
                    {giftMutation.isPending ? "Ajout…" : "Ajouter"}
                  </Button>
                </div>
              </form>
            )}
          </Dialog>

          {/* Dialog : Prolongation */}
          <Dialog
            isOpen={extendDialogOpen}
            onClose={() => { setExtendDialogOpen(false); setSelectedPass(null); }}
            title="Prolonger la validité"
          >
            {selectedPass && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const formData = new FormData(e.currentTarget);
                  const days = Number(formData.get("days"));
                  if (days > 0) {
                    extendMutation.mutate({
                      clientId: selectedPass.clientId,
                      passId: selectedPass.id,
                      additionalDays: days,
                    });
                  }
                }}
                className="space-y-4"
              >
                <p className="text-sm text-gray-600">
                  Client : <strong>{selectedPass.client?.firstName} {selectedPass.client?.lastName}</strong>
                </p>
                <p className="text-sm text-gray-600">
                  Expire le : <strong>{formatDateFr(selectedPass.expiresAt)}</strong>
                </p>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Prolongation (jours)</label>
                  <Input name="days" type="number" min="1" placeholder="30" required />
                </div>
                <div className="pt-4 border-t border-gray-200 flex items-center justify-end">
                  <Button variant="outline" type="button" onClick={() => { setExtendDialogOpen(false); setSelectedPass(null); }}>
                    Annuler
                  </Button>
                  <Button
                    variant="brand"
                    type="submit"
                    disabled={extendMutation.isPending}
                    leftIcon={<Clock className="w-4 h-4 mr-2" />}
                  >
                    {extendMutation.isPending ? "Prolongation…" : "Prolonger"}
                  </Button>
                </div>
              </form>
            )}
          </Dialog>

          {/* Dialog : Annulation */}
          <Dialog
            isOpen={cancelDialogOpen}
            onClose={() => { setCancelDialogOpen(false); setSelectedPass(null); }}
            title="Annuler le forfait"
          >
            {selectedPass && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const formData = new FormData(e.currentTarget);
                  const reason = String(formData.get("reason") ?? "").trim();
                  if (reason.length >= 3) {
                    cancelMutation.mutate({
                      clientId: selectedPass.clientId,
                      passId: selectedPass.id,
                      reason,
                    });
                  }
                }}
                className="space-y-4"
              >
                <div className="flex items-start gap-3 p-3 bg-red-50 rounded-lg border border-red-200">
                  <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-red-800">Confirmation requise</p>
                    <p className="text-sm text-red-600 mt-1">
                      Vous êtes sur le point d&apos;annuler le forfait de{" "}
                      <strong>{selectedPass.client?.firstName} {selectedPass.client?.lastName}</strong>.
                      Cette action est irréversible.
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Motif de l&apos;annulation (obligatoire)</label>
                  <Input name="reason" placeholder="Ex : remboursement demandé…" required minLength={3} />
                </div>
                <div className="pt-4 border-t border-gray-200 flex items-center justify-end">
                  <Button variant="outline" type="button" onClick={() => { setCancelDialogOpen(false); setSelectedPass(null); }}>
                    Non, conserver
                  </Button>
                  <Button
                    variant="danger"
                    type="submit"
                    disabled={cancelMutation.isPending}
                    leftIcon={<XCircle className="w-4 h-4 mr-2" />}
                  >
                    {cancelMutation.isPending ? "Annulation…" : "Oui, annuler"}
                  </Button>
                </div>
              </form>
            )}
          </Dialog>
        </>
      )}
    </div>
  );
}
