# Reading evidence

Open any deployment to inspect its sources. Each field that has a value has an entry in `evidence`. Match its ID with the entry in `sources` for the URL, UTC retrieval timestamp, field selector and attribution.

## What each source establishes

- [models.dev](https://models.dev/) supplies catalog specifications and listed prices. We normalize context and output limits in tokens and prices in USD per million tokens. Zero limits are omitted. A listed zero token price cannot establish a free plan.
- The [FreeLLMAPI inventory](https://github.com/nglmercer/freellmapiV2/blob/659f2d41c7fcebd018585422bbfd59322e325e5c/public-index/data/model-index.json) records historical provider and model IDs. Never infer current availability or performance from a historical ID.
- [llm-bench-data](https://github.com/Jwrede/llm-bench-data/tree/a8f21b9b7ed4596e270c86aec83f87406e79ef85) records independent short probes. We join on the exact OpenRouter slug, without copying a measurement to another provider. Read the [timing filters](./benchmarks.md) before interpreting the medians.
- The [quality file](../api/v1/benchmarks.json) records results for a specific subject, task, configuration and release. Multiple deployments can reference the same result. A route can have several candidate scores or none. We never average across tasks or assign a global score.

Missing fields mean unknown. A false flag, a measured zero, omitted evidence and a deprecated listing are different states. A name, speed or price match alone is insufficient to identify a model.

## Conflicts

Provider reports take priority over catalog observations when they exist. The inventory can supply identities only. An independent timing record can add speed and first-token latency only to an existing deployment. Within the same tier, newer retrieval wins, then the source ID. Competing observations are stored in `conflicts` with their own evidence.

Check the [source review](./sources.md) for accepted inputs, restrictions and attribution.
