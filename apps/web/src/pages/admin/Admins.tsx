import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/services/api";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Table, TableHeader, TableRow, TableHead, TableCell } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Terminal, Shield, Users } from "lucide-react";

export function AdminAdmins() {
  const { data: me, isLoading } = useQuery({
    queryKey: ["admin-me"],
    queryFn: async () => {
      return apiClient.me();
    },
    enabled: !!apiClient.getAccessToken(),
  });

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  const isSuperAdmin = me?.isSuperAdmin === true;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Gestion des administrateurs</h1>
        <p className="text-gray-600">
          Liste des comptes super administrateurs de la plateforme FideliSalon.
        </p>
      </div>

      {!isSuperAdmin && (
        <Alert variant="error">
          Accès réservé aux super administrateurs.
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-brand-dark" />
            <h3 className="text-lg font-bold text-gray-900">Compte actuel</h3>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-full bg-brand-light flex items-center justify-center text-brand-dark font-semibold text-lg">
                {me?.firstName?.[0] || me?.email?.[0] || "U"}.toUpperCase()
              </div>
              <div>
                <p className="font-medium text-gray-900">
                  {me?.firstName} {me?.lastName || ""}
                </p>
                <p className="text-sm text-gray-500">{me?.email}</p>
                <p className="text-xs text-gray-400">
                  {isSuperAdmin ? "Rôle : Super Administrateur" : "Rôle : Utilisateur"}
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Terminal className="w-5 h-5 text-brand-dark" />
            <h3 className="text-lg font-bold text-gray-900">Gestion en ligne de commande</h3>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              La création, la modification et la désactivation des comptes super administrateurs
              s'effectuent en ligne de commande depuis le serveur API.
            </p>
            <div className="bg-gray-900 text-gray-100 p-4 rounded-lg text-sm font-mono overflow-x-auto">
              {`# Créer ou réinitialiser un super administrateur\npnpm superadmin\n\n# Version non interactive\npnpm superadmin -- --email admin@exemple.ga --password "MotDePasseLong" --name "Administrateur"\n\n# Depuis le dossier de l'application (SSH Hostinger)\nnode dist/scripts/superadmin.js`}
            </div>
            <Button variant="outline" leftIcon={<Users className="w-4 h-4 mr-2" />}>
              Documentation super admin
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-brand-dark" />
            <h3 className="text-lg font-bold text-gray-900">Membres du personnel par salon</h3>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-gray-600">
            Pour gérer les gérants et employés de chaque salon, utilisez l'onglet « Employés »
            depuis l'espace gérant de chaque salon.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
