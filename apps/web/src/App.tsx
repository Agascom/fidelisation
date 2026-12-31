import { useEffect, useState } from "react";
import { RouterProvider } from "react-router-dom";
import { router } from "./routes";
import { CardApp } from "./App.card";

/**
 * Point d'entrée de l'application FideliSalon.
 *
 * - Si l'URL contient le hash #admin ou une route /admin, /gerant, /employe, /login,
 *   on affiche l'application web avec React Router (Super Admin, Gérant, Employé).
 * - Sinon, on affiche la carte de fidélité client (PWA existante).
 */
export default function App() {
  const [isAdminApp, setIsAdminApp] = useState(() =>
    window.location.hash.startsWith("#admin") ||
    window.location.pathname.startsWith("/admin") ||
    window.location.pathname.startsWith("/gerant") ||
    window.location.pathname.startsWith("/employe") ||
    window.location.pathname.startsWith("/login") ||
    window.location.pathname.startsWith("/c/")
  );

  useEffect(() => {
    const onHashChange = () => {
      setIsAdminApp(
        window.location.hash.startsWith("#admin") ||
        window.location.pathname.startsWith("/admin") ||
        window.location.pathname.startsWith("/gerant") ||
        window.location.pathname.startsWith("/employe") ||
        window.location.pathname.startsWith("/login") ||
        window.location.pathname.startsWith("/c/")
      );
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  if (isAdminApp) {
    return <RouterProvider router={router} />;
  }
  return <CardApp />;
}
