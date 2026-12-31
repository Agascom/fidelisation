import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiError } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Dialog } from "@/components/ui/Dialog";
import { Search, QrCode, CreditCard, Plus, Clock, Save, Scan, Gift, Scissors, Receipt } from "lucide-react";
import { formatCurrencyXaf, formatDateFr, formatPhone } from "@/utils/format";
import { useSalon } from "@/hooks/useAuth";

interface ClientWithCards {
  id: string;
  firstName: string;
  lastName: string;
  phoneE164: string;
  clientNumber: string;
  status: string;
}

export function GerantCaisse() {
  const { activeSalonId } = useSalon();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [selectedClient, setSelectedClient] = useState<ClientWithCards | null>(null);
  const [cardData, setCardData] = useState<any>(null);
  const [stampDialogOpen, setStampDialogOpen] = useState(false);
  const [rewardDialogOpen, setRewardDialogOpen] = useState(false);
  const [passDialogOpen, setPassDialogOpen] = useState(false);
  const [visitDialogOpen, setVisitDialogOpen] = useState(false);

  // Recherche de clients
  const { data: clientsData, isLoading } = useQuery({
    queryKey: ["caisse-clients", activeSalonId, search],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      const data = await apiClient.getClients(activeSalonId, { search, page: 1, limit: 20 });
      return data.data;
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  // Cartes du client sélectionné
  const { data: cardsData } = useQuery({
    queryKey: ["caisse-client-cards", activeSalonId, selectedClient?.id],
    queryFn: async () => {
      if (!activeSalonId || !selectedClient) throw new Error("Client non sélectionné");
      return apiClient.getClientCards(activeSalonId, selectedClient.id);
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId && !!selectedClient,
  });

  // Forfaits du client sélectionné
  const { data: passesData } = useQuery({
    queryKey: ["caisse-client-passes", activeSalonId, selectedClient?.id],
    queryFn: async () => {
      if (!activeSalonId || !selectedClient) throw new Error("Client non sélectionné");
      return apiClient.getClientPasses(activeSalonId, selectedClient.id);
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId && !!selectedClient,
  });

  // Lookup de carte par jeton
  const lookupCardMutation = useMutation({
    mutationFn: async (token: string) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.request(`/api/v1/salons/${activeSalonId}/cards/lookup`, {
        method: "POST",
        body: JSON.stringify({ token }),
      });
    },
    onSuccess: (data) => {
      setCardData(data);
      setError("");
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Carte non trouvée ou révoquée.");
      setCardData(null);
    },
  });

  // Ajout de tampon
  const addStampMutation = useMutation({
    mutationFn: async ({ cardId }: { cardId: string }) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.request(`/api/v1/salons/${activeSalonId}/cards/${cardId}/stamps`, {
        method: "POST",
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["caisse-clients"] });
      queryClient.invalidateQueries({ queryKey: ["caisse-client-cards"] });
      setError("");
      setSuccess("Tampon ajouté avec succès !");
      setStampDialogOpen(false);
      setCardData(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de l'ajout du tampon.");
    },
  });

  // Utilisation d'une récompense
  const useRewardMutation = useMutation({
    mutationFn: async ({ cardId }: { cardId: string }) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.request(`/api/v1/salons/${activeSalonId}/redemptions`, {
        method: "POST",
        body: JSON.stringify({ cardId }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["caisse-clients"] });
      queryClient.invalidateQueries({ queryKey: ["caisse-client-cards"] });
      setError("");
      setSuccess("Récompense utilisée avec succès !");
      setRewardDialogOpen(false);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de l'utilisation de la récompense.");
    },
  });

  // Déduction d'une séance forfait
  const deductPassMutation = useMutation({
    mutationFn: async ({ passId }: { passId: string }) => {
      if (!activeSalonId || !selectedClient) throw new Error("Données manquantes");
      return apiClient.request(`/api/v1/salons/${activeSalonId}/clients/${selectedClient.id}/passes/${passId}/consume`, {
        method: "POST",
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["caisse-client-passes"] });
      setError("");
      setSuccess("Séance déduite avec succès !");
      setPassDialogOpen(false);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la déduction de la séance.");
    },
  });

  // Enregistrement d'une prestation réalisée (visite)
  const recordVisitMutation = useMutation({
    mutationFn: async (data: { clientId: string; amountXaf: number; paymentMethod: string }) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.request(`/api/v1/salons/${activeSalonId}/visits`, {
        method: "POST",
        body: JSON.stringify({
          clientId: data.clientId,
          amountXaf: data.amountXaf,
          paymentMethod: data.paymentMethod,
        }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["caisse-clients"] });
      queryClient.invalidateQueries({ queryKey: ["caisse-client-cards"] });
      setError("");
      setSuccess("Prestation enregistrée avec succès !");
      setVisitDialogOpen(false);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de l'enregistrement de la prestation.");
    },
  });

  const clients = clientsData || [];
  const cards = cardsData?.data || [];
  const passes = passesData?.data || [];
  const activePass = passes.find((p: any) => p.status === "ACTIVE");
  const totalRewards = cards.reduce((sum: number, card: any) => sum + (card.rewardsEarned || 0), 0);

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  return (
    <div className="space-y-6">
      {!activeSalonId && (
        <div className="text-center py-20">
          <p className="text-gray-500">Aucun salon sélectionné.</p>
        </div>
      )}

      {activeSalonId && (
        <>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Caisse & Fidélité</h1>
            <p className="text-gray-600">
              Scan, tampons, récompenses et forfaits — point de vente du salon.
            </p>
          </div>

          {error && <Alert variant="error">{error}</Alert>}
          {success && <Alert variant="success">{success}</Alert>}

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            {/* Colonne principale : recherche et liste clients */}
            <div className="lg:col-span-3">
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-500">Identifier un client</p>
                      <h3 className="text-lg font-bold text-gray-900">Recherche client</h3>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <Input
                      label="Scanner QR Code ou chercher par nom/téléphone"
                      placeholder="Nom, téléphone ou code client…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      leftIcon={<Search className="w-4 h-4" />}
                    />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Button
                        variant="outline"
                        onClick={() => setStampDialogOpen(true)}
                        leftIcon={<QrCode className="w-4 h-4 mr-2" />}
                      >
                        Scanner QR Code
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          if (selectedClient) setPassDialogOpen(true);
                        }}
                        disabled={!selectedClient}
                        leftIcon={<CreditCard className="w-4 h-4 mr-2" />}
                      >
                        Consulter forfaits
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Liste des clients */}
              <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden mt-6">
                <div className="p-4 border-b border-gray-200 flex justify-between items-center">
                  <h3 className="font-semibold text-gray-900">Clients du salon</h3>
                  <span className="text-xs text-gray-500">{clients.length} résultat(s)</span>
                </div>
                <div className="divide-y divide-gray-100">
                  {clients.length === 0 ? (
                    <div className="p-8 text-center text-gray-500">
                      Aucun client trouvé.
                    </div>
                  ) : (
                    clients.map((client: any) => (
                      <div
                        key={client.id}
                        className={`p-4 flex items-center justify-between transition-colors cursor-pointer ${
                          selectedClient?.id === client.id ? "bg-brand-light" : "hover:bg-gray-50"
                        }`}
                        onClick={() => setSelectedClient(client)}
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 rounded-full bg-brand-light flex items-center justify-center text-brand-dark font-semibold">
                            {client.firstName?.[0]}{client.lastName?.[0]}
                          </div>
                          <div>
                            <p className="font-medium text-gray-900">
                              {client.firstName} {client.lastName}
                            </p>
                            <p className="text-sm text-gray-500">
                              {formatPhone(client.phoneE164)} · #{client.clientNumber}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <Badge variant="success">Actif</Badge>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedClient(client);
                              setCardData(null);
                              setStampDialogOpen(true);
                            }}
                          >
                            <Plus className="w-4 h-4 mr-1" /> Tampon
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Colonne latérale : actions rapides */}
            <div className="lg:col-span-1">
              <Card>
                <CardHeader>
                  <div>
                    <p className="text-xs text-gray-500 uppercase">Client sélectionné</p>
                    <h3 className="text-lg font-bold text-gray-900">
                      {selectedClient ? `${selectedClient.firstName} ${selectedClient.lastName}` : "Aucun"}
                    </h3>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {selectedClient ? (
                    <>
                      <div className="p-3 bg-gray-50 rounded-lg">
                        <p className="text-xs text-gray-500">Téléphone</p>
                        <p className="text-sm font-medium">{formatPhone(selectedClient.phoneE164)}</p>
                      </div>
                      <div className="p-3 bg-gray-50 rounded-lg">
                        <p className="text-xs text-gray-500">Récompenses disponibles</p>
                        <p className="text-sm font-medium text-green-600">{totalRewards}</p>
                      </div>
                      {activePass && (
                        <div className="p-3 bg-blue-50 rounded-lg">
                          <p className="text-xs text-blue-600">Forfait actif</p>
                          <p className="text-sm font-medium text-blue-800">
                            {activePass.planName} — {activePass.remainingSessions} séances
                          </p>
                        </div>
                      )}
                      <Button
                        variant="brand"
                        className="w-full"
                        onClick={() => setVisitDialogOpen(true)}
                        leftIcon={<Receipt className="w-4 h-4 mr-2" />}
                      >
                        Enregistrer prestation
                      </Button>
                      {totalRewards > 0 && (
                        <Button
                          variant="outline"
                          className="w-full"
                          onClick={() => setRewardDialogOpen(true)}
                          leftIcon={<Gift className="w-4 h-4 mr-2" />}
                        >
                          Utiliser récompense
                        </Button>
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-gray-500 text-center py-4">
                      Sélectionnez un client dans la liste.
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Dialog : Ajout de tampon */}
          <Dialog
            isOpen={stampDialogOpen}
            onClose={() => {
              setStampDialogOpen(false);
              setCardData(null);
            }}
            title="Ajouter un tampon"
          >
            <div className="space-y-4">
              {cardData ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-500">Client</span>
                    <span className="font-medium">{cardData.clientName || "-"}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-500">Tampons actuels</span>
                    <span className="font-medium text-brand-dark">
                      {cardData.currentStamps ?? 0}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-500">Récompenses disponibles</span>
                    <span className="font-medium text-green-600">
                      {cardData.rewardsEarned ?? 0}
                    </span>
                  </div>
                  <div className="pt-4 border-t border-gray-200">
                    <Button
                      variant="brand"
                      className="w-full"
                      onClick={() => addStampMutation.mutate({ cardId: cardData.id || "" })}
                      disabled={addStampMutation.isPending}
                    >
                      {addStampMutation.isPending ? "Ajout en cours…" : "Ajouter un tampon"}
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={(e) => {
                  e.preventDefault();
                  const formData = new FormData(e.currentTarget);
                  const token = formData.get("cardToken") as string;
                  lookupCardMutation.mutate(token);
                }} className="space-y-4">
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-gray-700">Jeton de la carte</label>
                    <Input
                      name="cardToken"
                      placeholder="ABC123XYZ"
                      leftIcon={<Scan className="w-4 h-4 text-gray-400" />}
                    />
                  </div>
                  <Button
                    variant="brand"
                    type="submit"
                    className="w-full"
                    disabled={lookupCardMutation.isPending}
                  >
                    {lookupCardMutation.isPending ? "Recherche…" : "Rechercher la carte"}
                  </Button>
                  <p className="text-xs text-gray-500">
                    Présentez la carte du client ou saisissez le jeton inscrit sur celle-ci.
                  </p>
                </form>
              )}
            </div>
          </Dialog>

          {/* Dialog : Utilisation d'une récompense */}
          <Dialog
            isOpen={rewardDialogOpen}
            onClose={() => setRewardDialogOpen(false)}
            title="Utiliser une récompense"
          >
            <div className="space-y-4">
              <p className="text-sm text-gray-600">
                Client : <strong>{selectedClient?.firstName} {selectedClient?.lastName}</strong>
              </p>
              <p className="text-sm text-gray-600">
                Récompenses disponibles : <strong className="text-green-600">{totalRewards}</strong>
              </p>
              <div className="pt-4 border-t border-gray-200">
                <Button
                  variant="brand"
                  className="w-full"
                  onClick={() => {
                    const firstCard = cards[0];
                    if (firstCard) {
                      useRewardMutation.mutate({ cardId: firstCard.id });
                    }
                  }}
                  disabled={useRewardMutation.isPending || cards.length === 0}
                  leftIcon={<Gift className="w-4 h-4 mr-2" />}
                >
                  {useRewardMutation.isPending ? "Validation…" : "Valider la récompense"}
                </Button>
              </div>
              {cards.length === 0 && (
                <p className="text-xs text-amber-600">
                  Aucune carte de fidélité trouvée pour ce client.
                </p>
              )}
            </div>
          </Dialog>

          {/* Dialog : Forfaits */}
          <Dialog
            isOpen={passDialogOpen}
            onClose={() => setPassDialogOpen(false)}
            title="Forfaits du client"
          >
            <div className="space-y-4">
              {passes.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-4">
                  Aucun forfait pour ce client.
                </p>
              ) : (
                <div className="space-y-3">
                  {passes.map((pass: any) => (
                    <div key={pass.id} className="p-3 border border-gray-200 rounded-lg">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-medium text-gray-900">{pass.planName}</span>
                        <Badge variant={pass.status === "ACTIVE" ? "success" : "default"}>
                          {pass.status === "ACTIVE" ? "Actif" : pass.status}
                        </Badge>
                      </div>
                      <div className="text-sm text-gray-600">
                        {pass.remainingSessions} / {pass.totalSessions} {pass.sessionLabel} restante(s)
                      </div>
                      {pass.expiresAt && (
                        <div className="text-xs text-gray-500 mt-1">
                          Expire le {formatDateFr(pass.expiresAt)}
                        </div>
                      )}
                      {pass.status === "ACTIVE" && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="mt-2 w-full"
                          onClick={() => deductPassMutation.mutate({ passId: pass.id })}
                          disabled={deductPassMutation.isPending}
                          leftIcon={<Scissors className="w-4 h-4 mr-2" />}
                        >
                          Déduire une séance
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Dialog>

          {/* Dialog : Enregistrement prestation */}
          <Dialog
            isOpen={visitDialogOpen}
            onClose={() => setVisitDialogOpen(false)}
            title="Enregistrer une prestation"
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const amountXaf = Number(formData.get("amountXaf"));
                const paymentMethod = formData.get("paymentMethod") as string;
                if (selectedClient && amountXaf > 0) {
                  recordVisitMutation.mutate({
                    clientId: selectedClient.id,
                    amountXaf,
                    paymentMethod,
                  });
                }
              }}
              className="space-y-4"
            >
              <p className="text-sm text-gray-600">
                Client : <strong>{selectedClient?.firstName} {selectedClient?.lastName}</strong>
              </p>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Montant encaissé (XAF)</label>
                <Input
                  name="amountXaf"
                  type="number"
                  min="0"
                  placeholder="0"
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Mode de paiement</label>
                <select
                  name="paymentMethod"
                  className="input-field"
                  required
                >
                  <option value="">Sélectionner…</option>
                  <option value="ESPECES">Espèces</option>
                  <option value="CARTE">Carte bancaire</option>
                  <option value="MOBILE">Mobile Money</option>
                  <option value="AUTRE">Autre</option>
                </select>
              </div>
              <div className="pt-4 border-t border-gray-200">
                <Button
                  variant="brand"
                  type="submit"
                  className="w-full"
                  disabled={recordVisitMutation.isPending}
                  leftIcon={<Save className="w-4 h-4 mr-2" />}
                >
                  {recordVisitMutation.isPending ? "Enregistrement…" : "Enregistrer la prestation"}
                </Button>
              </div>
            </form>
          </Dialog>
        </>
      )}
    </div>
  );
}
