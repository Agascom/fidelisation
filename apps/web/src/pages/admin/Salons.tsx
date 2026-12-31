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
import { Plus, Search, RefreshCw, Save, Edit2, Trash2 } from "lucide-react";
import { formatDateFr } from "@/utils/format";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

interface SalonRow {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "SUSPENDED";
  managerCount?: number;
  createdAt: string;
}

const salonSchema = z.object({
  name: z.string().min(2, "Le nom du salon est requis (2 caractères minimum)."),
  slug: z.string().min(2, "Le slug est requis.").regex(/^[a-z0-9-]+$/, "Lettres minuscules, chiffres et tirets uniquement."),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email("E-mail invalide.").optional().or(z.literal("")),
});

type SalonForm = z.infer<typeof salonSchema>;

export function AdminSalons() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingSalon, setEditingSalon] = useState<SalonRow | null>(null);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-salons", search],
    queryFn: async () => {
      const data = await apiClient.getSalons({ search, status: undefined, page: 1, limit: 50 });
      return data.data as unknown as SalonRow[];
    },
    enabled: !!apiClient.getAccessToken(),
  });

  const createMutation = useMutation({
    mutationFn: async (data: SalonForm) => {
      return apiClient.createSalon(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-salons"] });
      setError("");
      setDialogOpen(false);
      setEditingSalon(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la création du salon.");
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<SalonForm> }) => {
      return apiClient.updateSalon(id, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-salons"] });
      setError("");
      setDialogOpen(false);
      setEditingSalon(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la modification du salon.");
    },
  });

  const toggleStatus = async (salonId: string, status: "ACTIVE" | "SUSPENDED") => {
    setIsDeleting(salonId);
    try {
      await apiClient.updateSalonStatus(salonId, status);
      queryClient.invalidateQueries({ queryKey: ["admin-salons"] });
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la modification du statut.");
    } finally {
      setIsDeleting(null);
    }
  };

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<SalonForm>({
    resolver: zodResolver(salonSchema),
    defaultValues: { name: "", slug: "", address: "", phone: "", email: "" },
  });

  const openCreate = () => {
    setEditingSalon(null);
    reset({ name: "", slug: "", address: "", phone: "", email: "" });
    setDialogOpen(true);
  };

  const openEdit = (salon: SalonRow) => {
    setEditingSalon(salon);
    reset({
      name: salon.name,
      slug: salon.slug,
      address: "",
      phone: "",
      email: "",
    });
    setDialogOpen(true);
  };

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  const salons = data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Gestion des salons</h1>
          <p className="text-gray-600">Créez, modifiez et suspendez les salons FideliSalon.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4 mr-2" /> Nouveau salon
          </Button>
        </div>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <Dialog
        isOpen={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editingSalon ? "Modifier le salon" : "Nouveau salon"}
      >
        <form onSubmit={handleSubmit((data) => {
          if (editingSalon) {
            updateMutation.mutate({ id: editingSalon.id, data });
          } else {
            createMutation.mutate(data);
          }
        })} className="space-y-4">
          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">Nom du salon</label>
            <Input {...register("name")} placeholder="Ex : Élégance Coiffure" />
            {errors.name && <p className="text-sm text-red-600">{errors.name.message}</p>}
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">Slug (identifiant URL)</label>
            <Input {...register("slug")} placeholder="exemple-salon" />
            {errors.slug && <p className="text-sm text-red-600">{errors.slug.message}</p>}
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">Adresse</label>
            <Input {...register("address")} placeholder="Adresse complète" />
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">Téléphone</label>
            <Input {...register("phone")} placeholder="+241 66 11 00 00" />
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">E-mail</label>
            <Input type="email" {...register("email")} placeholder="contact@salon.com" />
            {errors.email && <p className="text-sm text-red-600">{errors.email.message}</p>}
          </div>
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-200">
            <Button variant="outline" type="button" onClick={() => setDialogOpen(false)}>
              Annuler
            </Button>
            <Button
              variant="brand"
              type="submit"
              disabled={createMutation.isPending || updateMutation.isPending}
            >
              <Save className="w-4 h-4 mr-2" />
              {editingSalon ? "Enregistrer" : "Créer le salon"}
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
              <TableHead>Nom</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead>Membres</TableHead>
              <TableHead>Créé le</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <tbody>
            {salons.length === 0 ? (
              <tr>
                <TableCell colSpan={5} className="text-center py-8 text-gray-500">
                  Aucun salon trouvé.
                </TableCell>
              </tr>
            ) : (
              salons.map((salon) => (
                <TableRow key={salon.id}>
                  <TableCell className="font-medium">{salon.name}</TableCell>
                  <TableCell>
                    <Badge variant={salon.status === "ACTIVE" ? "success" : "warning"}>
                      {salon.status === "ACTIVE" ? "Actif" : "Suspendu"}
                    </Badge>
                  </TableCell>
                  <TableCell>{salon.managerCount ?? 0}</TableCell>
                  <TableCell>{formatDateFr(salon.createdAt)}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openEdit(salon)}
                      >
                        <Edit2 className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleStatus(salon.id, salon.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE")}
                        disabled={isDeleting === salon.id}
                      >
                        {salon.status === "ACTIVE" ? "Suspendre" : "Réactiver"}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </tbody>
        </Table>
      </div>
    </div>
  );
}
