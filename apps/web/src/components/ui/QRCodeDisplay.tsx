import { useState } from "react";
import { apiClient } from "@/services/api";
import { QrCode, Loader2, AlertCircle } from "lucide-react";
import { cn } from "@/utils/cn";

interface QRCodeDisplayProps {
  token: string;
  size?: number;
  className?: string;
  alt?: string;
}

export function QRCodeDisplay({ token, size = 180, className, alt = "QR code de la carte" }: QRCodeDisplayProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Construire l'URL du QR code depuis l'API
  const qrUrl = `${apiClient.getBaseUrl()}/api/v1/cards/${encodeURIComponent(token)}/qr`;

  const handleLoad = () => {
    setIsLoading(false);
  };

  const handleError = () => {
    setIsLoading(false);
    setError("Impossible de charger le QR code.");
  };

  if (error) {
    return (
      <div className={cn("flex flex-col items-center justify-center gap-2 p-4 bg-gray-50 rounded-lg", className)}>
        <AlertCircle className="w-8 h-8 text-amber-500" />
        <p className="text-xs text-gray-500 text-center">{error}</p>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col items-center gap-2", className)}>
      <div className="relative bg-white p-3 rounded-lg border border-gray-200 shadow-sm">
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/80 rounded-lg">
            <Loader2 className="w-6 h-6 animate-spin text-brand-dark" />
          </div>
        )}
        <img
          src={qrUrl}
          alt={alt}
          width={size}
          height={size}
          className="block"
          onLoad={handleLoad}
          onError={handleError}
          style={{ width: size, height: size }}
        />
      </div>
      <p className="text-xs text-gray-500 text-center max-w-[200px]">
        Présentez ce QR code en caisse pour cumuler vos avantages
      </p>
    </div>
  );
}
