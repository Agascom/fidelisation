import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiError } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Save, Phone, Mail, MapPin, Clock } from "lucide-react";
import { useSalon } from "@/hooks/useAuth";
import { z } from "zod";

const salonSettingsSchema = z.object({
  name: z.string().min(2, "Nom du salon requis (2 caractères minimum)."),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email("E-mail invalide.").optional().or(z.literal("")),
});

type SalonSettingsForm = z.infer<typeof salonSettingsSchema>;

export function GerantParametres() {
  const { activeSalonId } = useSalon();
  const queryClient = useQueryClient();
  const [error, setError] = useState("");

  const [formData, setFormData] = useState({
    name: "",
    address: "",
    phone: "",
    email: "",
  });

  const { data, isLoading } = useQuery({
    queryKey: ["salon-settings", activeSalonId],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      const data = await apiClient.getSalon(activeSalonId);
      return data.salon;
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  const updateMutation = useMutation({
    mutationFn: async (data: SalonSettingsForm) => {
      if (!activeSalonId) throw new Error("Salon non défini");
      return apiClient.updateSalon(activeSalonId, data);
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["salon-settings"] });
      setFormData({
        name: res.salon.name,
        address: res.salon.address || "",
        phone: res.salon.phone || "",
        email: res.salon.email || "",
      });
      setError("");
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la mise à jour.");
    },
  });

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  const salon = data;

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
            <h1 className="text-2xl font-bold text-gray-900">Paramètres du salon</h1>
            <p className="text-gray-600">
              Configurez les informations de votre établissement.
            </p>
          </div>

          {error && <Alert variant="error">{error}</Alert>}

          <Card>
            <CardHeader>
              <h3 className="text-lg font-bold text-gray-900">Informations générales</h3>
            </CardHeader>
            <CardContent className="space-y-6">
              <form onSubmit={(e) => {
                e.preventDefault();
                updateMutation.mutate(formData);
              }} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-700">Nom du salon</label>
                    <Input
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="Nom du salon"
                      leftIcon={<span className="w-4 h-4 text-gray-400">🏢</span>}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-700">Téléphone</label>
                    <Input
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      placeholder="+241 66 11 00 00"
                      leftIcon={<Phone className="w-4 h-4 text-gray-400" />}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-700">Adresse</label>
                    <Input
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      placeholder="Adresse complète"
                      leftIcon={<MapPin className="w-4 h-4 text-gray-400" />}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-700">E-mail</label>
                    <Input
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="contact@salon.com"
                      leftIcon={<Mail className="w-4 h-4 text-gray-400" />}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-gray-700">Fuseau horaire</label>
                  <div className="p-3 rounded border border-gray-200 bg-gray-50 text-sm text-gray-600">
                    <Clock className="w-4 h-4 mr-2" /> Africa/Libreville (UTC+1)
                  </div>
                </div>

                <div className="pt-4 border-t border-gray-200 flex items-center justify-end">
                  <Button
                    variant="brand"
                    type="submit"
                    disabled={updateMutation.isPending}
                  >
                    <Save className="w-4 h-4 mr-2" /> Enregistrer les modifications
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="mt-6">
            <h3 className="text-lg font-bold text-gray-900 mb-4">Informations du salon actuel</h3>
            <div className="bg-gray-50 rounded-lg border border-gray-200 p-4">
              <div className="space-y-2">
                <div className="flex items-center gap-4">
                  <span className="text-sm text-gray-500">Nom</span>
                  <span className="font-medium">{salon?.name || "-"}</span>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-sm text-gray-500">Statut</span>
                  <Badge variant={salon?.status === "ACTIVE" ? "success" : "warning"}>
                    {salon?.status === "ACTIVE" ? "Actif" : "Suspendu"}
                  </Badge>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-sm text-gray-500">Créé le</span>
                  <span className="text-sm text-gray-500">{salon?.createdAt ? new Date(salon.createdAt).toLocaleDateString("fr-FR") : "-"}</span>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
