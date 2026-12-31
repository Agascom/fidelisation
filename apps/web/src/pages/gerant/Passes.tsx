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
import { Plus, Save, Edit2, Power, Users, CreditCard } from "lucide-react";
import { formatDateFr, formatCurrencyXaf } from "@/utils/format";
import { useSalon } from "@/hooks/useAuth";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

const passPlanSchema = z.object({
  name: z.string().min(2, "Nom du forfait requis (2 caractères minimum)."),
  sessionLabel: z.string().min(2, "Libellé de séance requis (2 caractères minimum)."),
  sessionCount: z.coerce.number().min(1, "Nombre de séances minimum 1."),
  validityDays: z.coerce.number().min(1, "Validité minimum 1 jour."),
  priceXaf: z.coerce.number().min(0, "Le montant doit être positif."),
  isActive: z.boolean().default(true),
});

type PassPlanForm = z.infer<typeof passPlanSchema>;

interface PassPlanRow {
  id: string;
  name: string;
  sessionLabel: string;
  sessionCount: number;
  validityDays: number;
  priceXaf?: number | null;
  isActive: boolean;
  createdAt: string;
}

export function GerantPasses() {
  const { activeSalonId } = useSalon();
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<PassPlanRow | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["pass-plans", activeSalonId],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      const res = await apiClient.getPassPlans(activeSalonId, true);
      return res.data;
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  const createMutation = useMutation({
    mutationFn: async (data: PassPlanForm) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.request(`/api/v1/salons/${activeSalonId}/pass-plans`, {
        method: "POST",
        body: JSON.stringify(data),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pass-plans"] });
      setError("");
      setSuccess("Formule de forfait créée avec succès.");
      setDialogOpen(false);
      setEditingPlan(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la création du forfait.");
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<PassPlanForm> }) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.request(`/api/v1/salons/${activeSalonId}/pass-plans/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pass-plans"] });
      setError("");
      setSuccess("Formule de forfait modifiée avec succès.");
      setDialogOpen(false);
      setEditingPlan(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la modification du forfait.");
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.request(`/api/v1/salons/${activeSalonId}/pass-plans/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !isActive }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pass-plans"] });
      setError("");
      setSuccess("Statut du forfait modifié.");
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors du changement de statut.");
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<PassPlanForm>({
    resolver: zodResolver(passPlanSchema),
    defaultValues: {
      name: "",
      sessionLabel: "séance",
      sessionCount: 10,
      validityDays: 365,
      priceXaf: 0,
      isActive: true,
    },
  });

  const openCreate = () => {
    setEditingPlan(null);
    reset({
      name: "",
      sessionLabel: "séance",
      sessionCount: 10,
      validityDays: 365,
      priceXaf: 0,
      isActive: true,
    });
    setDialogOpen(true);
  };

  const openEdit = (plan: PassPlanRow) => {
    setEditingPlan(plan);
    reset({
      name: plan.name,
      sessionLabel: plan.sessionLabel,
      sessionCount: plan.sessionCount,
      validityDays: plan.validityDays,
      priceXaf: plan.priceXaf ?? 0,
      isActive: plan.isActive,
    });
    setDialogOpen(true);
  };

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  const plans = (data || []) as PassPlanRow[];
  const activePlans = plans.filter((p) => p.isActive);
  const inactivePlans = plans.filter((p) => !p.isActive);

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
              <h1 className="text-2xl font-bold text-gray-900">Formules de forfaits</h1>
              <p className="text-gray-600">
                Créez et gérez les formules prépayées proposées à vos clients.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={() => { window.location.href = "/gerant/forfaits-clients"; }}
                leftIcon={<Users className="w-4 h-4 mr-2" />}
              >
                Forfaits clients
              </Button>
              <Button onClick={openCreate}>
                <Plus className="w-4 h-4 mr-2" /> Nouvelle formule
              </Button>
            </div>
          </div>

          {error && <Alert variant="error">{error}</Alert>}
          {success && <Alert variant="success">{success}</Alert>}

          {/* Résumé */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-500">Total formules</p>
                  <p className="text-2xl font-bold text-gray-900">{plans.length}</p>
                </div>
                <div className="p-2 bg-blue-100 rounded-lg">
                  <CreditCard className="w-5 h-5 text-blue-600" />
                </div>
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-500">Formules actives</p>
                  <p className="text-2xl font-bold text-green-600">{activePlans.length}</p>
                </div>
                <div className="p-2 bg-green-100 rounded-lg">
                  <Power className="w-5 h-5 text-green-600" />
                </div>
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-500">Formules inactives</p>
                  <p className="text-2xl font-bold text-gray-400">{inactivePlans.length}</p>
                </div>
                <div className="p-2 bg-gray-100 rounded-lg">
                  <Power className="w-5 h-5 text-gray-400" />
                </div>
              </div>
            </Card>
          </div>

          <Dialog
            isOpen={dialogOpen}
            onClose={() => setDialogOpen(false)}
            title={editingPlan ? "Modifier la formule" : "Nouvelle formule"}
          >
            <form onSubmit={handleSubmit((data) => {
              if (editingPlan) {
                updateMutation.mutate({ id: editingPlan.id, data });
              } else {
                createMutation.mutate(data);
              }
            })} className="space-y-4">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Nom du forfait</label>
                <Input {...register("name")} placeholder="Ex : Forfait 10 coupes" />
                {errors.name && <p className="text-sm text-red-600">{errors.name.message}</p>}
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Libellé de séance</label>
                <Input {...register("sessionLabel")} placeholder="Ex : coupe" />
                {errors.sessionLabel && <p className="text-sm text-red-600">{errors.sessionLabel.message}</p>}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Nombre de séances</label>
                  <Input type="number" {...register("sessionCount")} placeholder="10" />
                  {errors.sessionCount && <p className="text-sm text-red-600">{errors.sessionCount.message}</p>}
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Validité (jours)</label>
                  <Input type="number" {...register("validityDays")} placeholder="365" />
                  {errors.validityDays && <p className="text-sm text-red-600">{errors.validityDays.message}</p>}
                </div>
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Prix (XAF)</label>
                <Input type="number" {...register("priceXaf")} placeholder="0" />
                {errors.priceXaf && <p className="text-sm text-red-600">{errors.priceXaf.message}</p>}
              </div>
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    {...register("isActive")}
                    className="rounded border-gray-300 text-brand-dark focus:ring-brand"
                  />
                  <span className="text-sm text-gray-700">Forfait actif (proposable aux clients)</span>
                </label>
              </div>

              <div className="pt-4 border-t border-gray-200 flex items-center justify-end">
                <Button variant="outline" type="button" onClick={() => setDialogOpen(false)}>
                  Annuler
                </Button>
                <Button
                  variant="brand"
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  leftIcon={<Save className="w-4 h-4 mr-2" />}
                >
                  {editingPlan ? "Enregistrer" : "Créer la formule"}
                </Button>
              </div>
            </form>
          </Dialog>

          <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Formule</TableHead>
                  <TableHead>Séances</TableHead>
                  <TableHead>Validité</TableHead>
                  <TableHead>Prix (XAF)</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <tbody>
                {plans.length === 0 ? (
                  <tr>
                    <TableCell colSpan={6} className="text-center py-8 text-gray-500">
                      Aucun forfait créé. Ajoutez votre première formule.
                    </TableCell>
                  </tr>
                ) : (
                  plans.map((plan) => (
                    <TableRow key={plan.id}>
                      <TableCell className="font-medium">{plan.name}</TableCell>
                      <TableCell>{plan.sessionCount} {plan.sessionLabel}</TableCell>
                      <TableCell>{plan.validityDays} jours</TableCell>
                      <TableCell>{formatCurrencyXaf(plan.priceXaf ?? 0)}</TableCell>
                      <TableCell>
                        <Badge variant={plan.isActive ? "success" : "default"}>
                          {plan.isActive ? "Actif" : "Inactif"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => toggleActiveMutation.mutate({ id: plan.id, isActive: plan.isActive })}
                            disabled={toggleActiveMutation.isPending}
                            leftIcon={<Power className="w-4 h-4" />}
                          >
                            {plan.isActive ? "Désactiver" : "Activer"}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEdit(plan)}
                            leftIcon={<Edit2 className="w-4 h-4" />}
                          >
                            Modifier
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </tbody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
