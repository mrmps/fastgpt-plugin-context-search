# Context.dev Search for FastGPT

An optional community-maintained web-search tool for FastGPT agents and workflows. It requests query-relevant Highlights by default and keeps search descriptions separate from page passages.

## Setup

Configure `apiKey` in the plugin's secret settings using your [Context.dev account](https://context.dev). The field is marked as a secret in the native configuration. Requests consume your Context.dev account credits, including Highlights usage; a Marketplace platform fee does not describe the upstream API cost.

| Input | Behavior |
| --- | --- |
| `query` | Required search query, up to 500 characters. Search operators are passed through. |
| `resultCount` | Optional result count, 1–100; defaults to 10. |

The response contains `results` and an explicit `partial` flag. Each result preserves `title`, `url`, `description`, `highlights` and `highlightsStatus`. Highlights are returned only for `SUCCESS`; unavailable passages remain an empty array, and the search description remains in its own field. Unknown future outcome codes become `UNKNOWN` without echoing provider diagnostics. Highlights are discovery passages, not a verified fresh full-page read.

Requests use the fixed `https://api.context.dev/v1/web/search` endpoint with a 30-second deadline, no automatic retries and no redirects. Response bodies are limited to 2 MiB. Failures retain HTTP status in safe messages without returning provider bodies or transport causes.

## Development and packaging

The registry pins a reviewed commit on `codex/context-search`; this fork's `main` remains the original upstream reference. To check out Context source explicitly:

```sh
git clone --branch codex/context-search https://github.com/mrmps/fastgpt-plugin-context-search.git
cd fastgpt-plugin-context-search
corepack pnpm install --frozen-lockfile
corepack pnpm run type-check
corepack pnpm test
corepack pnpm run build
corepack pnpm run check
corepack pnpm run pack
```

Requires Node.js >=22.18.0 and pnpm 10.28.2. The package is `contextSearch.pkg`. Its native runtime requires the declared external `@fastgpt-plugin/sdk-factory` dependency. Tests use synthetic credentials and mocked responses; live verification must use an authorized key through the native tool entrypoint. Never place a real key in CLI arguments, committed files or logs.

## 中文

用于 FastGPT 智能体和工作流的可选社区搜索工具，默认请求与查询相关的 Highlights 片段。请在插件密钥配置中填写 Context.dev API 密钥；请求会消耗你的账户额度。`query` 为最多 500 个字符的搜索词，`resultCount` 可选，范围 1–100，默认 10。输出保留来源链接、独立的搜索摘要、Highlights 片段及状态，并通过 `partial` 标记不完整结果。不可用的片段不会被搜索摘要冒充。此插件不会更改 FastGPT 的现有工具或默认设置。

## License and attribution

Based on the [DeepSeek Search community plugin](https://github.com/c121914yu/fastgpt-plugin-deepseek-search) under Apache-2.0. Context.dev names and logo belong to their owner. Packaged license and dependency notices are retained under `assets/licenses/`; the FastGPT SDK is supplied externally by the runtime.
