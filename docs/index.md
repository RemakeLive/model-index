# Static API

<a href="../" target="_self">Browse deployments</a> · [Download JSON](../api/v1/index.json) · [Benchmark guide](./benchmarks.md) · [Manifest](../api/v1/manifest.json) · [JSON Schema](../api/v1/schema.json)

A deployment is one exact model ID at one provider. A listing can be deprecated, limited to an account, or left over from an earlier inventory. Check the [evidence](./evidence.md) before routing a request.

The current release has no vendor rates with documented redistribution permission. In `benchmarks.json`, `advertised.rows` is empty and `advertised.url` is null. Use `measurements.json` for eligible observed timings. For redistribution, keep [the rights register](../api/v1/rights.json) and [the full notices](../NOTICES.txt) with the files.

## Read a snapshot

Serve the built directory over HTTP. From the directory page, run this JavaScript in a browser with Web Crypto available.

```js
const get = async path => {
  const response = await fetch(path)
  if (!response.ok) throw Error(String(response.status))
  return response
}
const api = './api/v1/'
const manifest = await (await get(api + 'manifest.json')).json()
if (manifest.version !== '1.0.0') throw Error('Unsupported schema')
const bytes = await (await get(api + 'index.json')).arrayBuffer()
const digest = await crypto.subtle.digest('SHA-256', bytes)
const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
if (hex !== manifest.sha256) throw Error('Snapshot mismatch')
const index = JSON.parse(new TextDecoder().decode(bytes))
const routes = index.deployments.filter(d => d.provider === 'openrouter' && d.tokensPerSecond != null)
console.table(routes.map(d => ({ id: d.modelId, speed: d.tokensPerSecond, firstTokenMs: d.ttftMs })))
```

## Contract

| Resource | Contents |
| --- | --- |
| `api/v1/manifest.json` | Schema version, data revision, SHA-256 of exact index bytes, byte count, inventory and coverage |
| `api/v1/index.json` | Sources, conservative identity count and deployments in stable order |
| `api/v1/schema.json` | JSON Schema draft 7 for the response |
| `api/v1/benchmarks.json` | Task-specific results for OpenEvals and LiveBench |
| `api/v1/measurements.json` | Daily route medians, rejected sample counts and eligibility |
| `api/v1/rights.json` | Publisher credits, terms, notices and excluded sources |
| `api/v1/cpu.json` and `api/v1/ifeval.json` | Archived CPU and instruction-following experiments |

See [Sources and reuse](./sources.md) before mirroring any file. Use a reviewed Git commit to pin all files together. The revision hashes the normalized payload and excludes the revision field. The manifest checksum includes the file's formatting. A hash detects a mixed snapshot. Verify publisher identity separately. Validate the schema before replacing a known good local copy.

## Identity and links

The deployment `id` is the lowercase SHA-256 of the UTF-8 JSON serialization of `[provider, modelId]` without spaces. Preserve case, slashes, punctuation and provider suffixes. Open `#model/<id>` on the directory page to inspect a deployment.

The `model` grouping uses an explicit source reference, otherwise a deployment-specific ID. Two providers can share a model. Different source namespaces can still describe the same weights. Counts measure catalog identities. Exact ID reuse across time is resolved by pinning a snapshot. This API does not execute inference.

[First-party CPU measurement protocol and raw results](./cpu.md)

[IFEval pilot, strict checks and provenance](./ifeval.md)
