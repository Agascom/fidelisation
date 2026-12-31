import React from "react";
import { createBrowserRouter } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";

// Layouts
import { LayoutAuth } from "@/layouts/LayoutAuth";
import { LayoutSuperAdmin } from "@/layouts/LayoutSuperAdmin";
import { LayoutGerant } from "@/layouts/LayoutGerant";
import { LayoutEmploye } from "@/layouts/LayoutEmploye";

// Pages
import { LoginPage } from "@/pages/auth/Login";
import { AdminDashboard } from "@/pages/admin/Dashboard";
import { AdminSalons } from "@/pages/admin/Salons";
import { AdminSubscriptions } from "@/pages/admin/Subscriptions";
import { AdminAdmins } from "@/pages/admin/Admins";
import { AdminLogs } from "@/pages/admin/Logs";

import { GerantDashboard } from "@/pages/gerant/Dashboard";
import { GerantClients } from "@/pages/gerant/Clients";
import { GerantCaisse } from "@/pages/gerant/Caisse";
import { GerantLoyaltyCard } from "@/pages/gerant/LoyaltyCard";
import { GerantPasses } from "@/pages/gerant/Passes";
import { GerantForfaitClients } from "@/pages/gerant/ForfaitClients";
import { GerantPrestations } from "@/pages/gerant/Prestations";
import { GerantAgenda } from "@/pages/gerant/Agenda";
import { GerantEmployes } from "@/pages/gerant/Employes";
import { GerantVentes } from "@/pages/gerant/Ventes";
import { GerantParametres } from "@/pages/gerant/Parametres";

import { EmployeDashboard } from "@/pages/employe/Dashboard";
import { EmployeClients } from "@/pages/employe/Clients";
import { EmployeRegisterClient } from "@/pages/employe/RegisterClient";
import { EmployeScanQR } from "@/pages/employe/ScanQR";
import { EmployeAddStamp } from "@/pages/employe/AddStamp";
import { EmployeAppointments } from "@/pages/employe/Appointments";
import { CarteClientPage } from "@/pages/public/CarteClient";

export const router = createBrowserRouter([
  {
    path: "/c/:token",
    element: React.createElement(CarteClientPage),
  },
  {
    path: "/",
    element: React.createElement(LayoutAuth),
    children: [
      {
        index: true,
        element: React.createElement(LoginPage),
      },
      {
        path: "login",
        element: React.createElement(LoginPage),
      },
    ],
  },
  {
    path: "/admin",
    element: React.createElement(LayoutSuperAdmin),
    children: [
      { index: true, element: React.createElement(AdminDashboard) },
      { path: "salons", element: React.createElement(AdminSalons) },
      { path: "subscriptions", element: React.createElement(AdminSubscriptions) },
      { path: "admins", element: React.createElement(AdminAdmins) },
      { path: "logs", element: React.createElement(AdminLogs) },
    ],
  },
  {
    path: "/gerant",
    element: React.createElement(LayoutGerant),
    children: [
      { index: true, element: React.createElement(GerantDashboard) },
      { path: "clients", element: React.createElement(GerantClients) },
      { path: "caisse", element: React.createElement(GerantCaisse) },
      { path: "cartes", element: React.createElement(GerantLoyaltyCard) },
      { path: "forfaits", element: React.createElement(GerantPasses) },
      { path: "forfaits-clients", element: React.createElement(GerantForfaitClients) },
      { path: "prestations", element: React.createElement(GerantPrestations) },
      { path: "agenda", element: React.createElement(GerantAgenda) },
      { path: "employes", element: React.createElement(GerantEmployes) },
      { path: "ventes", element: React.createElement(GerantVentes) },
      { path: "parametres", element: React.createElement(GerantParametres) },
    ],
  },
  {
    path: "/employe",
    element: React.createElement(LayoutEmploye),
    children: [
      { index: true, element: React.createElement(EmployeDashboard) },
      { path: "clients", element: React.createElement(EmployeClients) },
      { path: "clients/inscrire", element: React.createElement(EmployeRegisterClient) },
      { path: "clients/rechercher", element: React.createElement(EmployeClients) },
      { path: "scan", element: React.createElement(EmployeScanQR) },
      { path: "tampon", element: React.createElement(EmployeAddStamp) },
      { path: "agenda", element: React.createElement(EmployeAppointments) },
    ],
  },
]);

export function RouterWithAuth() {
  return (
    <AuthProvider>
      <React.Suspense fallback={null} />
    </AuthProvider>
  );
}
