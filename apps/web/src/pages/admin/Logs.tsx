import { useState, useEffect } from "react";
import { apiClient } from "@/services/api";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Table, TableHeader, TableRow, TableHead, TableCell } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { formatDateFr } from "@/utils/format";
import { FileText, Search, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

interface AuditLog {
  id: string;
  userEmail?: string | null;
  action: string;
  severity: "INFO" | "WARN" | "SECURITY";
  details?: string | null;
  createdAt: string;
}

export function AdminLogs() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function loadLogs() {
      setIsLoading(true);
      setError("");
      try {
        const res = await fetch(`${apiClient.getBaseUrl()}/api/v1/admin/audit-logs`, {
          headers: {
            Authorization: `Bearer ${apiClient.getAccessToken()}`,
            Accept: "application/json",
          },
        });
        if (!res.ok) {
          if (res.status === 404) {
            setLogs([]);
            setIsLoading(false);
            return;
          }
          throw new Error(`Erreur HTTP ${res.status}`);
        }
        const data = (await res.json()) as AuditLog[];
        if (!cancelled) setLogs(data);
      } catch (err: unknown) {
        if (!cancelled) {
          setLogs([]);
          setError(
            err instanceof Error
              ? err.message
              : "Impossible de charger les journaux d'audit."
          );
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    loadLogs();
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredLogs = logs.filter(
    (log) =>
      !search ||
      log.action.toLowerCase().includes(search.toLowerCase()) ||
      (log.userEmail && log.userEmail.toLowerCase().includes(search.toLowerCase()))
  );

  const severityColors: Record<string, string> = {
    INFO: "bg-blue-100 text-blue-800",
    WARN: "bg-amber-100 text-amber-800",
    SECURITY: "bg-red-100 text-red-800",
  };

  const severityLabels: Record<string, string> = {
    INFO: "Information",
    WARN: "Avertissement",
    SECURITY: "Sécurité",
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Journaux d'administration</h1>
          <p className="text-gray-600">
            Historique des actions administratives, connexions et suspensions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              window.location.reload();
            }}
            leftIcon={<RefreshCw className="w-4 h-4" />}
          >
            Actualiser
          </Button>
        </div>
      </div>

      {error && (
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <FileText className="w-5 h-5 text-amber-600" />
              <div>
                <p className="text-sm font-medium text-gray-900">
                  Journaux d'audit non disponibles via l'API
                </p>
                <p className="text-xs text-gray-500">
                  L'endpoint des journaux d'administration n'est pas encore exposé.
                  Consultez la table `audit_logs` directement dans la base de données Neon.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {!error && (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-gray-200">
            <Input
              label="Rechercher dans les journaux"
              placeholder="Action, utilisateur…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="w-4 h-4" />}
            />
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Utilisateur</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Sévérité</TableHead>
                <TableHead>Détails</TableHead>
              </TableRow>
            </TableHeader>
            <tbody>
              {isLoading ? (
                <tr>
                  <TableCell colSpan={5} className="text-center py-8 text-gray-500">
                    Chargement…
                  </TableCell>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <TableCell colSpan={5} className="text-center py-8 text-gray-500">
                    Aucun journal trouvé.
                  </TableCell>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell>{formatDateFr(log.createdAt)}</TableCell>
                    <TableCell className="font-medium">
                      {log.userEmail || "Système"}
                    </TableCell>
                    <TableCell>{log.action}</TableCell>
                    <TableCell>
                      <Badge variant="default" className={severityColors[log.severity]}>
                        {severityLabels[log.severity]}
                      </Badge>
                    </TableCell>
                    <TableCell>{log.details || "-"}</TableCell>
                  </TableRow>
                ))
              )}
            </tbody>
          </Table>
        </div>
      )}
    </div>
  );
}
