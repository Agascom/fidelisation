import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useAuth } from "@/hooks/useAuth";
import { apiClient } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Alert } from "@/components/ui/Alert";
import { Card, CardHeader, CardContent, CardFooter } from "@/components/ui/Card";
import { Lock, ShieldCheck } from "lucide-react";

const loginSchema = z.object({
  identifier: z.string().min(1, "E-mail ou téléphone requis"),
  password: z.string().min(1, "Mot de passe requis"),
});

type LoginForm = z.infer<typeof loginSchema>;

const setupSchema = z.object({
  fullName: z.string().min(3, "Nom complet requis"),
  email: z.email("Adresse e-mail invalide"),
  password: z.string().min(10, "Le mot de passe doit contenir au moins 10 caractères"),
});

type SetupForm = z.infer<typeof setupSchema>;

interface AuthResponse {
  user: { isSuperAdmin?: boolean; memberships?: Array<{ role: string }> };
  tokens: { accessToken: string; refreshToken: string };
}

function homeForUser(user: AuthResponse["user"]): string {
  if (user.isSuperAdmin) return "/admin";
  const role = user.memberships?.[0]?.role;
  if (role === "MANAGER") return "/gerant";
  if (role === "EMPLOYEE") return "/employe";
  return "/";
}

export function LoginPage({ onSuccess }: { onSuccess?: () => void }) {
  const navigate = useNavigate();
  const { login, isLoading } = useAuth();
  const [error, setError] = useState("");
  const [needsSetup, setNeedsSetup] = useState(false);

  useEffect(() => {
    let active = true;
    apiClient
      .request<{ needsSetup: boolean }>("/api/v1/auth/setup-status")
      .then((status) => {
        if (active) setNeedsSetup(Boolean(status.needsSetup));
      })
      .catch(() => {
        // L'API n'est pas encore joignable : conserver le formulaire de connexion.
      });
    return () => {
      active = false;
    };
  }, []);

  const loginForm = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: "", password: "" },
  });

  const setupForm = useForm<SetupForm>({
    resolver: zodResolver(setupSchema),
    defaultValues: { fullName: "", email: "", password: "" },
  });

  const onSubmitLogin = async (data: LoginForm) => {
    setError("");
    try {
      await login(data);
      onSuccess?.();
      const user = apiClient.getUser();
      navigate(user ? homeForUser(user) : "/", { replace: true });
    } catch (err: unknown) {
      if (err instanceof Error && err.message === "SESSION_EXPIRED") {
        setError("Session expirée. Veuillez vous reconnecter.");
      } else {
        setError("Identifiants ou mot de passe incorrect.");
      }
    }
  };

  const onSubmitSetup = async (data: SetupForm) => {
    setError("");
    try {
      const result = await apiClient.setupFirstSuperAdmin(data);
      setNeedsSetup(false);
      onSuccess?.();
      navigate(homeForUser(result.user), { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Impossible de créer le compte super administrateur.");
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <Card className="w-full max-w-md shadow-xl">
        <CardHeader>
          <div className="flex items-center gap-2 mb-4">
            <div className="w-8 h-8 rounded-lg bg-brand-dark flex items-center justify-center">
              {needsSetup ? <ShieldCheck className="w-5 h-5 text-white" /> : <Lock className="w-5 h-5 text-white" />}
            </div>
            <h2 className="text-xl font-bold text-gray-900">
              {needsSetup ? "Première installation" : "Connexion FideliSalon"}
            </h2>
          </div>
          <p className="text-sm text-gray-600">
            {needsSetup
              ? "Créez le compte super administrateur pour initialiser la plateforme."
              : "Connectez-vous à votre compte pour accéder à votre espace."}
          </p>
        </CardHeader>
        <CardContent>
          {error && <Alert variant="error">{error}</Alert>}
          {needsSetup ? (
            <form id="setup-form" onSubmit={setupForm.handleSubmit(onSubmitSetup)} className="space-y-4">
              <div className="space-y-2">
                <Input
                  label="Nom complet"
                  placeholder="Nom Prénom"
                  {...setupForm.register("fullName")}
                />
                {setupForm.formState.errors.fullName && (
                  <p className="text-sm text-red-600">{setupForm.formState.errors.fullName.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Input
                  type="email"
                  label="Adresse e-mail"
                  placeholder="admin@salon.com"
                  {...setupForm.register("email")}
                />
                {setupForm.formState.errors.email && (
                  <p className="text-sm text-red-600">{setupForm.formState.errors.email.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Input
                  type="password"
                  label="Mot de passe"
                  placeholder="Au moins 10 caractères"
                  {...setupForm.register("password")}
                />
                {setupForm.formState.errors.password && (
                  <p className="text-sm text-red-600">{setupForm.formState.errors.password.message}</p>
                )}
              </div>
            </form>
          ) : (
            <form id="login-form" onSubmit={loginForm.handleSubmit(onSubmitLogin)} className="space-y-4">
              <div className="space-y-2">
                <Input
                  label="E-mail ou téléphone"
                  placeholder="gerant@salon.com ou +241 66 11 00 01"
                  {...loginForm.register("identifier")}
                  inputMode="text"
                />
                {loginForm.formState.errors.identifier && (
                  <p className="text-sm text-red-600">{loginForm.formState.errors.identifier.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Input
                  type="password"
                  label="Mot de passe"
                  placeholder="••••••••"
                  {...loginForm.register("password")}
                />
                {loginForm.formState.errors.password && (
                  <p className="text-sm text-red-600">{loginForm.formState.errors.password.message}</p>
                )}
              </div>
            </form>
          )}
        </CardContent>
        <CardFooter>
          <Button
            type="submit"
            form={needsSetup ? "setup-form" : "login-form"}
            disabled={isLoading || setupForm.formState.isSubmitting}
            className="w-full"
          >
            {needsSetup ? "Créer le super administrateur" : isLoading ? "Connexion…" : "Se connecter"}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
