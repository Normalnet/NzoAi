/**
 * Extracts reliable client IP and Vercel / Cloudflare geolocation headers without
 * hardcoding inaccurate regional fallbacks.
 */
export function getClientIp(request: Request): string {
  const candidates = [
    request.headers.get("x-vercel-forwarded-for"),
    request.headers.get("cf-connecting-ip"),
    request.headers.get("x-real-ip"),
    request.headers.get("x-forwarded-for"),
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const first = raw.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }

  return "127.0.0.1";
}

function safeDecodeHeader(val: string | null): string | null {
  if (!val) return null;
  try {
    return decodeURIComponent(val).trim().slice(0, 100);
  } catch {
    return val.trim().slice(0, 100);
  }
}

export function getClientGeo(request: Request): { ip: string; country: string; city: string; region?: string } {
  const ip = getClientIp(request);
  const country =
    safeDecodeHeader(request.headers.get("x-vercel-ip-country")) ||
    safeDecodeHeader(request.headers.get("cf-ipcountry")) ||
    "Unknown";
  const city =
    safeDecodeHeader(request.headers.get("x-vercel-ip-city")) ||
    safeDecodeHeader(request.headers.get("cf-ipcity")) ||
    "Unknown";
  const region =
    safeDecodeHeader(request.headers.get("x-vercel-ip-country-region")) ||
    undefined;

  return { ip, country, city, region };
}
