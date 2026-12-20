import sources from "./subscriptions.json" with { type: "json" };
import { convert, encode64 } from "./formatter.js";

const MAX_BYTES = 2 * 1024 * 1024;
async function readText(message) {
  if (!message.body) return "";
  const reader = message.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0, text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) {
        await reader.cancel();
        throw new RangeError("Body too large");
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

function reply(body, status = 200, extra = {}) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      ...extra
    }
  });
}

function subscriptionHeaders(upstream) {
  const headers = {};
  const interval = upstream.get("Profile-Update-Interval");
  if (/^[1-9]\d{0,3}$/.test(interval)) headers["Profile-Update-Interval"] = interval;

  const raw = upstream.get("Subscription-Userinfo");
  if (!raw || raw.length > 512) return headers;
  const fields = new Map();
  for (const entry of raw.trim().replace(/;$/, "").split(";")) {
    const match = /^(upload|download|total|expire)\s*=\s*(\d+)$/i.exec(entry.trim());
    if (!match) return headers;
    const key = match[1].toLowerCase();
    const value = Number(match[2]);
    if (fields.has(key) || !Number.isSafeInteger(value)) return headers;
    fields.set(key, value);
  }
  if (fields.size !== 4) return headers;
  const { upload, download, total, expire } = Object.fromEntries(fields);
  if (total > 0 && upload + download > total) return headers;
  if (expire !== 0 && (expire < 1000000000 || expire > 9999999999)) return headers;
  headers["Subscription-Userinfo"] = `upload=${upload}; download=${download}; total=${total}; expire=${expire}`;
  return headers;
}

export async function handle(request, getSource = fetch) {
  const url = new URL(request.url);
  const match = /^\/([A-Za-z0-9._-]+)\/([^/]+)$/.exec(url.pathname);
  if (!match || !Object.hasOwn(sources, match[1])) return reply("Not found", 404);
  if (request.method !== "GET") return reply("Method not allowed", 405, { Allow: "GET" });
  if (url.search && !/^\?format=(yaml|base64)$/.test(url.search)) return reply("Bad request", 400);
  const wantsYaml = url.search
    ? url.search === "?format=yaml"
    : /clash|mihomo/i.test(request.headers.get("User-Agent") || "");

  const [, name, segment] = match;
  let token;
  try {
    token = decodeURIComponent(segment);
  } catch {
    return reply("Invalid token", 400);
  }
  if (!token.trim() || token === "." || token === ".." || /[\/\\\x00-\x1f\x7f]/.test(token)) {
    return reply("Invalid token", 400);
  }
  const source = sources[name].replace("<token>", encodeURIComponent(token));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const upstream = await getSource(source, {
      redirect: "manual", signal: controller.signal, cache: "no-store",
      headers: { "User-Agent": "clash.meta", Accept: "text/plain, */*" }
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return reply("Upstream unavailable", 502);
    }
    const yaml = convert(await readText(upstream));
    const headers = subscriptionHeaders(upstream.headers);
    headers.Vary = "User-Agent";
    if (wantsYaml) {
      headers["Content-Type"] = "text/yaml; charset=utf-8";
      return reply(yaml, 200, headers);
    }
    return reply(encode64(yaml), 200, headers);
  } catch {
    return reply("Subscription unavailable", 502);
  } finally {
    clearTimeout(timer);
  }
}

export default {
  fetch(request) { return handle(request); }
};
