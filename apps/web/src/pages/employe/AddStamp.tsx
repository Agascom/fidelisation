import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiError } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { CreditCard, Plus } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

export function EmployeAddStamp() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [salonId, setSalonId] = useState<string | null>(null);
  const [cardToken, setCardToken] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const addStampMutation = useMutation({
    mutationFn: async ({ token }: { token: string }) => {
      if (!salonId) throw new Error("Salon non défini");
      return apiClient.request(`/api/v1/salons/${salonId}/cards/lookup`, {
        method: "POST",
        body: JSON.stringify({ token }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["add-stamp"] });
      setSuccess("Tampon ajouté avec succès !");
      setCardToken("");
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de l'ajout du tampon.");
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Ajouter un tampon</h1>
        <p className="text-gray-600">
          Créditez un tampon sur la carte de fidélité d'un client.
        </p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      <Card className="max-w-md">
        <CardHeader>
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-brand-dark" />
            <h3 className="text-lg font-bold text-gray-900">Créditer un tampon</h3>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">Jeton de la carte client</label>
              <Input
                value={cardToken}
                onChange={(e) => setCardToken(e.target.value)}
                placeholder="ABC123XYZ"
                leftIcon={<Plus className="w-4 h-4 text-gray-400" />}
              />
            </div>
            <div className="pt-4 border-t border-gray-200">
              <Button
                variant="brand"
                className="w-full"
                onClick={() => addStampMutation.mutate({ token: cardToken })}
                disabled={!cardToken || !salonId || addStampMutation.isPending}
              >
                {addStampMutation.isPending ? "Ajout en cours…" : "Ajouter un tampon"}
              </Button>
            </div>
            <p className="text-xs text-gray-500">
              Un second tampon le même jour nécessite une validation du gérant.
            </p>
          </div>
        </CardContent>
      </Card>

      {!salonId && (
        <Alert variant="info">
          Aucun salon sélectionné. Veuillez choisir un salon pour ajouter un tampon.
        </Alert>
      )}
    </div>
  );
}
