import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiError } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { QrCode, Search, Plus } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

export function EmployeScanQR() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [salonId, setSalonId] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [cardData, setCardData] = useState<any>(null);

  const lookupMutation = useMutation({
    mutationFn: async (tokenValue: string) => {
      if (!salonId) throw new Error("Salon non défini");
      return apiClient.request(`/api/v1/salons/${salonId}/clients/${tokenValue}/cards/lookup`, {
        method: "POST",
        body: JSON.stringify({ token: tokenValue }),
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

  const addStampMutation = useMutation({
    mutationFn: async ({ cardId }: { cardId: string }) => {
      // Endpoint pour ajouter un tampon - à implémenter selon l'API
      return apiClient.request(`/api/v1/salons/${salonId}/cards/${cardId}/stamps`, {
        method: "POST",
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["scan-card"] });
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de l'ajout du tampon.");
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Scanner une carte</h1>
        <p className="text-gray-600">
          Identifiez un client par son jeton de carte ou son QR Code.
        </p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-brand-dark" />
              <h3 className="text-lg font-bold text-gray-900">Identification</h3>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">Jeton de la carte</label>
              <Input
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="ABC123XYZ"
              />
            </div>
            <div className="flex gap-2">
              <Button
                variant="brand"
                onClick={() => lookupMutation.mutate(token)}
                disabled={!token || !salonId}
              >
                <Search className="w-4 h-4 mr-2" /> Rechercher
              </Button>
            </div>
            <p className="text-xs text-gray-500">
              Présentez la carte du client ou saisissez le jeton inscrit sur celle-ci.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-lg font-bold text-gray-900">Informations de la carte</h3>
          </CardHeader>
          <CardContent>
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
                    variant="outline"
                    onClick={() => addStampMutation.mutate({ cardId: cardData.id || "" })}
                    disabled={!salonId}
                    leftIcon={<Plus className="w-4 h-4 mr-2" />}
                  >
                    Ajouter un tampon
                  </Button>
                </div>
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500">
                Aucune carte scannée.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {!salonId && (
        <Alert variant="info">
          Aucun salon sélectionné. Veuillez choisir un salon pour scanner des cartes.
        </Alert>
      )}
    </div>
  );
}
