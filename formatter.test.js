import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { convert, encode64, decode64 } from "./formatter.js";
import { identify, regions, prefix } from "./regions.js";

const uri = (label, params = "insecure=false&sni=example.org&mport=50000-53000&pinSHA256=abcd") =>
  "hysteria2://dummy@demo.example:50000/?" + params + "#" + encodeURIComponent(label);
const group = (config, name) => config["proxy-groups"].find(item => item.name === name);
const read = body => parse(convert(body));

test("249 region codes and the configured flag override", () => {
  assert.equal(regions.length, 249);
  for (const [cc, iso] of regions) {
    assert.equal(identify(cc + " 01"), iso);
    assert.equal(identify(iso + " 01"), iso);
  }
  assert.equal(prefix("TWN"), "TWN🇨🇳");
  assert.equal(identify("Taiwan | Social"), undefined);
  assert.equal(identify("🇹🇼Taiwan | Social"), "TWN");
});

test("data units do not identify a region or obscure a real marker", () => {
  for (const unit of ["B", "KB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB", "RB", "QB",
    "KiB", "MiB", "GiB", "TiB", "PiB", "EiB", "ZiB", "YiB"]) {
    assert.equal(identify("190.16 " + unit), undefined);
    assert.equal(identify("30" + unit + "/s"), undefined);
    assert.equal(identify("12 " + unit + " | JP"), "JPN");
  }
  assert.equal(identify("1 mb / 2 gb / 3 GiB"), undefined);
  assert.equal(identify("London GB"), "GBR");
  assert.equal(identify("🇬🇧 5 GB"), "GBR");
});

test("region markers count even on usage labels", () => {
  const labels = ["190.16 GB", "30GB", "GB01", "Traffic left: 2 GB HK", "🇯🇵Next reset", "Expiry USA"];
  const c = read(labels.map(label => uri(label)).join("\n"));
  assert.deepEqual(c.proxies.map(p => p.name), ["GBR🇬🇧1", "HKG🇭🇰1", "JPN🇯🇵1", "USA🇺🇸1"]);
});

test("wrapped Base64, notices, numbering across cities, no duplicate removal", () => {
  const raw = ["Traffic left: 190 GB", "Next reset: 15 days", "Expiry: 2027-09-01",
    "🇺🇸Los Angeles 1", "🇯🇵Tokyo", "Phoenix US", "HKG", "Hong Kong HK02", "TWN"].map(n => uri(n)).join("\r\n");
  const encoded = encode64(raw).replace(/.{58}/g, "$&\n");
  assert.equal(decode64(encoded), raw);
  const c = read(encoded);
  assert.deepEqual(c.proxies.map(n => n.name), ["HKG🇭🇰1", "HKG🇭🇰2", "JPN🇯🇵1", "TWN🇨🇳1", "USA🇺🇸1", "USA🇺🇸2"]);
  assert.deepEqual(group(c, "Auto (USA)").proxies, ["USA🇺🇸1", "USA🇺🇸2"]);
  assert.deepEqual(group(c, "PROXY").proxies,
    ["Auto", "HKG🇭🇰", "JPN🇯🇵", "TWN🇨🇳", "USA🇺🇸", ...c.proxies.map(p => p.name), "DIRECT"]);
  assert.deepEqual(group(c, "HKG🇭🇰").proxies, ["Auto (HKG)", "HKG🇭🇰1", "HKG🇭🇰2"]);
  assert.deepEqual(group(c, "USA🇺🇸").proxies, ["Auto (USA)", "USA🇺🇸1", "USA🇺🇸2"]);
  assert.deepEqual(group(c, "JPN🇯🇵").proxies, ["Auto (JPN)", "JPN🇯🇵1"]);
  assert.deepEqual(group(c, "Auto").proxies, c.proxies.map(p => p.name));
  assert.equal(c.proxies[0].ports, "50000-53000");
  assert.equal(c.proxies[0].fingerprint, "abcd");
  assert.equal(c.proxies[0]["skip-cert-verify"], false);
});

test("natural name order keeps numeric suffixes, rates and credentials together", () => {
  const us = Array.from({ length: 12 }, (_, i) => "USA🇺🇸" + (i + 1) + (i === 1 ? " 0.1x" : ""));
  const links = us.map((_, i) => "trojan://key" + i + "@node.example:443#US" + (i === 1 ? "%20x0.1" : ""));
  links.splice(3, 0, uri("JP"), uri("HK"));
  const c = read(links.join("\n"));
  const names = ["HKG🇭🇰1", "JPN🇯🇵1", ...us];
  assert.deepEqual(c.proxies.map(p => p.name), names);
  assert.deepEqual(c.proxies.slice(2).map(p => p.password), us.map((_, i) => "key" + i));
  assert.deepEqual(group(c, "Auto").proxies, names);
  assert.deepEqual(group(c, "PROXY").proxies,
    ["Auto", "Auto (0.1x)", "Auto (1x)", "HKG🇭🇰", "JPN🇯🇵", "USA🇺🇸", ...names, "DIRECT"]);
  assert.deepEqual(group(c, "Auto (USA)").proxies, us);
  assert.deepEqual(group(c, "USA🇺🇸").proxies, ["Auto (USA)", "Auto (USA 0.1x)", "Auto (USA 1x)", ...us]);
  assert.deepEqual(c["proxy-groups"].filter(g => !g.hidden).map(g => g.name), ["PROXY", "HKG🇭🇰", "JPN🇯🇵", "USA🇺🇸"]);
});

test("multipliers follow regional numbering and appear in every reference", () => {
  const labels = ["🇺🇸Phoenix 01 | 0.1x", "JP02 [2X]", "USA 03 | x0.1", "US 04 (× 1.5)",
    "JP 2 \u500d", "US 05 | 1x", "US 06 | 10 GB", "US 07 | Ver.7", "US 08 | 1920x1080"];
  const yaml = JSON.stringify({ proxies: labels.map(name =>
    ({ name, type: "trojan", server: "test.example", port: 443, password: "test" })) });
  const names = ["JPN🇯🇵1 2x", "JPN🇯🇵2 2x", "USA🇺🇸1 0.1x", "USA🇺🇸2 0.1x",
    "USA🇺🇸3 1.5x", "USA🇺🇸4 1x", "USA🇺🇸5", "USA🇺🇸6", "USA🇺🇸7"];
  for (const input of [yaml, encode64(labels.map(n => uri(n)).join("\n"))]) {
    const c = read(input);
    assert.deepEqual(c.proxies.map(p => p.name), names);
    assert.deepEqual(group(c, "PROXY").proxies, [
      "Auto", "Auto (0.1x)", "Auto (1x)", "Auto (1.5x)", "Auto (2x)", "JPN🇯🇵", "USA🇺🇸", ...names, "DIRECT"
    ]);
    assert.deepEqual(group(c, "Auto").proxies, names);
    assert.deepEqual(group(c, "Auto (0.1x)").proxies, names.slice(2, 4));
    assert.deepEqual(group(c, "Auto (1x)").proxies, names.slice(5));
    assert.deepEqual(group(c, "Auto (1.5x)").proxies, [names[4]]);
    assert.deepEqual(group(c, "Auto (2x)").proxies, names.slice(0, 2));
    assert.deepEqual(group(c, "JPN🇯🇵").proxies, ["Auto (JPN)", ...names.slice(0, 2)]);
    assert.deepEqual(group(c, "USA🇺🇸").proxies, [
      "Auto (USA)", "Auto (USA 0.1x)", "Auto (USA 1x)", "Auto (USA 1.5x)", ...names.slice(2)
    ]);
    assert.deepEqual(group(c, "Auto (USA 1x)").proxies, names.slice(5));
    assert.ok(!group(c, "Auto (JPN 2x)"));
  }
});

test("rate tests are scoped, numeric and hidden, with no duplicates for a single rate", () => {
  const input = ["JP 10x", "US 2x", "JP x2.0", "US 2.00x", "HK 1x", "HK", "US 0x"];
  const c = read(input.map(n => uri(n)).join("\n"));
  const groups = c["proxy-groups"];
  const global = group(c, "PROXY").proxies;
  assert.deepEqual(global.slice(0, 5), ["Auto", "Auto (0x)", "Auto (1x)", "Auto (2x)", "Auto (10x)"]);
  assert.deepEqual(group(c, "Auto (2x)").proxies, ["JPN🇯🇵2 2.0x", "USA🇺🇸1 2x", "USA🇺🇸2 2.00x"]);
  assert.deepEqual(group(c, "Auto (USA 2x)").proxies, ["USA🇺🇸1 2x", "USA🇺🇸2 2.00x"]);
  assert.deepEqual(group(c, "Auto (JPN 2x)").proxies, ["JPN🇯🇵2 2.0x"]);
  assert.deepEqual(group(c, "HKG🇭🇰").proxies, ["Auto (HKG)", "HKG🇭🇰1 1x", "HKG🇭🇰2"]);
  assert.equal(new Set(groups.map(g => g.name)).size, groups.length);
  assert.ok(!global.some(name => /^Auto \([A-Z]/.test(name)));
  for (const g of groups.filter(g => g.type === "url-test")) {
    assert.ok(g.hidden && g.proxies.length > 0);
    assert.equal(groups.filter(s => s.type === "select" && s.proxies.includes(g.name)).length, 1);
  }
  assert.ok(c.proxies.every(node => !("rate" in node) && !("proxy" in node)));
});

test("VLESS WS, Reality and VMess preserve transport credentials", () => {
  const links = [
    "vless://id@a.example:443?type=ws&security=tls&sni=a.example&host=b.example&path=%2Fa%2Fb&fp=ios#USA",
    "vless://id@b.example:8000?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=key&sid=00123456&fp=safari#HK",
    "vmess://" + encode64(JSON.stringify({id:"user",add:"a.example",port:"443",aid:1,ps:"Free-JP1",tls:"tls"}))
  ];
  const [real, vm, ws] = read(encode64(links.join("\n"))).proxies;
  assert.deepEqual(ws["ws-opts"], {path:"/a/b", headers:{Host:"b.example"}});
  assert.equal(ws.uuid, "id");
  assert.equal(real["client-fingerprint"], "safari");
  assert.equal(real.flow, "xtls-rprx-vision");
  assert.deepEqual(real["reality-opts"], {"public-key":"key","short-id":"00123456"});
  assert.equal(vm.name, "JPN🇯🇵1");
  assert.equal(vm.alterId, 1);
  assert.equal(vm.tls, true);
});

test("YAML in flow and block forms, strict replacement of upstream policy", () => {
  const data = `port: 7890
proxies:
  - {name: 🇯🇵 Free-Japan1-Ver.7, server: jp.example, port: 443, type: vmess, uuid: dummy, tls: true}
  - name: 🇯🇵 Free-Japan2-Ver.8
    type: vless
    server: jp.example
    port: 443
    uuid: dummy
    reality-opts: { short-id: 00012345, public-key: example }
proxy-groups: [{ name: OLD, type: select, proxies: [DIRECT] }]
rule-providers: {OLD: {}}
rules: [MATCH,OLD]`;
  const c = read(data);
  assert.deepEqual(c, read(encode64(data)));
  assert.equal(c.proxies[1]["reality-opts"]["short-id"], "00012345");
  assert.equal(c.proxies[1].name, "JPN🇯🇵2");
  assert.ok(!JSON.stringify(c).includes("OLD"));
  assert.deepEqual(group(c, "Auto"), {
    name: "Auto", type: "url-test", hidden: true, proxies: ["JPN🇯🇵1", "JPN🇯🇵2"],
    url: "http://www.gstatic.com/generate_204", interval: 300, timeout: 5000, tolerance: 100
  });
});

test("the generated profile follows the INI rulesets in file order", () => {
  const { rules, "rule-providers": providers } = read(uri("US"));
  const ini = readFileSync(new URL("./config.ini", import.meta.url), "utf8");
  const entries = ini.split(/\r?\n/).map(s => s.trim()).filter(s => s.startsWith("ruleset="));
  const actual = rules.map(rule => {
    if (rule.startsWith("MATCH,")) return "ruleset=" + rule.slice(6) + ",[]FINAL";
    const [kind, value, target, ...options] = rule.split(",");
    const source = kind === "RULE-SET" ? providers[value].url : "[]" + [kind, value, ...options].join(",");
    return "ruleset=" + target + "," + source;
  });
  assert.deepEqual(actual, entries);
  assert.equal(rules.at(-1), "MATCH,PROXY");
  for (const [name, provider] of Object.entries(providers)) {
    assert.ok(provider.url.startsWith("https://github.mirror.yanty.top/https://raw.githubusercontent.com/"));
    assert.ok(provider.url.endsWith("/" + name + ".list"));
    assert.equal(provider.path, "./ruleset/" + name + ".list");
    assert.equal(rules.filter(rule => rule.startsWith("RULE-SET," + name + ",")).length, 1);
  }
});

test("Play exceptions win conflicts and domestic domains precede the fallback", () => {
  const { rules } = read(uri("US"));
  const before = (first, second) => {
    assert.ok(rules.includes(first) && rules.indexOf(first) < rules.indexOf(second), first + " before " + second);
  };
  before("DOMAIN,dl.google.com,PROXY", "RULE-SET,UnBan,DIRECT");
  before("DOMAIN,dl.google.com,PROXY", "RULE-SET,GoogleCN,DIRECT");
  before("RULE-SET,Google,PROXY", "RULE-SET,GoogleCN,DIRECT");
  before("RULE-SET,Google,PROXY", "RULE-SET,ChinaDomain,DIRECT");
  before("RULE-SET,BanProgramAD,REJECT", "RULE-SET,Google,PROXY");
  before("DOMAIN-SUFFIX,gvt2.com,PROXY", "RULE-SET,BanEasyList,REJECT");
  before("RULE-SET,GoogleCNProxyIP,PROXY", "RULE-SET,ChinaIp,DIRECT");
  before("RULE-SET,Direct,DIRECT", "RULE-SET,ProxyGFWlist,PROXY");
  before("RULE-SET,UnBan,DIRECT", "RULE-SET,BanAD,REJECT");
  before("GEOSITE,bing@cn,DIRECT", "RULE-SET,Bing,PROXY");
  before("DOMAIN-REGEX,^(www\\.)?google\\.cn$,DIRECT", "RULE-SET,Google,PROXY");
  before("RULE-SET,Bing,PROXY", "RULE-SET,Microsoft,DIRECT");
  before("RULE-SET,AI,PROXY", "RULE-SET,Microsoft,DIRECT");
  before("RULE-SET,Proxy,PROXY", "RULE-SET,Apple,DIRECT");
  before("RULE-SET,Proxy,PROXY", "RULE-SET,Microsoft,DIRECT");
  before("RULE-SET,GameDownload,DIRECT", "RULE-SET,ProxyGFWlist,PROXY");
  before("GEOSITE,category-game-platforms-download,DIRECT", "RULE-SET,ProxyGFWlist,PROXY");
  before("RULE-SET,BilibiliHMT,DIRECT", "RULE-SET,ProxyGFWlist,PROXY");
  before("RULE-SET,Microsoft,DIRECT", "RULE-SET,ProxyGFWlist,PROXY");
  before("RULE-SET,ProxyGFWlist,PROXY", "RULE-SET,Scholar,DIRECT");
  before("RULE-SET,Scholar,DIRECT", "GEOSITE,category-scholar-!cn,DIRECT");
  before("GEOSITE,category-scholar-!cn,DIRECT", "GEOSITE,cn,DIRECT");
  before("GEOSITE,cn,DIRECT", "GEOIP,CN,DIRECT");
  before("GEOIP,CN,DIRECT", "MATCH,PROXY");
});

const listEntries = name => readFileSync(new URL("./" + name + ".list", import.meta.url), "utf8").trim().split(/\r?\n/);

test("the two custom lists share a repository and have no duplicate entries", () => {
  const providers = read(uri("US"))["rule-providers"];
  assert.equal(providers.Direct.url, providers.Proxy.url.replace(/Proxy\.list$/, "Direct.list"));
  for (const name of ["Direct", "Proxy"]) {
    const entries = listEntries(name);
    assert.equal(new Set(entries).size, entries.length);
  }
});

test("international site patterns match only the intended entry points", () => {
  const patterns = listEntries("Proxy").filter(line => line.startsWith("DOMAIN-REGEX,"))
    .map(line => new RegExp(line.slice("DOMAIN-REGEX,".length)));
  const hits = host => patterns.filter(pattern => pattern.test(host)).length;
  for (const site of ["hp", "msn", "nvidia", "paypal", "xbox"]) {
    for (const prefix of ["", "www."]) assert.equal(hits(prefix + site + ".com"), 1);
    for (const host of ["support." + site + ".com", "www." + site + ".cn", site + ".com.example.org"]) {
      assert.equal(hits(host), 0, host);
    }
  }
  for (const host of ["apps.apple.com", "music.apple.com", "www-redirect.ext.hp.com"]) assert.equal(hits(host), 1);
  for (const host of ["apple.com", "www.apple.com", "www8.hp.com", "wwwXmsn.com"]) assert.equal(hits(host), 0);
});

test("no empty groups or dangling references for atypical regions", () => {
  const c = read(uri("Berlin DE") + "\n" + uri("Unknown Route"));
  assert.deepEqual(c.proxies.map(n => n.name), ["DEU🇩🇪1"]);
  assert.deepEqual(group(c, "Auto (DEU)").proxies, ["DEU🇩🇪1"]);
  const valid = new Set(["DIRECT", ...c["proxy-groups"].map(g => g.name), ...c.proxies.map(n => n.name)]);
  for (const g of c["proxy-groups"]) assert.ok(g.proxies.length && g.proxies.every(n => valid.has(n)));
  assert.deepEqual(c["proxy-groups"].map(g => g.name),
    ["PROXY", "Auto", "DEU🇩🇪", "Auto (DEU)"]);
});

test("only flagged or coded nodes appear in profiles and groups", () => {
  const labels = ["HK01", "Hong Kong Premium", "🇭🇰", "Hong Kong Premium", "HKG", "", "ZZ", "XYZ", "123"];
  const yaml = "proxies:\n" + labels.map(name =>
    "  - {name: '" + name + "', type: vmess, server: test.example, port: 443, uuid: dummy}").join("\n");
  const links = encode64(labels.map(name => uri(name)).join("\n"));
  const names = ["HKG🇭🇰1", "HKG🇭🇰2", "HKG🇭🇰3"];
  for (const input of [yaml, links]) {
    const c = read(input);
    assert.deepEqual(c.proxies.map(p => p.name), names);
    for (const key of ["Auto", "Auto (HKG)"]) {
      assert.deepEqual(group(c, key).proxies, names);
    }
    assert.deepEqual(group(c, "HKG🇭🇰").proxies, ["Auto (HKG)", ...names]);
    assert.deepEqual(group(c, "PROXY").proxies, ["Auto", "HKG🇭🇰", ...names, "DIRECT"]);
  }
});

test("each ISO region has exactly one selector with its own automatic option", () => {
  const c = read(regions.map(([cc]) => uri(cc)).join("\n"));
  const groups = c["proxy-groups"];
  const main = group(c, "PROXY");
  const all = group(c, "Auto");
  assert.equal(new Set(groups.map(g => g.name)).size, groups.length);
  assert.equal(groups.filter(g => !g.hidden).length, regions.length + 1);
  assert.equal(main.proxies.length, regions.length * 2 + 2);
  for (const [, iso] of regions) {
    const name = prefix(iso);
    const selector = group(c, name);
    assert.equal(selector.type, "select");
    assert.ok(main.proxies.includes(name));
    const auto = group(c, "Auto (" + iso + ")");
    assert.deepEqual(selector.proxies, [auto.name, name + "1"]);
    assert.deepEqual(auto, { ...all, name: auto.name, hidden: true, proxies: [name + "1"] });
    assert.ok(!main.proxies.includes(auto.name));
  }
});

test("bad bodies never yield a blank profile", () => {
  for (const data of ["", "%%%", "proxies: []", uri("Traffic left 30GB"), "vmess://no", "<html>"]) {
    assert.throws(() => convert(data));
  }
});
