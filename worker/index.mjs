import { unlockPage } from "./unlock-page.mjs";

const COOKIE = "__Host-sprachhero-access";
const LIFETIME = 400 * 24 * 60 * 60;
const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
const now = () => Math.floor(Date.now() / 1000);
const unavailable = () => reply("Freischaltung vorübergehend nicht verfügbar.", 503);

function reply(body, status, headers = {}) {
  return new Response(body, { status, headers: {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    ...headers
  }});
}

function gate(status, message, headers) {
  return reply(unlockPage(message), status, {
    "Content-Type": "text/html; charset=utf-8",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    ...headers
  });
}

function hmacKey(bytes) {
  return crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function sessionKey(env) {
  const root = await hmacKey(encoder.encode(env.SESSION_SECRET));
  const bytes = await crypto.subtle.sign("HMAC", root, encoder.encode(`sprachhero:session:v1:${env.ACCESS_CODE}`));
  return hmacKey(bytes);
}

async function validSession(request, key) {
  const cookie = (request.headers.get("Cookie") || "").split(/;\s*/).find(value => value.startsWith(COOKIE + "="));
  const token = cookie?.slice(COOKIE.length + 1).match(/^(\d{10})\.([a-f0-9]{32})\.([a-f0-9]{64})$/);
  if (!token || Number(token[1]) <= now()) return false;
  const signature = Uint8Array.from(token[3].match(/../g), byte => Number.parseInt(byte, 16));
  return crypto.subtle.verify("HMAC", key, signature, encoder.encode(`${token[1]}.${token[2]}`));
}

async function readCode(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  let body = "";
  let size = 0;
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 1024) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
  return new URLSearchParams(body + decoder.decode()).get("code");
}

async function unlock(request, env, url) {
  if (request.method !== "POST") return reply(null, 405, { Allow: "POST" });
  if (request.headers.get("Origin") !== url.origin) return gate(403, "Öffne SprachHero direkt und versuche es erneut.");
  const ip = request.headers.get("CF-Connecting-IP");
  if (!ip || !env.LOGIN_LIMIT) return unavailable();
  if (!(await env.LOGIN_LIMIT.limit({ key: ip })).success) {
    return gate(429, "Zu viele Versuche. Warte bitte eine Minute.", { "Retry-After": "60" });
  }

  const formType = request.headers.get("Content-Type")?.split(";")[0];
  const code = formType === "application/x-www-form-urlencoded" && await readCode(request);
  if (!code || code.length > 128) return gate(400, "Bitte gib den Freischaltcode ein.");

  const comparisonKey = await hmacKey(encoder.encode(env.SESSION_SECRET));
  const expected = await crypto.subtle.sign("HMAC", comparisonKey, encoder.encode(env.ACCESS_CODE));
  if (!await crypto.subtle.verify("HMAC", comparisonKey, expected, encoder.encode(code))) {
    return gate(401, "Dieser Freischaltcode stimmt nicht.");
  }

  const payload = `${now() + LIFETIME}.${hex(crypto.getRandomValues(new Uint8Array(16)))}`;
  const signature = hex(await crypto.subtle.sign("HMAC", await sessionKey(env), encoder.encode(payload)));
  return reply(null, 303, {
    Location: "/",
    "Set-Cookie": `${COOKIE}=${payload}.${signature}; Path=/; Max-Age=${LIFETIME}; HttpOnly; Secure; SameSite=Lax`
  });
}

async function applyAudioRange(request, response) {
  const range = request.headers.get("Range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (!range || (!range[1] && !range[2]) || request.method !== "GET" ||
      response.status !== 200 || !response.headers.get("Content-Type")?.startsWith("audio/")) {
    return response;
  }

  const body = await response.arrayBuffer();
  const length = body.byteLength;
  const start = range[1] ? Number(range[1]) : Math.max(0, length - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), length - 1) : length - 1;
  if (start > end) return reply(null, 416, { "Content-Range": `bytes */${length}` });
  const headers = new Headers(response.headers);
  headers.delete("Content-Encoding");
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Range", `bytes ${start}-${end}/${length}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol !== "https:") return reply(null, 403);
    if (!env.ACCESS_CODE || env.ACCESS_CODE.length < 16 || env.ACCESS_CODE.length > 128 ||
        !env.SESSION_SECRET || !/^[a-f0-9]{64}$/i.test(env.SESSION_SECRET)) {
      return unavailable();
    }

    if (url.pathname === "/__access/unlock") return unlock(request, env, url);
    if (!await validSession(request, await sessionKey(env))) {
      if (request.method === "GET" && (request.mode === "navigate" ||
          request.headers.get("Sec-Fetch-Mode") === "navigate" || url.pathname === "/")) {
        return gate(401);
      }
      return reply(null, 401);
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return reply(null, 405, { Allow: "GET, HEAD" });
    }
    const assetUrl = new URL(request.url);
    if (assetUrl.pathname === "/") assetUrl.pathname = "/index.html";
    const asset = await env.ASSETS.fetch(new Request(assetUrl, { method: request.method }));
    const response = await applyAudioRange(request, asset);
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("X-Frame-Options", "DENY");
    if (response.status === 200) headers.set("X-SprachHero-Private-Asset", "1");
    return new Response(response.body, { status: response.status, headers });
  }
};
