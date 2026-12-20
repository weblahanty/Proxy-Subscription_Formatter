# Proxy Subscription Formatter

**English** · [简体中文](#简体中文)

Turn a Clash YAML subscription or a list of proxy links into a Clash/Mihomo profile. The Worker fetches the latest nodes on each request, groups them by region and applies its own routing rules. It also accepts Base64-encoded input.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/weblahanty/Proxy-Subscription_Formatter)

## Quick start

1. Click **Deploy to Cloudflare** above. Sign in, choose a GitHub account for your copy of the repository, review the Worker name and select **Deploy**. The included [Wrangler configuration](wrangler.jsonc) needs no subscription secrets.
2. Copy your Worker's HTTPS address. Use its `workers.dev` hostname or a custom domain you connected to the Worker.
3. Pick the matching URL below. Replace `worker.example.com` with that hostname and `<token>` with the token from your original subscription URL.
4. In Clash Verge, open **Profiles**, paste the complete URL and import it. Select the new profile and open **Proxies → PROXY**.

| Provider | Where to find the token | URL to import |
| --- | --- | --- |
| Jisu | The value of the `token` query parameter | `https://worker.example.com/jisu/<token>` |
| iKuuu | The path segment after `/link/` and before `?` | `https://worker.example.com/ikuuu/<token>` |

Use only the token, without the angle brackets. For example, `/link/demo123?clash=3&extend=1` becomes `/ikuuu/demo123`. The Worker supplies the provider's query parameters.

> **Keep the full URL private.** It contains your provider token. Use a Worker you trust and keep real tokens out of the repository, screenshots and shared logs.

## Choose a node

In `PROXY`, select **Auto** to test all nodes, a region such as **HKG🇭🇰** to narrow the list, or an individual node to connect directly through it. Each region offers its own automatic selection followed by its nodes. **DIRECT** bypasses the proxy.

When a group has multiple traffic rates, it also offers one automatic option per rate, sorted from lowest to highest. **Auto (0.1x)** in `PROXY` tests all 0.1x nodes. **Auto (USA 0.1x)** appears only in **USA🇺🇸** when that region has multiple rates. Unmarked nodes count as 1x and keep their names.

Regions sort alphabetically. Nodes keep their upstream order within each region and receive consecutive numbers, so `USA🇺🇸2` comes before `USA🇺🇸10`. A rate such as `x0.1` appears as `USA🇺🇸2 0.1x`. A node needs a recognized flag or a two- or three-letter region code in its original name.

## Output and troubleshooting

| Request | Response |
| --- | --- |
| User-Agent contains `clash` or `mihomo` | Clash YAML |
| Other clients, including most browsers | Base64-encoded Clash YAML |
| Append `?format=yaml` or `?format=base64` | Force the selected format |

- **Invalid YAML** — Import the URL with `?format=yaml` appended. Base64 mode encodes the entire profile, including groups and rules.
- **404** — The root URL has no homepage. Check the case-sensitive provider name and include the token.
- **502** — Check the original subscription. The Worker rejects redirects, responses over 2 MiB and profiles with no usable nodes.
- **Missing usage or expiry** — The client reads the `Subscription-Userinfo` header. The Worker forwards it only after validating `upload`, `download`, `total` and `expire`. It does not add usage notices as nodes.

## Add a provider

Add an entry to [subscriptions.json](subscriptions.json) in your copy. Use an HTTPS URL with exactly one literal `<token>` placeholder. Keep the existing entries you want, commit the change and redeploy.

```json
{
  "demo": "https://provider.example.com/subscribe?token=<token>"
}
```

The new URL is `https://worker.example.com/demo/<token>`. To change the generated groups or rule download URLs, edit [policy.js](policy.js). The Worker does not load [config.ini](config.ini) at runtime.

---

## 简体中文

[English](#proxy-subscription-formatter) · **简体中文**

这个 Worker 在每次更新订阅时拉取最新节点，按地区分组，并用自己的分流规则生成 Clash/Mihomo 配置。上游可以提供 Clash YAML 或节点链接列表，两种输入都支持 Base64 编码。

[![部署到 Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/weblahanty/Proxy-Subscription_Formatter)

### 部署与导入

1. 点击上方的 **Deploy to Cloudflare** 按钮。登录后，选择用于存放仓库副本的 GitHub 账户，确认 Worker 名称并点击 **Deploy**。仓库已包含 [Wrangler 配置](wrangler.jsonc)，无需在 Cloudflare 中填写订阅密钥。
2. 复制 Worker 的 HTTPS 地址。可以使用默认的 `workers.dev` 域名，也可以使用已绑定的自定义域名。
3. 在下表中找到对应的订阅，将 `worker.example.com` 换成你的 Worker 域名，将 `<token>` 换成从原订阅链接中提取的 Token。
4. 在 Clash Verge 的「订阅」页面粘贴完整链接并导入。选中该配置后，进入「代理」页面，打开 `PROXY` 组。

| 订阅 | Token 的位置 | 导入链接 |
| --- | --- | --- |
| Jisu | 原链接中查询参数 `token` 的值 | `https://worker.example.com/jisu/<token>` |
| iKuuu | 原链接中 `/link/` 之后、`?` 之前的内容 | `https://worker.example.com/ikuuu/<token>` |

替换时去掉尖括号。例如，原链接中的 `/link/demo123?clash=3&extend=1` 对应新链接中的 `/ikuuu/demo123`。Worker 会自动补齐上游需要的查询参数。

> **请保管好完整链接。** 链接中包含你的订阅 Token。请使用自己信任的 Worker，避免把真实 Token 写入仓库、截图或公开日志。

### 选择节点

在 `PROXY` 组中，选择 **Auto** 可对全部节点自动测速，也可以进入 **HKG🇭🇰** 等地区组，或直接选择某个节点。每个地区组的首项是该地区的自动选择，随后列出该地区的全部节点。选择 **DIRECT** 可直连。

当组内有多种流量倍率时，每种倍率都会多一个自动选择项，按倍率从低到高排列。`PROXY` 中的 **Auto (0.1x)** 会在所有地区的 0.1 倍节点中自动选择。美国组有多种倍率时，**Auto (USA 0.1x)** 只出现在 **USA🇺🇸** 组内。未标倍率的节点按 1 倍归类，名称保持不变。

地区按三字码升序排列。同一地区按上游顺序连续编号，因此 `USA🇺🇸2` 排在 `USA🇺🇸10` 前面。原名中的 `x0.1` 等倍率会显示在末尾，例如 `USA🇺🇸2 0.1x`。原名中没有可识别旗帜、两字码或三字码的节点会被过滤。

### 输出格式与常见问题

| 请求方式 | 返回内容 |
| --- | --- |
| User-Agent 包含 `clash` 或 `mihomo` | Clash YAML |
| 其他客户端，包括大多数浏览器 | 经 Base64 编码的完整 Clash YAML |
| 在链接末尾加上 `?format=yaml` 或 `?format=base64` | 强制返回指定格式 |

- **提示 invalid yaml** — 在链接末尾加上 `?format=yaml` 后重新导入。Base64 模式编码的是包含分组和规则的整份配置。
- **返回 404** — 根地址没有首页。请检查订阅名称的大小写，并确认链接包含 Token。
- **返回 502** — 请检查原订阅是否可用。Worker 会拒绝重定向、超过 2 MiB 的响应和没有可用节点的配置。
- **未显示流量或到期时间** — 客户端从 `Subscription-Userinfo` 响应头读取信息。Worker 会校验 `upload`、`download`、`total` 和 `expire` 四个字段，全部通过后才返回该响应头。Worker 不会额外创建流量提示节点。

### 添加订阅源

在自己的仓库中编辑 [subscriptions.json](subscriptions.json)，保留需要的条目并添加新订阅源。地址必须使用 HTTPS，且只包含一个 `<token>` 占位符。提交修改后重新部署。

```json
{
  "demo": "https://provider.example.com/subscribe?token=<token>"
}
```

新增订阅的链接为 `https://worker.example.com/demo/<token>`。如需调整分组或规则下载地址，请修改 [policy.js](policy.js)。Worker 运行时不会读取 [config.ini](config.ini)。
