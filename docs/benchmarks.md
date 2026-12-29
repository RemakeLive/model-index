# Benchmark guide

[Benchmark JSON](../api/v1/benchmarks.json) · [Schema](../api/v1/benchmarks.schema.json) · [Manifest](../api/v1/manifest.json)

## Compare like with like

1. In **Quality**, choose an evaluation source and exactly one dated metric. Select a row to see the tested configuration, other results, dataset link and matching model references. A rank belongs to that source and metric. Ties share rank. Scores use the source's 0–100 scale and can include partial credit.
2. In **Speed**, choose a publisher and compare medians for exactly matched OpenRouter routes. Speed and latency use logarithmic axes. The quality axis uses a linear scale.
3. In **Overview**, the price and quality chart includes positive output rates on non-deprecated routes with exactly one matching score for the chosen task. The x-axis uses a log price scale. The step line traces the highest visible model score at or below each budget. It ignores input charges and measures a single task. Coincident positions of one color share a marker. Arrow keys step through every qualifying route. A point combines a listed price with a model result and does not assert that the deployment achieved this score. The legend controls the chart only.
4. Select up to four routes. **Compare** offers shortlists ordered by median output speed, median latency or listed output price among eligible measured routes. You can also search the entire catalog. The comparison estimates base token cost at your workload, checks known limits and shows scores within the selected source and release.

A score counts a result for one task in one evaluation. An evaluation has a source, subject and configuration. Two evaluations can involve the same model. Several deployments can reference one model. An unmatched subject stays visible in Quality. No general-purpose intelligence score is computed.

## Contribute a source

Use [Contribute evidence](./contribute.md) to submit one observation or a spreadsheet extract to the private review queue. The original source must identify the metric, release, method and evidence location. The archived CPU tests and the short IFEval pilot cannot establish general quality.

## Data and attribution

- [LiveBench](https://livebench.ai/) results, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) per [the project](https://github.com/LiveBench/LiveBench/issues/558). The CSV columns are labeled by task and release and linked to model references when available. The January, June and December 2026 releases use separate metrics. The source protocol identifies fallbacks and an excluded malformed row.
- [OpenEvals](https://huggingface.co/datasets/OpenEvals/leaderboard-data) is a March 2026 snapshot labeled MIT by the dataset card. We selected percentage-valued tasks and kept the original Hub IDs as evaluation labels. Without a verified match, their catalog links stay empty. Conditions may vary between submissions. Individual benchmarks have separate terms.

## Seven days of route measurements

[Jonathan Wrede’s llm-bench-data](https://github.com/Jwrede/llm-bench-data/tree/a8f21b9b7ed4596e270c86aec83f87406e79ef85) supplies CC0 short requests through OpenRouter. The upstream provider field describes the wire protocol. Only the exact route slug links a sample to a deployment. We examined 2,520 attempts from 22 through 28 December 2026 UTC.

The publisher describes a 20-token cap. Some records exceed it. We exclude errors, nonpositive TTFT or rate, token counts outside 2–20, and measured decode intervals shorter than 50 milliseconds, in that order. A very short interval can turn buffering or clock granularity into a misleadingly large rate. We retain a degraded response if it passes the same checks. Out of 829 accepted samples, 801 cover ten routes with at least five accepted observations across at least three distinct UTC days. These thresholds are our release policy. They do not guarantee statistical significance or remove selection bias.

For each eligible route, take the separate medians of the paired first-token times and reported generation rates and round to two decimals. A day can have fewer than five samples. The daily map uses the same checks and leaves unobserved days blank. The filtered view gives each eligible route one vote in each median across routes. The [audit file](../api/v1/measurements.json) includes withheld route counts and eligibility. Inspect the sample counts before comparing two routes. Network overhead, buffering and short outputs limit what this tells us about sustained inference.

Use [Sources and reuse](./sources.md) for redistribution terms and exclusions.

## Verify a snapshot

Validate both JSON files against their respective schemas. Compare the raw bytes with the SHA-256 digests in the manifest, then require `benchmarks.catalogRevision === index.revision`. Join a deployment's `model` to an evaluation's `refs` by exact equality. Choose the metric by suite and metric ID. Check `scores` for that key because zero is valid. A row URL overrides the general suite URL for provenance.

The application runs without an inference API. A new source needs an explicit review of the license, original values, IDs, methodology, timestamps and missing data before it can be incorporated.
