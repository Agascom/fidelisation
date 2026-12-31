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
import { Plus, Search, RefreshCw, Save, Edit2 } from "lucide-react";
import { formatDateFr, formatPhone } from "@/utils/format";
import { useSalon } from "@/hooks/useAuth";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

const clientSchema = z.object({
  firstName: z.string().min(1, "Prénom requis"),
  lastName: z.string().min(1, "Nom requis"),
  phone: z.string().min(1, "Téléphone requis"),
  consentService: z.boolean().default(false),
  consentMarketing: z.boolean().default(false),
});

type ClientForm = z.infer<typeof clientSchema>;

export function GerantClients() {
  const { activeSalonId } = useSalon();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<{ id: string } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["gerant-clients", activeSalonId, search],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      const data = await apiClient.getClients(activeSalonId, { search, page: 1, limit: 50 });
      return data.data;
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  const createMutation = useMutation({
    mutationFn: async (data: ClientForm) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.createClient(activeSalonId, {
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
        consentService: data.consentService,
        consentMarketing: data.consentMarketing,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["gerant-clients"] });
      setError("");
      setDialogOpen(false);
      setEditingClient(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la création du client.");
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<ClientForm> }) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.updateClient(activeSalonId, id, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["gerant-clients"] });
      setError("");
      setDialogOpen(false);
      setEditingClient(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la modification du client.");
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<ClientForm>({
    resolver: zodResolver(clientSchema),
    defaultValues: { firstName: "", lastName: "", phone: "", consentService: false, consentMarketing: false },
  });

  const openCreate = () => {
    setEditingClient(null);
    reset({ firstName: "", lastName: "", phone: "", consentService: false, consentMarketing: false });
    setDialogOpen(true);
  };

  const openEdit = (client: { id: string; firstName: string; lastName: string; phone: string }) => {
    setEditingClient(client);
    reset({ firstName: client.firstName, lastName: client.lastName, phone: client.phone, consentService: false, consentMarketing: false });
    setDialogOpen(true);
  };

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  const clients = data || [];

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
              <h1 className="text-2xl font-bold text-gray-900">Gestion des clients</h1>
              <p className="text-gray-600">
                Créez, modifiez et consultez les fiches clients de votre salon.
              </p>
            </div>
            <Button onClick={openCreate}>
              <Plus className="w-4 h-4 mr-2" /> Nouveau client
            </Button>
          </div>

          {error && <Alert variant="error">{error}</Alert>}

          <Dialog
            isOpen={dialogOpen}
            onClose={() => setDialogOpen(false)}
            title={editingClient ? "Modifier le client" : "Nouveau client"}
          >
            <form onSubmit={handleSubmit((data) => {
              if (editingClient) {
                updateMutation.mutate({ id: editingClient.id, data });
              } else {
                createMutation.mutate(data);
              }
            })} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Prénom</label>
                  <Input {...register("firstName")} placeholder="Prénom" />
                  {errors.firstName && <p className="text-sm text-red-600">{errors.firstName.message}</p>}
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Nom</label>
                  <Input {...register("lastName")} placeholder="Nom" />
                  {errors.lastName && <p className="text-sm text-red-600">{errors.lastName.message}</p>}
                </div>
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Téléphone international</label>
                <Input {...register("phone")} placeholder="+241 66 11 00 00" inputMode="tel" />
                <p className="text-xs text-gray-500">
                  Format par défaut : +241 pour le Gabon.
                </p>
                {errors.phone && <p className="text-sm text-red-600">{errors.phone.message}</p>}
              </div>
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={true}
                    onChange={() => {}}
                    className="rounded border-gray-300 text-brand-dark focus:ring-brand"
                  />
                  Consentement aux rappels de service
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={true}
                    onChange={() => {}}
                    className="rounded border-gray-300 text-brand-dark focus:ring-brand"
                  />
                  Consentement aux offres et promotions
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
                  {editingClient ? "Enregistrer" : "Créer le client"}
                </Button>
              </div>
            </form>
          </Dialog>

          <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-200">
              <Input
                label="Rechercher un client"
                placeholder="Prénom, nom ou téléphone…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leftIcon={<Search className="w-4 h-4" />}
              />
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Client</TableHead>
                  <TableHead>Téléphone</TableHead>
                  <TableHead>Code client</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead>Inscrit le</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <tbody>
                {clients.length === 0 ? (
                  <tr>
                    <TableCell colSpan={6} className="text-center py-8 text-gray-500">
                      Aucun client trouvé.
                    </TableCell>
                  </tr>
                ) : (
                  clients.map((client: any) => (
                    <TableRow key={client.id}>
                      <TableCell className="font-medium">
                        {client.firstName} {client.lastName}
                      </TableCell>
                      <TableCell>{formatPhone(client.phoneE164)}</TableCell>
                      <TableCell className="text-xs text-gray-500">{client.clientNumber}</TableCell>
                      <TableCell>
                        <Badge variant={client.status === "ACTIVE" ? "success" : "default"}>
                          {client.status === "ACTIVE" ? "Actif" : "Archivé"}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatDateFr(client.createdAt)}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEdit(client)}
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
