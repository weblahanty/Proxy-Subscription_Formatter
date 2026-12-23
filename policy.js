import config from "#rules/config.ini";
import { prefix } from "./regions.js";

const providers = Object.create(null);
const rules = [];
const groups = [...config.matchAll(/^custom_proxy_group=(.+)$/gm)].map(([, value]) => value.trim().split("`"));
const [mainName, , ...order] = groups.find(([, type]) => type === "select") ?? [];
const [autoName, , filter, url, timing] = groups.find(([, type]) => type === "url-test") ?? [];
const [interval, timeout, tolerance] = (timing ?? "").split(",").map(Number);
const autoRef = "[]" + autoName;

if (!mainName || !autoName || filter !== ".*" || !/^https?:\/\//.test(url) ||
    ![interval, timeout, tolerance].every(Number.isSafeInteger) || interval <= 0 || timeout <= 0 || tolerance < 0) {
  throw Error("Invalid proxy group or URL test settings");
}
if (!order.includes(autoRef) || !order.includes(".*") || new Set(order).size !== order.length ||
    order.some(item => ![autoRef, ".*", "[]DIRECT"].includes(item))) {
  throw Error("Invalid selector options");
}

for (const raw of config.split(/\r?\n/)) {
  const line = raw.trim();
  if (!line.startsWith("ruleset=")) continue;
  const entry = /^ruleset=([^,]+),(.+)$/.exec(line);
  if (!entry || ![mainName, "DIRECT", "REJECT"].includes(entry[1]) || rules.at(-1)?.startsWith("MATCH,")) {
    throw Error("Invalid ruleset: " + line);
  }
  const [, target, source] = entry;
  if (source === "[]FINAL") {
    rules.push("MATCH," + target);
  } else if (source.startsWith("[]")) {
    const [type, value, ...options] = source.slice(2).split(",");
    if (!type || !value) throw Error("Invalid inline rule: " + line);
    rules.push([type, value, target, ...options].join(","));
  } else {
    const name = /^https:\/\/\S+\/([\w.-]+)\.list$/.exec(source)?.[1];
    if (!name || providers[name]) throw Error("Invalid or duplicate rule provider: " + line);
    providers[name] = {
      type: "http", behavior: "classical", format: "text",
      url: source, path: "./ruleset/" + name + ".list", interval: 86400
    };
    rules.push("RULE-SET," + name + "," + target);
  }
}
if (!rules.at(-1)?.startsWith("MATCH,")) throw Error("Missing final rule");

function auto(name, proxies) {
  return {
    name, type: "url-test", hidden: true, proxies,
    url, interval, timeout: timeout * 1000, tolerance
  };
}

function selection(nodes, iso, regionNames = []) {
  const names = [];
  const byRate = new Map();
  for (const { proxy, rate } of nodes) {
    names.push(proxy.name);
    if (!byRate.has(rate)) byRate.set(rate, []);
    byRate.get(rate).push(proxy.name);
  }
  const tests = [auto(iso ? `${autoName} (${iso})` : autoName, names)];
  if (byRate.size > 1) {
    for (const [rate, members] of [...byRate].sort(([a], [b]) => a - b)) {
      const label = iso ? `${iso} ${rate}x` : `${rate}x`;
      tests.push(auto(`${autoName} (${label})`, members));
    }
  }
  const proxies = order.flatMap(item => {
    if (item === autoRef) return tests.map(test => test.name);
    if (item === ".*") return [...regionNames, ...names];
    return iso ? [] : ["DIRECT"];
  });
  const selector = { name: iso ? prefix(iso) : mainName, type: "select", proxies };
  return { selector, tests };
}

export function makePolicy(regions, all) {
  const regional = regions.map(([iso, nodes]) => selection(nodes, iso));
  const selectors = regional.map(r => r.selector);
  const main = selection(all, "", selectors.map(group => group.name));
  return {
    "proxy-groups": [main.selector, ...main.tests, ...selectors, ...regional.flatMap(r => r.tests)],
    "rule-providers": providers,
    rules
  };
}
