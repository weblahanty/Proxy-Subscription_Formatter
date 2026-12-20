import { prefix } from "./regions.js";

const root = "https://github.mirror.yanty.top/https://raw.githubusercontent.com/";
const providers = {};

function ruleSet(target, names) {
  return names.map(name => {
    const path = name === "Direct" ? "weblahanty/Proxy-Subscription_URL/main/Rules/" : "ACL4SSR/ACL4SSR/master/Clash/";
    providers[name] = {
      type: "http", behavior: "classical", format: "text",
      url: root + path + name + ".list", path: "./ruleset/" + name + ".list", interval: 86400
    };
    return "RULE-SET," + name + "," + target;
  });
}

const rules = [
  ...ruleSet("REJECT", ["BanAD", "BanEasyList", "BanEasyListChina", "BanEasyPrivacy", "BanProgramAD"]),
  ...ruleSet("DIRECT", ["Direct", "Apple", "ChinaCompanyIp", "ChinaDomain", "ChinaIp", "ChinaIpV6",
    "ChinaMedia", "LocalAreaNetwork", "UnBan"]),
  "GEOIP,CN,DIRECT,no-resolve",
  "GEOIP,LAN,DIRECT,no-resolve",
  ...ruleSet("PROXY", ["ProxyGFWlist", "ProxyLite", "ProxyMedia", "Bing"]),
  "MATCH,PROXY"
];

function auto(name, proxies) {
  return {
    name, type: "url-test", hidden: true, proxies,
    url: "http://www.gstatic.com/generate_204", interval: 300, timeout: 5000, tolerance: 100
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
  const tests = [auto(iso ? `Auto (${iso})` : "Auto", names)];
  if (byRate.size > 1) {
    for (const [rate, members] of [...byRate].sort(([a], [b]) => a - b)) {
      const label = iso ? `${iso} ${rate}x` : `${rate}x`;
      tests.push(auto(`Auto (${label})`, members));
    }
  }
  const proxies = [...tests.map(test => test.name), ...regionNames, ...names];
  if (!iso) proxies.push("DIRECT");
  const selector = { name: iso ? prefix(iso) : "PROXY", type: "select", proxies };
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
