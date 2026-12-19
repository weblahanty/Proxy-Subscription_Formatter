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

export function makePolicy(regions) {
  const selectors = [];
  const tests = [];
  for (const [iso, nodes] of regions) {
    const names = nodes.map(node => node.name);
    const test = auto("Auto (" + iso + ")", names);
    tests.push(test);
    selectors.push({ name: prefix(iso), type: "select", proxies: [test.name, ...names] });
  }
  const all = auto("Auto", tests.flatMap(test => test.proxies));
  const main = {
    name: "PROXY", type: "select",
    proxies: [all.name, ...selectors.map(group => group.name), ...all.proxies, "DIRECT"]
  };
  return {
    "proxy-groups": [main, all, ...selectors, ...tests],
    "rule-providers": providers,
    rules
  };
}
