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
import { Plus, Save, Edit2, Scissors } from "lucide-react";
import { formatCurrencyXaf } from "@/utils/format";
import { useSalon } from "@/hooks/useAuth";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

const CATEGORIES = ["Coiffure", "Barbe", "Coloration", "Soins", "Lissage", "Tresses", "Esthétique", "Autre"];

const serviceSchema = z.object({
  name: z.string().min(2, "Nom de la prestation requis (2 caractères minimum)."),
  description: z.string().optional(),
  category: z.string().optional(),
  priceXaf: z.coerce.number().min(0, "Le prix doit être positif."),
  durationMinutes: z.coerce.number().min(1, "Durée minimum 1 minute."),
  isHaircut: z.boolean().default(false),
  relanceDelayDays: z.coerce.number().min(0).optional(),
});

type ServiceForm = z.infer<typeof serviceSchema>;

interface ServiceRow {
  id: string;
  name: string;
  description?: string | null;
  category?: string | null;
  priceXaf: number;
  durationMinutes: number;
  isHaircut: boolean;
  relanceDelayDays?: number | null;
}

export function GerantPrestations() {
  const { activeSalonId } = useSalon();
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingService, setEditingService] = useState<ServiceRow | null>(null);
  const [categoryFilter, setCategoryFilter] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["services", activeSalonId],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      const data = await apiClient.getServices(activeSalonId);
      return data.data;
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  const createMutation = useMutation({
    mutationFn: async (data: ServiceForm) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.createService(activeSalonId, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["services"] });
      setError("");
      setSuccess("Prestation créée avec succès.");
      setDialogOpen(false);
      setEditingService(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la création de la prestation.");
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<ServiceForm> }) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.updateService(activeSalonId, id, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["services"] });
      setError("");
      setSuccess("Prestation modifiée avec succès.");
      setDialogOpen(false);
      setEditingService(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la modification de la prestation.");
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<ServiceForm>({
    resolver: zodResolver(serviceSchema),
    defaultValues: {
      name: "",
      description: "",
      category: "",
      priceXaf: 0,
      durationMinutes: 30,
      isHaircut: false,
      relanceDelayDays: undefined,
    },
  });

  const openCreate = () => {
    setEditingService(null);
    reset({
      name: "",
      description: "",
      category: "",
      priceXaf: 0,
      durationMinutes: 30,
      isHaircut: false,
      relanceDelayDays: undefined,
    });
    setDialogOpen(true);
  };

  const openEdit = (service: ServiceRow) => {
    setEditingService(service);
    reset({
      name: service.name,
      description: service.description || "",
      category: service.category || "",
      priceXaf: service.priceXaf,
      durationMinutes: service.durationMinutes,
      isHaircut: service.isHaircut,
      relanceDelayDays: service.relanceDelayDays ?? undefined,
    });
    setDialogOpen(true);
  };

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  const allServices = (data || []) as ServiceRow[];
  const services = categoryFilter
    ? allServices.filter((s) => s.category === categoryFilter)
    : allServices;

  const categories = Array.from(new Set(allServices.map((s) => s.category).filter(Boolean))) as string[];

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
              <h1 className="text-2xl font-bold text-gray-900">Prestations du salon</h1>
              <p className="text-gray-600">
                Créez et gérez le catalogue de prestations proposées par votre salon.
              </p>
            </div>
            <Button onClick={openCreate}>
              <Plus className="w-4 h-4 mr-2" /> Nouvelle prestation
            </Button>
          </div>

          {error && <Alert variant="error">{error}</Alert>}
          {success && <Alert variant="success">{success}</Alert>}

          {/* Filtre par catégorie */}
          {categories.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">Filtrer :</span>
              <button
                type="button"
                onClick={() => setCategoryFilter("")}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                  categoryFilter === "" ? "bg-brand-dark text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                Toutes
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                    categoryFilter === cat ? "bg-brand-dark text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          <Dialog
            isOpen={dialogOpen}
            onClose={() => setDialogOpen(false)}
            title={editingService ? "Modifier la prestation" : "Nouvelle prestation"}
          >
            <form onSubmit={handleSubmit((data) => {
              if (editingService) {
                updateMutation.mutate({ id: editingService.id, data });
              } else {
                createMutation.mutate(data);
              }
            })} className="space-y-4">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Nom</label>
                <Input {...register("name")} placeholder="Ex : Coupe femme" />
                {errors.name && <p className="text-sm text-red-600">{errors.name.message}</p>}
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Description</label>
                <Input {...register("description")} placeholder="Description de la prestation" />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Catégorie</label>
                <select
                  {...register("category")}
                  className="input-field"
                >
                  <option value="">— Aucune —</option>
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Prix (XAF)</label>
                  <Input type="number" {...register("priceXaf")} placeholder="0" />
                  {errors.priceXaf && <p className="text-sm text-red-600">{errors.priceXaf.message}</p>}
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Durée (min)</label>
                  <Input type="number" {...register("durationMinutes")} placeholder="30" />
                  {errors.durationMinutes && <p className="text-sm text-red-600">{errors.durationMinutes.message}</p>}
                </div>
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">
                  Délai de relance (jours, optionnel)
                </label>
                <Input
                  type="number"
                  {...register("relanceDelayDays")}
                  placeholder="Ex : 30"
                  min="0"
                />
                <p className="text-xs text-gray-500">
                  Nombre de jours après la visite pour relancer le client (inactivité).
                </p>
              </div>
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    {...register("isHaircut")}
                    className="rounded border-gray-300 text-brand-dark focus:ring-brand"
                  />
                  <span className="flex items-center gap-1 text-sm text-gray-700">
                    <Scissors className="w-4 h-4" /> Coupe (cheveux)
                  </span>
                </label>
                <p className="text-xs text-gray-500">
                  Les coupes peuvent être ciblées par les programmes de fidélité et les relances.
                </p>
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
                  {editingService ? "Enregistrer" : "Créer la prestation"}
                </Button>
              </div>
            </form>
          </Dialog>

          <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nom</TableHead>
                  <TableHead>Catégorie</TableHead>
                  <TableHead>Prix (XAF)</TableHead>
                  <TableHead>Durée</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Relance</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <tbody>
                {services.length === 0 ? (
                  <tr>
                    <TableCell colSpan={7} className="text-center py-8 text-gray-500">
                      Aucune prestation créée. Ajoutez votre première prestation.
                    </TableCell>
                  </tr>
                ) : (
                  services.map((service) => (
                    <TableRow key={service.id}>
                      <TableCell className="font-medium">{service.name}</TableCell>
                      <TableCell>
                        {service.category ? (
                          <Badge variant="info">{service.category}</Badge>
                        ) : (
                          "-"
                        )}
                      </TableCell>
                      <TableCell>{formatCurrencyXaf(service.priceXaf)}</TableCell>
                      <TableCell>{service.durationMinutes} min</TableCell>
                      <TableCell>
                        {service.isHaircut ? (
                          <Badge variant="success">
                            <Scissors className="w-3 h-3 mr-1" /> Coupe
                          </Badge>
                        ) : (
                          <span className="text-gray-400 text-xs">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {service.relanceDelayDays != null ? (
                          <span className="text-sm text-gray-600">{service.relanceDelayDays} j</span>
                        ) : (
                          <span className="text-gray-400 text-xs">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEdit(service)}
                          leftIcon={<Edit2 className="w-4 h-4" />}
                        >
                          Modifier
                        </Button>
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
