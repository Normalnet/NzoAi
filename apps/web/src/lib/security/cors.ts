/**
 * Scoped CORS & payload limit utilities for NzoAI API routes.
 *
 * Separates:
 *  1. Trusted dashboard origins (same-host, BETTER_AUTH_URL, Vercel deployment URLs) -> credentials allowed
 *  2. Public widget endpoints (/api/embed/*, /api/leads, /api/feedback, etc.) -> cross-origin allowed WITHOUT credentials
 *  3. Private dashboard/superadmin/auth endpoints -> cross-origin requests from untrusted origins denied
 */

const PUBLIC_WIDGET_PREFIXES = [
  "/api/embed/chat/",
  "/api/embed/chatbot/",
  "/api/assets/",
];

const PUBLIC_WIDGET_EXACT_PATHS = new Set([
  "/api/leads",
  "/api/feedback",
  "/api/report-issue",
  "/api/visitor-analytics",
  "/api/vote",
  "/api/vote-count",
  "/api/chat/realtime-token",
  "/api/chat/live",
]);

export function isPublicWidgetApiPath(pathname: string): boolean {
  if (PUBLIC_WIDGET_EXACT_PATHS.has(pathname)) return true;
  return PUBLIC_WIDGET_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function normalizeOrigin(urlOrOrigin: string | undefined | null): string | null {
  if (!urlOrOrigin) return null;
  try {
    return new URL(urlOrOrigin).origin.toLowerCase();
  } catch {
    return null;
  }
}

export function getTrustedAppOrigins(requestHost?: string): Set<string> {
  const origins = new Set<string>();

  const candidates = [
    process.env.BETTER_AUTH_URL,
    process.env.VITE_BETTER_AUTH_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null,
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : null,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : null,
    "https://nzoai.vercel.app",
  ];

  for (const c of candidates) {
    const norm = normalizeOrigin(c);
    if (norm) origins.add(norm);
  }

  if (process.env.CORS_ALLOWED_ORIGINS) {
    for (const entry of process.env.CORS_ALLOWED_ORIGINS.split(",")) {
      const norm = normalizeOrigin(entry.trim());
      if (norm) origins.add(norm);
    }
  }

  if (requestHost) {
    const cleanHost = requestHost.trim().toLowerCase();
    origins.add(`https://${cleanHost}`);
    origins.add(`http://${cleanHost}`);
  }

  return origins;
}

export function isTrustedAppOrigin(originHeader: string | undefined | null, requestHost?: string): boolean {
  const norm = normalizeOrigin(originHeader);
  if (!norm) return false;

  const trusted = getTrustedAppOrigins(requestHost);
  if (trusted.has(norm)) return true;

  // Allow localhost / 127.0.0.1 in non-production development
  if (process.env.NODE_ENV !== "production") {
    try {
      const u = new URL(norm);
      if (u.hostname === "localhost" || u.hostname === "127.0.0.1") {
        return true;
      }
    } catch {}
  }

  return false;
}

export interface CorsDecision {
  allowed: boolean;
  headers: Record<string, string>;
}

export function resolveCorsHeaders(
  pathname: string,
  originHeader: string | undefined | null,
  requestHost?: string
): CorsDecision {
  // Same-origin requests without an Origin header do not need CORS headers
  if (!originHeader) {
    return { allowed: true, headers: {} };
  }

  if (isTrustedAppOrigin(originHeader, requestHost)) {
    return {
      allowed: true,
      headers: {
        "Access-Control-Allow-Origin": originHeader,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, PATCH, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, X-Realtime-Token",
        Vary: "Origin",
      },
    };
  }

  if (isPublicWidgetApiPath(pathname)) {
    return {
      allowed: true,
      headers: {
        "Access-Control-Allow-Origin": originHeader,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, X-Realtime-Token",
        Vary: "Origin",
      },
    };
  }

  return { allowed: false, headers: { Vary: "Origin" } };
}

/**
 * Returns max request body size in bytes for a given pathname.
 */
export function getMaxBodyBytesForPath(pathname: string): number {
  if (pathname === "/api/upload-documents") return 25 * 1024 * 1024; // 25 MB
  if (pathname === "/api/upload-images") return 8 * 1024 * 1024; // 8 MB
  if (pathname === "/api/firecrawl-webhook") return 10 * 1024 * 1024; // 10 MB crawl batches
  return 2 * 1024 * 1024; // 2 MB default JSON limit
}

/**
 * Validates widget request Origin/Referer against a chatbot's `allowedDomains` list (if configured).
 */
export function isOriginAllowedForChatbot(
  allowedDomains: string[] | null | undefined,
  request: Request
): boolean {
  if (!allowedDomains || allowedDomains.length === 0) return true;

  const originHeader = request.headers.get("origin") || "";
  const refererHeader = request.headers.get("referer") || "";
  const requestHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  const candidate = originHeader || refererHeader;

  // Allow requests coming directly from the hosted NzoAI app itself (/bubble/* or /talk/* iframe),
  // unless ?origin=<parentHost> was passed by embed.js, in which case validate that parent origin.
  if (candidate && isTrustedAppOrigin(candidate, requestHost)) {
    if (refererHeader) {
      try {
        const refUrl = new URL(refererHeader);
        const embeddedParentOrigin = refUrl.searchParams.get("origin");
        if (embeddedParentOrigin) {
          const parentHost = new URL(embeddedParentOrigin).hostname.toLowerCase();
          if (process.env.NODE_ENV !== "production" && (parentHost === "localhost" || parentHost === "127.0.0.1")) {
            return true;
          }
          return allowedDomains.some((raw) => {
            const clean = raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
            if (!clean) return false;
            return parentHost === clean || parentHost.endsWith(`.${clean}`);
          });
        }
      } catch {
        return false;
      }
    }
    return true;
  }

  if (!candidate) return false;

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    if (process.env.NODE_ENV !== "production" && (host === "localhost" || host === "127.0.0.1")) {
      return true;
    }
    return allowedDomains.some((raw) => {
      const clean = raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
      if (!clean) return false;
      return host === clean || host.endsWith(`.${clean}`);
    });
  } catch {
    return false;
  }
}
