import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiError } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Alert } from "@/components/ui/Alert";
import { Table, TableHeader, TableRow, TableHead, TableCell } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Plus, Search, Save, CreditCard } from "lucide-react";
import { formatDateFr, formatCurrencyXaf } from "@/utils/format";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

const subscriptionSchema = z.object({
  plan: z.string().min(2, "Le nom de la formule est requis."),
  status: z.enum(["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELLED"]),
  amountXaf: z.coerce.number().min(0, "Le montant doit être positif."),
  startDate: z.string().min(1, "La date de début est requise."),
  endDate: z.string().min(1, "La date d'expiration est requise."),
});

type SubscriptionForm = z.infer<typeof subscriptionSchema>;

interface SalonWithSubscription {
  id: string;
  name: string;
  status: "ACTIVE" | "SUSPENDED";
  createdAt: string;
  subscription?: {
    plan: string;
    status: string;
    amountXaf: number;
    startDate: string;
    endDate: string;
  };
}

export function AdminSubscriptions() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingSalon, setEditingSalon] = useState<SalonWithSubscription | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-subscriptions", search],
    queryFn: async () => {
      const salonsData = await apiClient.getSalons({ search, page: 1, limit: 100 });
      return salonsData.data as unknown as SalonWithSubscription[];
    },
    enabled: !!apiClient.getAccessToken(),
  });

  const createMutation = useMutation({
    mutationFn: async ({ salonId, data }: { salonId: string; data: SubscriptionForm }) => {
      return apiClient.updateSubscription(salonId, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-subscriptions"] });
      setError("");
      setDialogOpen(false);
      setEditingSalon(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de l'enregistrement de l'abonnement.");
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<SubscriptionForm>({
    resolver: zodResolver(subscriptionSchema),
    defaultValues: { plan: "Standard", status: "TRIAL", amountXaf: 0, startDate: "", endDate: "" },
  });

  const openSubscription = (salon: SalonWithSubscription) => {
    setEditingSalon(salon);
    reset({
      plan: salon.subscription?.plan || "Standard",
      status: (salon.subscription?.status as any) || "TRIAL",
      amountXaf: salon.subscription?.amountXaf || 0,
      startDate: salon.subscription?.startDate || "",
      endDate: salon.subscription?.endDate || "",
    });
    setDialogOpen(true);
  };

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  const salons = data || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Gestion des abonnements</h1>
          <p className="text-gray-600">
            Suivez et gérez les formules d'abonnement de chaque salon.
          </p>
        </div>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <Dialog
        isOpen={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editingSalon ? `Abonnement — ${editingSalon.name}` : "Nouvel abonnement"}
      >
        <form onSubmit={handleSubmit((data) => {
          if (!editingSalon) return;
          createMutation.mutate({ salonId: editingSalon.id, data });
        })} className="space-y-4">
          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">Formule commerciale</label>
            <Input {...register("plan")} placeholder="Ex : Standard, Premium, Entreprise" />
            {errors.plan && <p className="text-sm text-red-600">{errors.plan.message}</p>}
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">Statut</label>
            <Input {...register("status")} placeholder="TRIAL, ACTIVE, PAST_DUE, SUSPENDED, CANCELLED" />
            {errors.status && <p className="text-sm text-red-600">{errors.status.message}</p>}
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">Montant (XAF)</label>
            <Input type="number" {...register("amountXaf")} placeholder="0" />
            {errors.amountXaf && <p className="text-sm text-red-600">{errors.amountXaf.message}</p>}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">Date de début</label>
              <Input type="date" {...register("startDate")} />
              {errors.startDate && <p className="text-sm text-red-600">{errors.startDate.message}</p>}
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">Date d'expiration</label>
              <Input type="date" {...register("endDate")} />
              {errors.endDate && <p className="text-sm text-red-600">{errors.endDate.message}</p>}
            </div>
          </div>
          <div className="pt-4 border-t border-gray-200 flex items-center justify-end">
            <Button variant="outline" type="button" onClick={() => setDialogOpen(false)}>
              Annuler
            </Button>
            <Button
              variant="brand"
              type="submit"
              disabled={createMutation.isPending}
              leftIcon={<Save className="w-4 h-4 mr-2" />}
            >
              Enregistrer l'abonnement
            </Button>
          </div>
        </form>
      </Dialog>

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200">
          <Input
            label="Rechercher un salon"
            placeholder="Nom du salon…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="w-4 h-4" />}
          />
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Salon</TableHead>
              <TableHead>Formule</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead>Montant (XAF)</TableHead>
              <TableHead>Début</TableHead>
              <TableHead>Expiration</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <tbody>
            {salons.length === 0 ? (
              <tr>
                <TableCell colSpan={7} className="text-center py-8 text-gray-500">
                  Aucun salon trouvé.
                </TableCell>
              </tr>
            ) : (
              salons.map((salon) => {
                const sub = salon.subscription;
                return (
                  <TableRow key={salon.id}>
                    <TableCell className="font-medium">{salon.name}</TableCell>
                    <TableCell>{sub?.plan || "Aucune"}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          sub?.status === "ACTIVE"
                            ? "success"
                            : sub?.status === "TRIAL"
                              ? "info"
                              : sub?.status === "SUSPENDED" || sub?.status === "CANCELLED"
                                ? "danger"
                                : "warning"
                        }
                      >
                        {sub?.status || "Inconnu"}
                      </Badge>
                    </TableCell>
                    <TableCell>{formatCurrencyXaf(sub?.amountXaf ?? 0)}</TableCell>
                    <TableCell>{sub?.startDate ? formatDateFr(sub.startDate) : "-"}</TableCell>
                    <TableCell>{sub?.endDate ? formatDateFr(sub.endDate) : "-"}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openSubscription(salon)}
                        leftIcon={<CreditCard className="w-4 h-4" />}
                      >
                        Modifier
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </tbody>
        </Table>
      </div>
    </div>
  );
}
