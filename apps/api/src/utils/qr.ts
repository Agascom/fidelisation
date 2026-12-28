import QRCode from "qrcode";
import type { AppEnv } from "../config/env";

export function buildCardWebUrl(publicToken: string, env: AppEnv): string {
  return `${env.PUBLIC_WEB_URL.replace(/\/+$/, "")}/carte/${encodeURIComponent(publicToken)}`;
}

export async function generateQrPngBuffer(value: string): Promise<Buffer> {
  return QRCode.toBuffer(value, {
    type: "png",
    errorCorrectionLevel: "M",
    width: 320,
    margin: 2,
    color: { dark: "#102A43FF", light: "#FFFFFFFF" },
  });
}

export async function generateQrDataUrl(value: string): Promise<string> {
  return QRCode.toDataURL(value, {
    type: "image/png",
    errorCorrectionLevel: "M",
    width: 320,
    margin: 2,
    color: { dark: "#102A43FF", light: "#FFFFFFFF" },
  });
}
