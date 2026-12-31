import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiError } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Table, TableHeader, TableRow, TableHead, TableCell } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { Dialog } from "@/components/ui/Dialog";
import { Plus, Save, Edit2 } from "lucide-react";
import { formatDateFr, formatPhone } from "@/utils/format";
import { useSalon } from "@/hooks/useAuth";
import type { SalonMember } from "@/types";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

const createMembershipSchema = z.object({
  fullName: z.string().min(2, "Nom complet requis (2 caractères minimum)."),
  email: z.string().email("E-mail invalide."),
  phone: z.string().optional(),
  password: z.string().min(8, "Mot de passe requis (8 caractères minimum)."),
  role: z.enum(["MANAGER", "EMPLOYEE"]),
});

type CreateMembershipForm = z.infer<typeof createMembershipSchema>;

const updateMembershipSchema = z.object({
  role: z.enum(["MANAGER", "EMPLOYEE"]),
  status: z.enum(["ACTIVE", "SUSPENDED", "REVOKED"]),
});

type UpdateMembershipForm = z.infer<typeof updateMembershipSchema>;

export function GerantEmployes() {
  const { activeSalonId } = useSalon();
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingMembership, setEditingMembership] = useState<SalonMember | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["memberships", activeSalonId],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      const res = await apiClient.getMemberships(activeSalonId);
      return res.data;
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  const createMutation = useMutation({
    mutationFn: async (data: CreateMembershipForm) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.createMembership(activeSalonId, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["memberships"] });
      setError("");
      setSuccess("Employé créé avec succès.");
      setCreateDialogOpen(false);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la création de l'employé.");
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: UpdateMembershipForm }) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.updateMembership(activeSalonId, id, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["memberships"] });
      setError("");
      setSuccess("Employé modifié avec succès.");
      setEditDialogOpen(false);
      setEditingMembership(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la modification de l'employé.");
    },
  });

  const createForm = useForm<CreateMembershipForm>({
    resolver: zodResolver(createMembershipSchema),
    defaultValues: { fullName: "", email: "", phone: "", password: "", role: "EMPLOYEE" },
  });

  const updateForm = useForm<UpdateMembershipForm>({
    resolver: zodResolver(updateMembershipSchema),
    defaultValues: { role: "EMPLOYEE", status: "ACTIVE" },
  });

  const openCreate = () => {
    createForm.reset({ fullName: "", email: "", phone: "", password: "", role: "EMPLOYEE" });
    setCreateDialogOpen(true);
  };

  const openEdit = (m: SalonMember) => {
    setEditingMembership(m);
    updateForm.reset({ role: m.role, status: m.status });
    setEditDialogOpen(true);
  };

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  const memberships = data || [];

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
              <h1 className="text-2xl font-bold text-gray-900">Gestion des employés</h1>
              <p className="text-gray-600">
                Ajoutez, modifiez et suivez l'activité de votre équipe.
              </p>
            </div>
            <Button onClick={openCreate}>
              <Plus className="w-4 h-4 mr-2" /> Nouvel employé
            </Button>
          </div>

          {error && <Alert variant="error">{error}</Alert>}
          {success && <Alert variant="success">{success}</Alert>}

          {/* Dialog création */}
          <Dialog
            isOpen={createDialogOpen}
            onClose={() => setCreateDialogOpen(false)}
            title="Nouvel employé"
          >
            <form onSubmit={createForm.handleSubmit((data) => {
              createMutation.mutate(data);
            })} className="space-y-4">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Nom complet</label>
                <Input {...createForm.register("fullName")} placeholder="Ex : Grace Obiang" />
                {createForm.formState.errors.fullName && (
                  <p className="text-sm text-red-600">{createForm.formState.errors.fullName.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">E-mail</label>
                <Input type="email" {...createForm.register("email")} placeholder="employe@salon.com" />
                {createForm.formState.errors.email && (
                  <p className="text-sm text-red-600">{createForm.formState.errors.email.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Téléphone</label>
                <Input {...createForm.register("phone")} placeholder="+241 66 11 00 00" />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Mot de passe</label>
                <Input type="password" {...createForm.register("password")} placeholder="••••••••" />
                {createForm.formState.errors.password && (
                  <p className="text-sm text-red-600">{createForm.formState.errors.password.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Rôle</label>
                <select {...createForm.register("role")} className="input-field">
                  <option value="EMPLOYEE">Employé</option>
                  <option value="MANAGER">Gérant</option>
                </select>
              </div>

              <div className="pt-4 border-t border-gray-200 flex items-center justify-end">
                <Button variant="outline" type="button" onClick={() => setCreateDialogOpen(false)}>
                  Annuler
                </Button>
                <Button
                  variant="brand"
                  type="submit"
                  disabled={createMutation.isPending}
                  leftIcon={<Save className="w-4 h-4 mr-2" />}
                >
                  Créer l'employé
                </Button>
              </div>
            </form>
          </Dialog>

          {/* Dialog modification */}
          <Dialog
            isOpen={editDialogOpen}
            onClose={() => { setEditDialogOpen(false); setEditingMembership(null); }}
            title={editingMembership ? `Modifier — ${editingMembership.fullName}` : "Modifier"}
          >
            <form onSubmit={updateForm.handleSubmit((data) => {
              if (!editingMembership) return;
              updateMutation.mutate({ id: editingMembership.id, data });
            })} className="space-y-4">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Rôle</label>
                <select {...updateForm.register("role")} className="input-field">
                  <option value="EMPLOYEE">Employé</option>
                  <option value="MANAGER">Gérant</option>
                </select>
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Statut</label>
                <select {...updateForm.register("status")} className="input-field">
                  <option value="ACTIVE">Actif</option>
                  <option value="SUSPENDED">Suspendu</option>
                  <option value="REVOKED">Révoqué</option>
                </select>
              </div>

              <div className="pt-4 border-t border-gray-200 flex items-center justify-end">
                <Button variant="outline" type="button" onClick={() => { setEditDialogOpen(false); setEditingMembership(null); }}>
                  Annuler
                </Button>
                <Button
                  variant="brand"
                  type="submit"
                  disabled={updateMutation.isPending}
                  leftIcon={<Save className="w-4 h-4 mr-2" />}
                >
                  Enregistrer
                </Button>
              </div>
            </form>
          </Dialog>

          <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nom</TableHead>
                  <TableHead>E-mail</TableHead>
                  <TableHead>Téléphone</TableHead>
                  <TableHead>Rôle</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead>Depuis</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <tbody>
                {memberships.length === 0 ? (
                  <tr>
                    <TableCell colSpan={7} className="text-center py-8 text-gray-500">
                      Aucun employé dans ce salon.
                    </TableCell>
                  </tr>
                ) : (
                  memberships.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="font-medium">{m.fullName}</TableCell>
                      <TableCell>{m.email}</TableCell>
                      <TableCell>{formatPhone(m.phoneE164) || "-"}</TableCell>
                      <TableCell>
                        <Badge variant="default">{m.role === "MANAGER" ? "Gérant" : "Employé"}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={m.status === "ACTIVE" ? "success" : m.status === "SUSPENDED" ? "warning" : "danger"}>
                          {m.status === "ACTIVE" ? "Actif" : m.status === "SUSPENDED" ? "Suspendu" : "Révoqué"}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatDateFr(m.createdAt)}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEdit(m)}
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
