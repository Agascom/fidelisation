import crypto from "node:crypto";

export function sha256(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function randomOpaqueToken(byteLength = 48): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

export function randomReferralCode(length = 10): string {
  // Alphabet sans caractères ambigus (0/O, 1/I)
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(length);
  let code = "";
  for (let i = 0; i < length; i += 1) {
    const byte = bytes[i];
    if (byte !== undefined) {
      code += alphabet[byte % alphabet.length];
    }
  }
  return code;
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function hmacSha256(secret: string, payload: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export function signInternalPayload(secret: string, timestamp: string, rawBody: string): string {
  return hmacSha256(secret, `${timestamp}.${rawBody}`);
}

export function verifyInternalSignature(params: {
  secret: string;
  timestamp: string | undefined;
  rawBody: string;
  signature: string | undefined;
  maxSkewSeconds?: number;
}): boolean {
  const { secret, timestamp, rawBody, signature, maxSkewSeconds = 300 } = params;
  if (!timestamp || !signature) return false;
  const timestampSeconds = Number(timestamp);
  if (!Number.isFinite(timestampSeconds)) return false;
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestampSeconds) > maxSkewSeconds) return false;
  const expected = signInternalPayload(secret, timestamp, rawBody);
  return safeEqual(expected, signature);
}
