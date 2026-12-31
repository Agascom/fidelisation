import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiError } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Alert } from "@/components/ui/Alert";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Users, Save } from "lucide-react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { formatPhone } from "@/utils/format";
import { useAuth } from "@/hooks/useAuth";

const registerSchema = z.object({
  firstName: z.string().min(1, "Prénom requis"),
  lastName: z.string().min(1, "Nom requis"),
  phone: z.string().min(1, "Téléphone requis"),
  consentService: z.boolean().default(false),
  consentMarketing: z.boolean().default(false),
});

type RegisterForm = z.infer<typeof registerSchema>;

export function EmployeRegisterClient() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [salonId, setSalonId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { firstName: "", lastName: "", phone: "", consentService: false, consentMarketing: false },
  });

  const createMutation = useMutation({
    mutationFn: async (data: RegisterForm) => {
      if (!salonId) throw new Error("Salon non défini");
      return apiClient.createClient(salonId, {
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
        consentService: data.consentService,
        consentMarketing: data.consentMarketing,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["employe-clients"] });
      setError("");
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de l'inscription.");
    },
  });

  const onSubmit = (data: RegisterForm) => {
    createMutation.mutate(data);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Inscrire un client</h1>
        <p className="text-gray-600">
          Créez une nouvelle fiche client dans votre salon.
        </p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <Card className="max-w-2xl">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-brand-dark" />
            <h3 className="text-lg font-bold text-gray-900">Nouveau client</h3>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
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
              <Input
                {...register("phone")}
                placeholder="+241 66 11 00 00"
                inputMode="tel"
              />
              <p className="text-xs text-gray-500">
                Format par défaut : +241 pour le Gabon. Le numéro sera normalisé automatiquement.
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
              <Button
                variant="brand"
                type="submit"
                disabled={!salonId || createMutation.isPending}
              >
                <Save className="w-4 h-4 mr-2" /> Enregistrer le client
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {!salonId && (
        <Alert variant="info">
          Aucun salon sélectionné. Veuillez choisir un salon pour inscrire un client.
        </Alert>
      )}
    </div>
  );
}
