import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiError } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Save, Palette, Image, QrCode, Plus, CreditCard } from "lucide-react";
import { useSalon } from "@/hooks/useAuth";
import { QRCodeDisplay } from "@/components/ui/QRCodeDisplay";

interface LoyaltyProgram {
  id: string;
  name: string;
  type: "STAMPS" | "POINTS";
  stampsTarget?: number | null;
  rewardPointsThreshold?: number | null;
  rewardLabel?: string | null;
  isActive: boolean;
}

export function GerantLoyaltyCard() {
  const { activeSalonId } = useSalon();
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [stampsTarget, setStampsTarget] = useState(10);
  const [rewardLabel, setRewardLabel] = useState("Une coupe offerte");
  const [primaryColor, setPrimaryColor] = useState("#102A43");
  const [programName, setProgramName] = useState("Carte de fidélité");
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);

  // Charger les programmes existants
  const { data: programsData, isLoading } = useQuery({
    queryKey: ["loyalty-programs", activeSalonId],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.request<{ programs: LoyaltyProgram[] }>(
        `/api/v1/salons/${activeSalonId}/programs`
      );
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  // Sélectionner le premier programme actif par défaut
  useEffect(() => {
    const programs = programsData?.programs || [];
    const activeProgram = programs.find((p) => p.isActive) || programs[0];
    if (activeProgram) {
      setSelectedProgramId(activeProgram.id);
      setProgramName(activeProgram.name);
      if (activeProgram.type === "STAMPS" && activeProgram.stampsTarget) {
        setStampsTarget(activeProgram.stampsTarget);
      }
      if (activeProgram.rewardLabel) {
        setRewardLabel(activeProgram.rewardLabel);
      }
    }
  }, [programsData]);

  // Créer ou mettre à jour le programme
  const updateProgramMutation = useMutation({
    mutationFn: async (data: { name: string; stampsTarget: number; rewardLabel: string }) => {
      if (!activeSalonId) throw new Error("Salon non défini");
      if (selectedProgramId) {
        return apiClient.request(`/api/v1/salons/${activeSalonId}/programs/${selectedProgramId}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: data.name,
            stampsTarget: data.stampsTarget,
            rewardLabel: data.rewardLabel,
          }),
        });
      } else {
        return apiClient.request(`/api/v1/salons/${activeSalonId}/programs`, {
          method: "POST",
          body: JSON.stringify({
            name: data.name,
            type: "STAMPS",
            stampsTarget: data.stampsTarget,
            rewardLabel: data.rewardLabel,
            isActive: true,
          }),
        });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["loyalty-programs"] });
      setError("");
      setSuccess("Programme de fidélité enregistré avec succès !");
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la mise à jour du programme.");
    },
  });

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  const programs = programsData?.programs || [];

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
            <h1 className="text-2xl font-bold text-gray-900">Cartes de fidélité</h1>
            <p className="text-gray-600">
              Configurez le programme de fidélité de votre salon (tampons, récompenses, couleurs).
            </p>
          </div>

          {error && <Alert variant="error">{error}</Alert>}
          {success && <Alert variant="success">{success}</Alert>}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Configuration */}
            <div className="lg:col-span-2">
              <Card>
                <CardHeader>
                  <div>
                    <p className="text-xs text-gray-500 uppercase">Configuration</p>
                    <h3 className="text-lg font-bold text-gray-900">Programme de fidélité</h3>
                  </div>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Liste des programmes existants */}
                  {programs.length > 0 && (
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-700">Programme actif</label>
                      <div className="space-y-2">
                        {programs.map((program) => (
                          <button
                            key={program.id}
                            type="button"
                            onClick={() => {
                              setSelectedProgramId(program.id);
                              setProgramName(program.name);
                              if (program.stampsTarget) setStampsTarget(program.stampsTarget);
                              if (program.rewardLabel) setRewardLabel(program.rewardLabel);
                            }}
                            className={`w-full text-left p-3 rounded-lg border transition-colors ${
                              selectedProgramId === program.id
                                ? "border-brand-dark bg-brand-light"
                                : "border-gray-200 hover:bg-gray-50"
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-gray-900">{program.name}</span>
                              <Badge variant={program.isActive ? "success" : "default"}>
                                {program.isActive ? "Actif" : "Inactif"}
                              </Badge>
                            </div>
                            <p className="text-xs text-gray-500 mt-1">
                              {program.type === "STAMPS"
                                ? `${program.stampsTarget} tampons`
                                : `${program.rewardPointsThreshold} points`}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-700">Nom du programme</label>
                      <Input
                        value={programName}
                        onChange={(e) => setProgramName(e.target.value)}
                        placeholder="Ex : Carte Élégance"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-700">Nombre de tampons requis</label>
                      <Input
                        type="number"
                        min="1"
                        value={stampsTarget}
                        onChange={(e) => setStampsTarget(Number(e.target.value))}
                      />
                      <p className="text-xs text-gray-500">
                        Le client reçoit une récompense après ce nombre de visites.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-700">Récompense offerte</label>
                      <Input
                        value={rewardLabel}
                        onChange={(e) => setRewardLabel(e.target.value)}
                        placeholder="Ex : Une coupe offerte"
                      />
                      <p className="text-xs text-gray-500">
                        Libellé de la récompense affichée sur la carte du client.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-700">Couleur principale</label>
                      <div className="flex items-center gap-3">
                        <input
                          type="color"
                          value={primaryColor}
                          onChange={(e) => setPrimaryColor(e.target.value)}
                          className="w-12 h-10 rounded-md border-0 cursor-pointer"
                        />
                        <span className="text-sm text-gray-600">{primaryColor}</span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-gray-200 flex items-center justify-between">
                    <Button
                      variant="brand"
                      onClick={() =>
                        updateProgramMutation.mutate({
                          name: programName,
                          stampsTarget,
                          rewardLabel,
                        })
                      }
                      disabled={!activeSalonId || updateProgramMutation.isPending}
                      leftIcon={<Save className="w-4 h-4 mr-2" />}
                    >
                      {updateProgramMutation.isPending
                        ? "Enregistrement…"
                        : selectedProgramId
                          ? "Mettre à jour"
                          : "Créer le programme"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Aperçu */}
            <div className="lg:col-span-1">
              <Card>
                <CardHeader>
                  <div>
                    <p className="text-xs text-gray-500 uppercase">Aperçu</p>
                    <h3 className="text-lg font-bold text-gray-900">Votre carte</h3>
                  </div>
                </CardHeader>
                <CardContent>
                  <div
                    className="p-6 rounded-xl text-center relative overflow-hidden"
                    style={{
                      background: `linear-gradient(135deg, ${primaryColor}15, ${primaryColor}05)`,
                      border: `2px solid ${primaryColor}30`,
                    }}
                  >
                    <div
                      className="absolute top-0 left-0 right-0 h-4"
                      style={{ backgroundColor: primaryColor }}
                    />
                    <div className="flex items-center justify-center gap-4 mb-6 mt-2">
                      <div
                        className="w-16 h-16 rounded-full flex items-center justify-center"
                        style={{ backgroundColor: `${primaryColor}20` }}
                      >
                        <Image className="w-8 h-8" style={{ color: primaryColor }} />
                      </div>
                      <span className="text-sm font-medium text-gray-700">{programName}</span>
                    </div>
                    <div className="text-xl font-bold text-gray-900 mb-2">
                      {rewardLabel}
                    </div>
                    <div className="flex items-center justify-center gap-1 mb-6 flex-wrap">
                      {Array.from({ length: Math.min(stampsTarget, 12) }).map((_, i) => (
                        <div
                          key={i}
                          className="w-6 h-6 rounded-full border-2"
                          style={{ borderColor: primaryColor, backgroundColor: `${primaryColor}10` }}
                        />
                      ))}
                      {stampsTarget > 12 && (
                        <span className="text-xs text-gray-500 ml-1">+{stampsTarget - 12}</span>
                      )}
                    </div>
                    <div className="text-xs text-gray-500">
                      Présentez cette carte en caisse pour cumuler vos tampons.
                    </div>
                  </div>

                  {/* QR Code d'exemple */}
                  <div className="pt-4 border-t border-gray-200 flex flex-col items-center">
                    <p className="text-xs text-gray-500 mb-3">Exemple de QR code de carte</p>
                    <QRCodeDisplay token="EXEMPLE123" size={120} />
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
