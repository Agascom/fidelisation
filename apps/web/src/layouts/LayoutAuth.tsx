import { type ReactNode } from "react";
import { Outlet } from "react-router-dom";
import { Shield, Bell, Smile } from "lucide-react";
import { cn } from "@/utils/cn";

interface LayoutAuthProps {
  children?: ReactNode;
}

export function LayoutAuth({ children }: LayoutAuthProps) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-brand-light">
      <div className="w-full max-w-md p-6">
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-lg bg-brand-dark flex items-center justify-center">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-xl font-bold text-gray-900">FideliSalon</h1>
          </div>
          <p className="text-gray-600 text-sm mb-8">
            Connexion à votre espace FideliSalon
          </p>
          {children}
          <div className="mt-8 pt-6 border-t border-gray-100 text-center">
            <p className="text-sm text-gray-500">
              FideliSalon · Plateforme de fidélité pour salons de coiffure et beauté
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
