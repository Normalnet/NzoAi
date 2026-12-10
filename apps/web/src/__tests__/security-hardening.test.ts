import test from "node:test";
import assert from "node:assert/strict";
import {
  encryptSecret,
  decryptSecret,
  signHmacToken,
  verifyHmacToken,
  signWebhookParam,
  verifyWebhookParam,
  escapeHtml,
} from "../lib/security/crypto";
import { isPrivateOrReservedIp, assertSafeExternalUrl, UnsafeUrlError } from "../lib/security/url-guard";
import { resolveCorsHeaders, isOriginAllowedForChatbot } from "../lib/security/cors";
import { validateImageBuffer, validateDocumentBuffer } from "../lib/security/file-validation";

test("AES-256-GCM secret encryption round-trips and preserves legacy plaintext", () => {
  const raw = "sk-proj-super-secret-model-key-12345";
  const encrypted = encryptSecret(raw);
  assert.ok(encrypted.startsWith("enc:v1:"), "Expected enc:v1: prefix");
  assert.notEqual(encrypted, raw);
  assert.equal(decryptSecret(encrypted), raw);

  // Backward compatibility with legacy plaintext DB rows
  assert.equal(decryptSecret("legacy-plaintext-key"), "legacy-plaintext-key");
});

test("HMAC tokens verify integrity and enforce expiration", () => {
  const validToken = signHmacToken(
    { chatId: "chat_1", organizationId: "org_1", role: "agent", exp: Date.now() + 60_000 },
    "realtime-room-token"
  );
  const claims = verifyHmacToken<any>(validToken, "realtime-room-token");
  assert.ok(claims);
  assert.equal(claims.chatId, "chat_1");
  assert.equal(claims.organizationId, "org_1");

  // Reject wrong purpose
  assert.equal(verifyHmacToken(validToken, "wrong-purpose"), null);

  // Reject tampered token
  const tampered = validToken.slice(0, -3) + "abc";
  assert.equal(verifyHmacToken(tampered, "realtime-room-token"), null);

  // Reject expired token
  const expiredToken = signHmacToken(
    { chatId: "chat_1", exp: Date.now() - 1000 },
    "realtime-room-token"
  );
  assert.equal(verifyHmacToken(expiredToken, "realtime-room-token"), null);
});

test("Webhook parameter HMAC signatures block forgery", () => {
  const botId = "bot_abc_123";
  const sig = signWebhookParam(botId, "firecrawl-webhook");
  assert.equal(verifyWebhookParam(botId, sig, "firecrawl-webhook"), true);
  assert.equal(verifyWebhookParam("bot_other_tenant", sig, "firecrawl-webhook"), false);
  assert.equal(verifyWebhookParam(botId, null, "firecrawl-webhook"), false);
});

test("SSRF guard blocks loopback, RFC1918, IPv6-local, and cloud IMDS endpoints", async () => {
  assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
  assert.equal(isPrivateOrReservedIp("10.0.0.5"), true);
  assert.equal(isPrivateOrReservedIp("172.20.1.1"), true);
  assert.equal(isPrivateOrReservedIp("192.168.1.1"), true);
  assert.equal(isPrivateOrReservedIp("::1"), true);
  assert.equal(isPrivateOrReservedIp("::ffff:169.254.169.254"), true);
  assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);

  await assert.rejects(
    () => assertSafeExternalUrl("http://169.254.169.254/latest/meta-data/"),
    UnsafeUrlError
  );
  await assert.rejects(
    () => assertSafeExternalUrl("http://localhost:3000/api/health"),
    UnsafeUrlError
  );
  await assert.rejects(
    () => assertSafeExternalUrl("file:///etc/passwd"),
    UnsafeUrlError
  );

  const safe = await assertSafeExternalUrl("https://example.com/docs", { skipDnsLookup: true });
  assert.equal(safe.hostname, "example.com");
});

test("Scoped CORS blocks cross-origin credential theft on admin/superadmin routes while allowing widgets", () => {
  // Evil origin calling superadmin API -> DENIED
  const adminDecision = resolveCorsHeaders("/api/superadmin/models", "https://evil-attacker.com", "nzoai.vercel.app");
  assert.equal(adminDecision.allowed, false);
  assert.equal(adminDecision.headers["Access-Control-Allow-Origin"], undefined);

  // Customer site calling public widget chat API -> ALLOWED without credentials
  const widgetDecision = resolveCorsHeaders(
    "/api/embed/chat/embed_abc123",
    "https://customer-store.com",
    "nzoai.vercel.app"
  );
  assert.equal(widgetDecision.allowed, true);
  assert.equal(widgetDecision.headers["Access-Control-Allow-Origin"], "https://customer-store.com");
  assert.equal(widgetDecision.headers["Access-Control-Allow-Credentials"], undefined);

  // Trusted Vercel host calling admin API -> ALLOWED with credentials
  const sameHostDecision = resolveCorsHeaders(
    "/api/superadmin/overview",
    "https://nzoai.vercel.app",
    "nzoai.vercel.app"
  );
  assert.equal(sameHostDecision.allowed, true);
  assert.equal(sameHostDecision.headers["Access-Control-Allow-Credentials"], "true");
});

test("Widget allowedDomains validates embedded iframe ?origin= parameter", () => {
  const permittedReq = new Request("https://nzoai.vercel.app/api/embed/chat/embed_1", {
    headers: {
      Origin: "https://nzoai.vercel.app",
      Referer: "https://nzoai.vercel.app/bubble/embed_1?origin=https%3A%2F%2Fshop.acme.com",
      Host: "nzoai.vercel.app",
    },
  });
  assert.equal(isOriginAllowedForChatbot(["acme.com"], permittedReq), true);

  const blockedReq = new Request("https://nzoai.vercel.app/api/embed/chat/embed_1", {
    headers: {
      Origin: "https://nzoai.vercel.app",
      Referer: "https://nzoai.vercel.app/bubble/embed_1?origin=https%3A%2F%2Funauthorized-site.io",
      Host: "nzoai.vercel.app",
    },
  });
  assert.equal(isOriginAllowedForChatbot(["acme.com"], blockedReq), false);
});

test("Magic-byte upload validator accepts real PNG/PDF and blocks disguised SVG XSS & executables", () => {
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.deepEqual(validateImageBuffer(pngHeader, "avatar.png"), { mime: "image/png", extension: "png" });

  const svgXss = Buffer.from('<svg onload="alert(document.cookie)"></svg>', "utf8");
  assert.throws(() => validateImageBuffer(svgXss, "avatar.png"), /SVG uploads are not permitted/);

  const pdfBuf = Buffer.from("%PDF-1.7\nsample content", "utf8");
  assert.deepEqual(validateDocumentBuffer(pdfBuf, "manual.pdf"), { mime: "application/pdf", extension: "pdf" });

  const exeBuf = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]);
  assert.throws(() => validateDocumentBuffer(exeBuf, "invoice.pdf"), /Executable files are not permitted/);
});

test("HTML escaper neutralizes XSS payloads in alert emails", () => {
  const malicious = `<img src=x onerror="alert('xss')">`;
  assert.equal(escapeHtml(malicious), `&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;`);
});
