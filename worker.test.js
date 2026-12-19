import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "yaml";
import sources from "./subscriptions.json" with { type: "json" };
import { handle } from "./worker.js";
import { encode64, decode64 } from "./formatter.js";

const providers = Object.entries(sources);
const [firstName, firstTemplate] = providers[0];
const base = "/" + firstName;
const req = (path, method = "GET") => new Request("https://worker.example" + path, {method});
const sample = encode64("hy2://test@node.example:1234#HKG");
const usage = "upload=10; download=20; total=100; expire=1820000000";

test("subscription templates use HTTPS and one token placeholder", () => {
  for (const [key, template] of providers) {
    assert.match(key, /^(?!\.{1,2}$)[A-Za-z0-9._-]+$/);
    const url = new URL(template);
    assert.equal(url.hash + url.username + url.password, "");
    assert.match(template, /^https:\/\/[^/<>]+\/[^<>]*<token>[^<>]*$/);
  }
});

test("request routing and isolation before any network activity", async () => {
  let calls = 0;
  let unknown = "missing";
  while (Object.hasOwn(sources, unknown)) unknown += "_";
  for (const [path, code] of [["/",404],[base + "/",404],[base,404],
    [base + "/%ZZ",400],[base + "/%2Fetc",400],[base + "/a%5Cb",400],[base + "/%00",400],
    [base + "/%20",400],["/" + unknown + "/first",404],[base + "/first?url=test",400],[base + "/first/extra",404]]) {
    assert.equal((await handle(req(path), () => calls++)).status, code);
  }
  assert.equal((await handle(req(base + "/first","POST"), () => calls++)).status, 405);
  assert.equal(calls, 0);
});

test("dynamic GET uses the correct template and emits base64 YAML", async () => {
  const path = base + "/first";
  for (const [body, name] of [
    [sample, "HKG🇭🇰1"],
    ["proxies: [{type: vmess, name: 🇯🇵 Free-Japan1, server: test.example, port: 443, uuid: dummy}]", "JPN🇯🇵1"]
  ]) {
    const res = await handle(req(path), (url, opts) => {
      assert.equal(url, firstTemplate.replace("<token>", "first"));
      assert.equal(opts.redirect, "manual");
      return new Response(body, {headers:{"Subscription-Userinfo":usage,"Set-Cookie":"private"}});
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Subscription-Userinfo"), usage);
    assert.equal(res.headers.has("Set-Cookie"), false);
    assert.match(res.headers.get("Cache-Control"), /no-store/);
    const text = decode64(await res.text());
    const config = parse(text);
    assert.equal(config.proxies[0].name, name);
    const region = name.slice(0, -1);
    const groups = config["proxy-groups"];
    assert.deepEqual(groups[0].proxies, ["Auto", region, name, "DIRECT"]);
    assert.deepEqual(groups.find(g => g.name === region).proxies, ["Auto (" + name.slice(0, 3) + ")", name]);
    assert.equal(config.rules.at(-1), "MATCH,PROXY");
    const plain = await handle(req(path + "?format=yaml"), () => new Response(body));
    assert.equal(await plain.text(), text);
  }
});

test("Clash clients receive a YAML mapping while browsers keep Base64 unless overridden", async () => {
  for (const [agent, query, yaml] of [
    ["clash-verge/v2.4.0", "", true],
    ["Clash.Meta/1.18", "", true],
    ["mihomo/1.19", "", true],
    ["FlClash/0.8", "", true],
    ["Mozilla/5.0", "", false],
    ["Mozilla/5.0", "?format=yaml", true],
    ["clash-verge/v2.4.0", "?format=base64", false]
  ]) {
    for (const [provider] of providers) {
      const request = req("/" + provider + "/demo" + query);
      request.headers.set("User-Agent", agent);
      const res = await handle(request, () => new Response(sample, {headers: {"Subscription-Userinfo": usage}}));
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("Subscription-Userinfo"), usage);
      const body = await res.text();
      const config = parse(yaml ? body : decode64(body));
      assert.ok(Array.isArray(config.proxies), agent + query);
      assert.equal(config["proxy-groups"][0].name, "PROXY");
      assert.equal(res.headers.get("Content-Type"), yaml ? "text/yaml; charset=utf-8" : "text/plain; charset=utf-8");
      assert.equal(res.headers.get("Vary"), "User-Agent");
    }
  }
});

test("Clash receives validated usage outside both kinds of profiles and unmarked entries are discarded", async () => {
  const labels = ["Traffic left: 190.16 GB", "Next reset: 15 days", "Expiry: 2027-09-01", "Total traffic: 300 GB", "🇭🇰Hong Kong"];
  const links = labels.map(label => "hy2://test@node.example:1234#" + encodeURIComponent(label));
  const yaml = "proxies:\n" + labels.map(label =>
    "  - {name: '" + label + "', server: node.example, type: hysteria2, port: 1234, password: test}").join("\n");
  const headers = {
    "subscription-userinfo": "Total=100; Download=20;UPLOAD = 10; expire=1820000000;",
    "Profile-Update-Interval": "12", "Profile-Web-Page-Url": "https://private.example"
  };
  for (const input of [encode64(links.join("\n")), yaml]) {
    for (const suffix of ["", "?format=yaml"]) {
      const res = await handle(req(base + "/demo" + suffix), () => new Response(input, {headers}));
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("Subscription-Userinfo"), usage);
      assert.equal(res.headers.get("Profile-Update-Interval"), "12");
      assert.equal(res.headers.has("Profile-Web-Page-Url"), false);
      const body = await res.text();
      const text = suffix ? body : decode64(body);
      assert.doesNotMatch(text, /traffic|reset|expiry|1820000000|190\.16/i);
      const config = parse(text);
      assert.deepEqual(config.proxies.map(p => p.name), ["HKG🇭🇰1"]);
      assert.deepEqual(config["proxy-groups"][1].proxies, ["HKG🇭🇰1"]);
    }
  }
});

test("invalid metadata is dropped without losing usable nodes or guessing usage", async () => {
  const input = encode64("hy2://fake@node.example:1234#" + encodeURIComponent("Traffic left: 2 GB") + "\n" + decode64(sample));
  for (const value of ["", "total=100", usage + "; total=200", usage + "; token=private",
    usage.replace("10;", "-1;"), usage.replace("20;", "2.5;"), usage.replace("20;", "NaN;"),
    usage.replace("100;", "1;"), usage.replace("100;", "9007199254740993;"),
    usage.replace("1820000000", "1820000000000"), usage.replace("1820000000", "1234")]) {
    const res = await handle(req(base + "/demo"), () => new Response(input, {
      headers: {"Subscription-Userinfo": value, "Profile-Update-Interval": "-1"}
    }));
    assert.equal(res.status, 200);
    assert.equal(res.headers.has("Subscription-Userinfo"), false);
    assert.equal(res.headers.has("Profile-Update-Interval"), false);
    assert.equal(parse(decode64(await res.text())).proxies.length, 1);
  }
});

test("zero limits and valid past expiry are preserved", async () => {
  for (const value of ["upload=1; download=2; total=0; expire=0", "upload=0; download=100; total=100; expire=1600000000"]) {
    const res = await handle(req(base + "/demo"), () => new Response(sample, {
      headers: {"Subscription-Userinfo": value}
    }));
    assert.equal(res.headers.get("Subscription-Userinfo"), value);
  }
});

test("concurrent requests to the same provider use independent tokens and responses", async () => {
  const tokens = ["alice", "bob", "alice"];
  for (const [provider, template] of providers) {
    const results = await Promise.all(tokens.map(async token => {
      const response = await handle(req("/" + provider + "/" + token), source => {
        assert.equal(source, template.replace("<token>", token));
        return new Response(encode64("hy2://" + token + "@node.example:443#HKG"));
      });
      return parse(decode64(await response.text())).proxies[0].password;
    }));
    assert.deepEqual(results, tokens);
  }
});

test("escaped token stays in one component and inbound credentials stay local", async () => {
  const segment = "a%2Bb%26x%3D1%3F%23%25";
  for (const [name, template] of providers) {
    const expected = template.replace("<token>", segment);
    const request = req("/" + name + "/" + segment + "?format=yaml");
    request.headers.set("Authorization", "Bearer test");
    request.headers.set("Cookie", "session=test");
    let captured;
    const result = await handle(request, (source, options) => {
      captured = {source, headers: new Headers(options.headers), cache: options.cache};
      return new Response(sample);
    });
    assert.equal(result.status, 200);
    assert.equal(captured.source, expected);
    assert.equal(captured.headers.has("Authorization"), false);
    assert.equal(captured.headers.has("Cookie"), false);
    assert.equal(captured.cache, "no-store");
  }
});

test("a subscription with no recognized regions returns 502", async () => {
  for (const input of [
    encode64("hy2://test@node.example:443#Tokyo\nhy2://test@node.example:443"),
    "proxies: [{type: vmess, name: Custom Line, server: test.example, port: 443, uuid: dummy}]"
  ]) {
    for (const suffix of ["", "?format=yaml"]) {
      const res = await handle(req(base + "/demo" + suffix), () => new Response(input));
      assert.equal(res.status, 502);
      assert.equal(await res.text(), "Subscription unavailable");
    }
  }
});

test("upstream redirects are rejected without exposing the target", async () => {
  const res = await handle(req(base + "/first"), () => new Response(sample, {
    status: 302, headers: { Location: "https://other.example/first" }
  }));
  assert.equal(res.status, 502);
  assert.equal(res.headers.has("Location"), false);
  assert.equal(await res.text(), "Upstream unavailable");
});

test("no upstream error, token or oversized body in client errors", async () => {
  for (const source of [() => { throw Error("first"); }, () => new Response("first", {status:403}),
    () => new Response("invalid"), () => new Response("a".repeat(2097153))]) {
    const res = await handle(req(base + "/first"), source);
    assert.equal(res.status, 502);
    assert.doesNotMatch(await res.text(), /first/);
  }
});
