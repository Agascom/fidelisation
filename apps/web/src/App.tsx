import { useEffect } from "react";
import { RouterProvider } from "react-router-dom";
import { router } from "./routes";

/**
 * Point d'entrée de l'application FideliSalon.
 *
 * Toutes les pages sont servies par React Router :
 * - `/` et `/login` : écran de connexion ;
 * - `/admin`, `/gerant`, `/employe` : consoles par rôle ;
 * - `/c/:token` : carte client publique.
 * Les anciens liens `#admin` sont redirigés vers `/admin`.
 */
export default function App() {
  useEffect(() => {
    if (window.location.hash.startsWith("#admin")) {
      window.history.replaceState(null, "", "/admin");
    }
  }, []);

  return <RouterProvider router={router} />;
}
