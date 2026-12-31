import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/services/api";
import { Input } from "@/components/ui/Input";
import { Table, TableHeader, TableRow, TableHead, TableCell } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Search } from "lucide-react";
import { formatPhone, formatDateFr } from "@/utils/format";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/hooks/useAuth";

export function EmployeClients() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [salonId, setSalonId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["employe-clients", salonId, search],
    queryFn: async () => {
      if (!salonId) return [];
      const data = await apiClient.getClients(salonId, { search, page: 1, limit: 50 });
      return data.data;
    },
    enabled: !!apiClient.getAccessToken() && !!salonId,
  });

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  const clients = data || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Clients du salon</h1>
        <p className="text-gray-600">
          Consultez et recherchez les clients de votre salon.
        </p>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200">
          <Input
            label="Rechercher par prénom, nom ou téléphone"
            placeholder="Tapez pour chercher…"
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
            </TableRow>
          </TableHeader>
          <tbody>
            {clients.length === 0 ? (
              <tr>
                <TableCell colSpan={5} className="text-center py-8 text-gray-500">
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
                    <Badge variant="success">Actif</Badge>
                  </TableCell>
                  <TableCell>{formatDateFr(client.createdAt)}</TableCell>
                </TableRow>
              ))
            )}
          </tbody>
        </Table>
      </div>

      {!salonId && (
        <Card>
          <CardContent className="text-center py-8">
            <p className="text-gray-500">Aucun salon sélectionné.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
