import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/services/api";
import { Card, CardContent } from "@/components/ui/Card";
import { Table, TableHeader, TableRow, TableHead, TableCell } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Calendar, Filter, Receipt, Gift, CreditCard } from "lucide-react";
import { formatCurrencyXaf, formatDateFr } from "@/utils/format";
import { useSalon } from "@/hooks/useAuth";

interface VisitRow {
  id: string;
  clientId: string;
  clientFirstName?: string;
  clientLastName?: string;
  serviceId?: string;
  serviceName?: string;
  employeeId?: string;
  employeeName?: string;
  amountXaf?: number | null;
  originalAmountXaf?: number | null;
  discountXaf?: number | null;
  paymentMethod?: string;
  visitedAt: string;
  status: "VALIDATED" | "CANCELLED";
  stampsAwarded?: number;
  pointsAwarded?: number;
  rewardEarned?: boolean | number | null;
  passId?: string | null;
  isPassConsumption?: boolean;
  isGifted?: boolean;
}

const PAYMENT_LABELS: Record<string, string> = {
  ESPECES: "Espèces",
  CARTE: "Carte",
  MOBILE: "Mobile",
  AUTRE: "Autre",
};

export function GerantVentes() {
  const { activeSalonId } = useSalon();
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["visits", activeSalonId, dateFrom, dateTo],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      const params: { page: number; limit: number; status?: string } = { page: 1, limit: 200 };
      if (statusFilter) params.status = statusFilter;
      const data = await apiClient.getVisits(activeSalonId, params);
      return data.data;
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  const allVisits = (data || []) as VisitRow[];

  // Filtrage côté client
  let visits = allVisits;
  if (dateFrom) {
    visits = visits.filter((v) => v.visitedAt >= dateFrom);
  }
  if (dateTo) {
    visits = visits.filter((v) => v.visitedAt <= dateTo + "T23:59:59Z");
  }
  if (employeeFilter) {
    visits = visits.filter((v) => v.employeeId === employeeFilter);
  }

  // Distinction des types
  const paidVisits = visits.filter((v) => !v.isPassConsumption && !v.isGifted && v.status === "VALIDATED");
  const giftedVisits = visits.filter((v) => v.isGifted && v.status === "VALIDATED");
  const passVisits = visits.filter((v) => v.isPassConsumption && v.status === "VALIDATED");
  const cancelledVisits = visits.filter((v) => v.status === "CANCELLED");

  // Totaux
  const totalRevenue = paidVisits.reduce((sum, v) => sum + (v.amountXaf ?? 0), 0);
  const totalDiscount = paidVisits.reduce((sum, v) => sum + (v.discountXaf ?? 0), 0);
  const totalGifted = giftedVisits.length;
  const totalPassConsumed = passVisits.length;

  // Employés distincts pour le filtre
  const employees = Array.from(
    new Map(allVisits.filter((v) => v.employeeId).map((v) => [v.employeeId!, v.employeeName || ""])).entries()
  );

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
            <h1 className="text-2xl font-bold text-gray-900">Historique des ventes</h1>
            <p className="text-gray-600">
              Prestations réalisées, montants encaissés et consommations sur forfait.
            </p>
          </div>

          {/* Totaux */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-green-100 rounded-lg">
                  <Receipt className="w-5 h-5 text-green-600" />
                </div>
                <div>
                  <p className="text-sm text-gray-500">Encaissé</p>
                  <p className="text-lg font-bold text-gray-900">{formatCurrencyXaf(totalRevenue)}</p>
                </div>
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-100 rounded-lg">
                  <Receipt className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <p className="text-sm text-gray-500">Prestations payées</p>
                  <p className="text-lg font-bold text-gray-900">{paidVisits.length}</p>
                </div>
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-purple-100 rounded-lg">
                  <Gift className="w-5 h-5 text-purple-600" />
                </div>
                <div>
                  <p className="text-sm text-gray-500">Offertes</p>
                  <p className="text-lg font-bold text-gray-900">{totalGifted}</p>
                </div>
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-amber-100 rounded-lg">
                  <CreditCard className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                  <p className="text-sm text-gray-500">Sur forfait</p>
                  <p className="text-lg font-bold text-gray-900">{totalPassConsumed}</p>
                </div>
              </div>
            </Card>
          </div>

          {/* Filtres */}
          <Card className="p-4">
            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-500">Du</label>
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-auto"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-500">Au</label>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-auto"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-500">Employé</label>
                <select
                  value={employeeFilter}
                  onChange={(e) => setEmployeeFilter(e.target.value)}
                  className="input-field w-auto"
                >
                  <option value="">Tous</option>
                  {employees.map(([id, name]) => (
                    <option key={id} value={id}>{name || id.slice(0, 8)}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-500">Statut</label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="input-field w-auto"
                >
                  <option value="">Tous</option>
                  <option value="VALIDATED">Validées</option>
                  <option value="CANCELLED">Annulées</option>
                </select>
              </div>
              {(dateFrom || dateTo || employeeFilter || statusFilter) && (
                <button
                  type="button"
                  onClick={() => { setDateFrom(""); setDateTo(""); setEmployeeFilter(""); setStatusFilter(""); }}
                  className="text-sm text-brand-dark hover:underline"
                >
                  Réinitialiser
                </button>
              )}
            </div>
          </Card>

          {/* Tableau */}
          <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead>Prestation</TableHead>
                  <TableHead>Employé</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Montant (XAF)</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead>Statut</TableHead>
                </TableRow>
              </TableHeader>
              <tbody>
                {visits.length === 0 ? (
                  <tr>
                    <TableCell colSpan={8} className="text-center py-8 text-gray-500">
                      Aucune visite enregistrée pour cette période.
                    </TableCell>
                  </tr>
                ) : (
                  visits.map((v) => {
                    const isPass = v.isPassConsumption;
                    const isGift = v.isGifted;
                    const typeBadge = isPass
                      ? { label: "Forfait", variant: "warning" as const }
                      : isGift
                        ? { label: "Offert", variant: "info" as const }
                        : { label: "Payé", variant: "success" as const };

                    return (
                      <TableRow key={v.id}>
                        <TableCell>{formatDateFr(v.visitedAt)}</TableCell>
                        <TableCell className="font-medium">
                          {v.clientFirstName} {v.clientLastName}
                        </TableCell>
                        <TableCell>{v.serviceName || "—"}</TableCell>
                        <TableCell>{v.employeeName || "—"}</TableCell>
                        <TableCell>
                          <Badge variant={typeBadge.variant}>{typeBadge.label}</Badge>
                        </TableCell>
                        <TableCell>
                          {isPass ? (
                            <span className="text-amber-600 font-medium">Forfait</span>
                          ) : isGift ? (
                            <span className="text-blue-600 font-medium">Offert</span>
                          ) : (
                            <span className="font-medium">{formatCurrencyXaf(v.amountXaf ?? 0)}</span>
                          )}
                          {v.discountXaf != null && v.discountXaf > 0 && (
                            <span className="text-xs text-gray-400 ml-1">
                              (-{formatCurrencyXaf(v.discountXaf)})
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          {v.paymentMethod ? (
                            <span className="text-sm text-gray-600">
                              {PAYMENT_LABELS[v.paymentMethod] || v.paymentMethod}
                            </span>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={v.status === "VALIDATED" ? "success" : "danger"}>
                            {v.status === "VALIDATED" ? "Validée" : "Annulée"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </tbody>
            </Table>
          </div>

          {totalDiscount > 0 && (
            <p className="text-sm text-gray-500 text-right">
              Réductions totales : {formatCurrencyXaf(totalDiscount)}
            </p>
          )}
        </>
      )}
    </div>
  );
}
