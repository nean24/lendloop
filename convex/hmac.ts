const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000; // 5 minutes replay protection

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Constant-time string comparison to prevent timing side-channels on HMAC tags.
 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

/**
 * Computes HMAC-SHA256 over `${timestamp}.${payload}`.
 */
export async function signPayload(
  secret: string,
  timestamp: string,
  payload: string
): Promise<string> {
  const key = await importHmacKey(secret);
  const data = new TextEncoder().encode(`${timestamp}.${payload}`);
  const sig = await crypto.subtle.sign("HMAC", key, data);
  return toHex(sig);
}

/**
 * Verifies timestamp freshness and HMAC-SHA256 signature.
 */
export async function verifySignedRequest(
  secret: string,
  timestampHeader: string | null,
  signatureHeader: string | null,
  payload: string
): Promise<{ ok: boolean; reason?: string }> {
  if (!secret) {
    return { ok: false, reason: "Server webhook secret not configured" };
  }
  if (!timestampHeader || !signatureHeader) {
    return { ok: false, reason: "Missing signature or timestamp headers" };
  }

  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts)) {
    return { ok: false, reason: "Invalid timestamp header" };
  }

  if (Math.abs(Date.now() - ts) > MAX_CLOCK_SKEW_MS) {
    return { ok: false, reason: "Request timestamp outside allowed 5-minute window" };
  }

  const expected = await signPayload(secret, timestampHeader, payload);
  const provided = signatureHeader.replace(/^sha256=/i, "").trim().toLowerCase();
  if (!timingSafeEqual(expected, provided)) {
    return { ok: false, reason: "Invalid HMAC signature" };
  }

  return { ok: true };
}
