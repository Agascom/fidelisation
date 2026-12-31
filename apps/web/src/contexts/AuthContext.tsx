import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { apiClient } from "@/services/api";
import type { AuthTokens, User, Membership } from "@/types";

interface AuthContextType {
  user: User | null;
  tokens: AuthTokens | null;
  memberships: Membership[];
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: { identifier: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  refresh: () => Promise<void>;
}

interface SalonContextType {
  activeSalonId: string | null;
  setActiveSalonId: (salonId: string | null) => void;
  availableSalons: Membership[];
}

const AuthContext = createContext<AuthContextType | null>(null);
const SalonContext = createContext<SalonContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(apiClient.getUser());
  const [tokens, setTokens] = useState<AuthTokens | null>(apiClient.getAccessToken()
    ? { accessToken: apiClient.getAccessToken()!, refreshToken: "" }
    : null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeSalonId, setActiveSalonIdState] = useState<string | null>(null);

  // Restaurer le salon actif depuis le localStorage
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("fideli.activeSalonId");
      if (saved) setActiveSalonIdState(saved);
    } catch {
      // Ignorer
    }
  }, []);

  useEffect(() => {
    apiClient.setOnTokenChange((newTokens: AuthTokens | null) => {
      setTokens(newTokens ?? null);
    });

    const initAuth = async () => {
      try {
        if (apiClient.getAccessToken()) {
          const currentUser = await apiClient.me();
          setUser(currentUser);
          // Les memberships sont inclus dans la réponse /me
          const userMemberships = (currentUser as unknown as { memberships?: Membership[] }).memberships || [];
          setMemberships(userMemberships);

          // Si aucun salon actif n'est défini, prendre le premier disponible
          if (!activeSalonId && userMemberships.length > 0) {
            const firstActive = userMemberships.find((m) => m.status === "ACTIVE");
            const firstSalon = firstActive || userMemberships[0];
            setActiveSalonIdState(firstSalon.salonId);
            try {
              window.localStorage.setItem("fideli.activeSalonId", firstSalon.salonId);
            } catch {
              // Ignorer
            }
          }
        }
      } catch {
        apiClient.signOut();
        setUser(null);
        setTokens(null);
        setMemberships([]);
      } finally {
        setIsLoading(false);
      }
    };

    initAuth();
  }, []);

  const login = async (credentials: { identifier: string; password: string }) => {
    const data = await apiClient.login(credentials);
    setUser(data.user);
    setTokens(data.tokens);
    const userMemberships = (data.user as unknown as { memberships?: Membership[] }).memberships || [];
    setMemberships(userMemberships);
    if (userMemberships.length > 0 && !activeSalonId) {
      const firstActive = userMemberships.find((m) => m.status === "ACTIVE");
      const firstSalon = firstActive || userMemberships[0];
      setActiveSalonIdState(firstSalon.salonId);
      try {
        window.localStorage.setItem("fideli.activeSalonId", firstSalon.salonId);
      } catch {
        // Ignorer
      }
    }
  };

  const logout = async () => {
    await apiClient.logout();
    setUser(null);
    setTokens(null);
    setMemberships([]);
    setActiveSalonIdState(null);
    try {
      window.localStorage.removeItem("fideli.activeSalonId");
    } catch {
      // Ignorer
    }
  };

  const logoutAll = async () => {
    await apiClient.logoutAll();
    setUser(null);
    setTokens(null);
    setMemberships([]);
    setActiveSalonIdState(null);
    try {
      window.localStorage.removeItem("fideli.activeSalonId");
    } catch {
      // Ignorer
    }
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    await apiClient.changePassword(currentPassword, newPassword);
  };

  const refresh = async () => {
    await apiClient.refreshAccess();
  };

  return (
    <AuthContext.Provider value={{
      user,
      tokens,
      memberships,
      isAuthenticated: !!apiClient.getAccessToken(),
      isLoading,
      login,
      logout,
      logoutAll,
      changePassword,
      refresh,
    }}>
      <SalonContext.Provider value={{
        activeSalonId,
        setActiveSalonId: (salonId: string | null) => {
          setActiveSalonIdState(salonId);
          try {
            if (salonId) {
              window.localStorage.setItem("fideli.activeSalonId", salonId);
            } else {
              window.localStorage.removeItem("fideli.activeSalonId");
            }
          } catch {
            // Ignorer
          }
        },
        availableSalons: memberships,
      }}>
        {children}
      </SalonContext.Provider>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth doit être utilisé à l'intérieur d'un AuthProvider.");
  }
  return context;
}

export function useSalon() {
  const context = useContext(SalonContext);
  if (!context) {
    throw new Error("useSalon doit être utilisé à l'intérieur d'un SalonProvider.");
  }
  return context;
}
