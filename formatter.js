import { parseDocument, stringify, isScalar, visit } from "yaml";
import { identify, prefix } from "./regions.js";
import { makePolicy } from "./policy.js";

export function encode64(value) {
  const bytes = new TextEncoder().encode(value);
  let binary="";
  for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}
export function decode64(value) {
  const binary=atob(value.replace(/\s/g,"").replace(/-/g,"+").replace(/_/g,"/"));
  return new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(binary,c=>c.charCodeAt(0)));
}

const enabled = value => /^(true|1|tls)$/i.test(value);
function transport(node, network, host, path, service) {
  if (network === "ws") {
    node.network = "ws";
    node["ws-opts"] = { path: path || "/", ...(host && { headers: { Host: host } }) };
  } else if (network === "grpc") {
    node.network = "grpc";
    node["grpc-opts"] = { "grpc-service-name": service || path || "" };
  } else if (network && network !== "tcp" && network !== "raw") {
    throw Error("Unsupported transport");
  }
  return node;
}

function uri(line) {
  if (/^vmess:\/\//i.test(line)) {
    const v = JSON.parse(decode64(line.slice(8).split("#")[0]));
    if (!v.id || !v.add) throw Error("Incomplete VMess link");
    return transport({
      name: v.ps, server: v.add, port: Number(v.port), type: "vmess", uuid: v.id,
      alterId: Number(v.aid || 0), cipher: v.scy || "auto", tls: enabled(v.tls),
      udp: true, servername: v.sni || v.host || undefined, "client-fingerprint": v.fp || undefined
    }, v.net, v.host, v.path);
  }
  if (/^ss:\/\//i.test(line) && !line.split("#")[0].includes("@")) {
    const [payload, tag] = line.slice(5).split("#");
    const clear = decode64(payload);
    const i = clear.lastIndexOf("@");
    if (i < 0) throw Error("Invalid SS link");
    line = "ss://" + encode64(clear.slice(0, i)).replaceAll("/", "_") + clear.slice(i) + "#" + (tag || "");
  }
  const u = new URL(line);
  const q = key => u.searchParams.get(key) || undefined;
  const type = u.protocol === "hy2:" ? "hysteria2" : u.protocol.slice(0, -1);
  const user = decodeURIComponent(u.username);
  const node = { name: decodeURIComponent(u.hash.slice(1)), type, server: u.hostname.replace(/^\[|\]$/g, ""),
    port: Number(u.port || 443), udp: true };
  if (!user) throw Error("Missing user");
  if (type === "ss") {
    const auth = u.password ? user + ":" + decodeURIComponent(u.password) : decode64(user);
    const colon = auth.indexOf(":");
    if (colon <= 0 || q("plugin")) throw Error("Unsupported SS link");
    return { ...node, cipher: auth.slice(0, colon), password: auth.slice(colon + 1) };
  }
  node["skip-cert-verify"] = enabled(q("insecure") || q("allowInsecure"));
  if (q("alpn")) node.alpn = q("alpn").split(",");
  if (type === "hysteria2") {
    return { ...node, password: user, sni: q("sni"), ports: q("mport") || q("ports"),
      fingerprint: q("pinSHA256"), obfs: q("obfs"), "obfs-password": q("obfs-password") };
  }
  if (type === "vless") {
    node.uuid = user;
    node.tls = ["tls", "reality"].includes(q("security"));
    node.servername = q("sni");
    node.flow = q("flow");
    if (q("security") === "reality") {
      if (!q("pbk")) throw Error("Missing Reality key");
      node["reality-opts"] = { "public-key": q("pbk"), "short-id": q("sid") || "" };
    }
  } else if (type === "trojan") {
    node.password = user;
    node.sni = q("sni");
  } else throw Error("Unsupported link");
  node["client-fingerprint"] = q("fp");
  return transport(node, q("type"), q("host"), q("path"), q("serviceName"));
}

function extract(input) {
  let body = input.trim();
  if (/^[a-zA-Z0-9+/_=\s-]+$/.test(body)) body = decode64(body).trim();
  if (/^[a-z][\w+.-]*:\/\//i.test(body)) {
    const lines = body.split(/[\r\n]+/);
    if (lines.length > 10000) throw Error("Too many entries");
    return lines.flatMap(line => {
      try { return [uri(line.trim())]; } catch { return []; }
    });
  }
  const doc = parseDocument(body, { logLevel: "silent", merge: true });
  const list = doc.get("proxies");
  if (doc.errors.length || !list) throw Error("Invalid YAML");
  visit(list, {
    Pair(_, pair) {
      if (["password", "short-id", "uuid", "fingerprint"].includes(pair.key?.value) &&
          isScalar(pair.value) && pair.value.type === "PLAIN") pair.value.value = pair.value.source;
    }
  });
  return list.toJS(doc, { maxAliasCount: 50 });
}

function multiplier(label) {
  const match = /(?:^|[^a-z0-9.])(?:[x×]\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*[x×\u500d])(?![a-z0-9.])/i.exec(label);
  return match?.[1] ?? match?.[2];
}

export function convert(input) {
  const nodes = extract(input);
  if (!Array.isArray(nodes) || nodes.length > 10000) throw Error("Invalid proxy list");
  const regions = new Map();
  for (const item of nodes) {
    if (!item || typeof item.server !== "string" || !item.server || typeof item.type !== "string" ||
        !Number.isInteger(+item.port) || +item.port < 1 || +item.port > 65535) continue;
    const label = String(item.name || "");
    const iso = identify(label);
    if (!iso) continue;
    if (!regions.has(iso)) regions.set(iso, []);
    const regional = regions.get(iso);
    const rate = multiplier(label);
    const name = prefix(iso) + (regional.length + 1) + (rate ? " " + rate + "x" : "");
    regional.push({ proxy: { ...item, name, port: +item.port }, rate: Number(rate ?? 1) });
  }
  if (!regions.size) throw Error("No usable proxies");
  const ordered = [...regions].sort(([a], [b]) => a.localeCompare(b, "en"));
  const all = ordered.flatMap(([, nodes]) => nodes);
  return stringify({
    "mixed-port": 7890, "allow-lan": false, mode: "rule", "log-level": "info",
    "unified-delay": true, "tcp-concurrent": true, ipv6: true,
    proxies: all.map(node => node.proxy), ...makePolicy(ordered, all)
  }, { lineWidth: 0, aliasDuplicateObjects: false });
}
