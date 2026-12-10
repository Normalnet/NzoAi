import { createServerFileRoute } from "@/lib/server-route";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../../../../db";
import { session } from "../../../../db/schema";
import { getMasterSecret, verifyHmacToken } from "../../../../lib/security/crypto";
import { recordAuditLog } from "../../../../lib/audit";

function parseCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return rest.join("=");
  }
  return null;
}

export const ServerRoute = createServerFileRoute("/api/superadmin/user/stop-impersonating").methods({
  POST: async ({ request }) => {
    try {
      const returnCookie = parseCookie(request.headers.get("cookie"), "nzoai.superadmin_return");
      const claims = verifyHmacToken<{
        originalSessionToken: string;
        impersonatedSessionId: string;
        actorUserId?: string;
        exp: number;
      }>(returnCookie || "", "superadmin-impersonate-return");

      if (!claims || !claims.originalSessionToken) {
        return new Response(JSON.stringify({ error: "No active impersonation session found" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      // Revoke temporary impersonated session in DB
      if (claims.impersonatedSessionId) {
        await db.delete(session).where(eq(session.id, claims.impersonatedSessionId));
      }

      await recordAuditLog({
        request,
        actorUserId: claims.actorUserId || null,
        action: "superadmin.user.stop_impersonating",
        targetType: "session",
        targetId: claims.impersonatedSessionId,
      });

      const secret = getMasterSecret();
      const signature = crypto
        .createHmac("sha256", secret)
        .update(claims.originalSessionToken)
        .digest("base64");
      const signedCookieValue = encodeURIComponent(`${claims.originalSessionToken}.${signature}`);

      const isHttps =
        new URL(request.url).protocol === "https:" ||
        request.headers.get("x-forwarded-proto") === "https";
      const secureAttr = isHttps ? "; Secure" : "";
      const sevenDays = 7 * 24 * 60 * 60;

      const response = new Response(
        JSON.stringify({ success: true, redirectUrl: "/superadmin" }),
        { headers: { "Content-Type": "application/json" } }
      );

      response.headers.append(
        "Set-Cookie",
        `better-auth.session_token=${signedCookieValue}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sevenDays}${secureAttr}`
      );
      if (isHttps) {
        response.headers.append(
          "Set-Cookie",
          `__Secure-better-auth.session_token=${signedCookieValue}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sevenDays}; Secure`
        );
      }
      response.headers.append(
        "Set-Cookie",
        `nzoai.superadmin_return=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureAttr}`
      );

      return response;
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 });
    }
  },
});
