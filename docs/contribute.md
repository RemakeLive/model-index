# Contribute evidence

<a href="../#contribute" target="_self">Open the contribution form</a>

A contributor needs a public source and a way to find the exact observation. A model download, inference server or paid API is unnecessary. The private preview accepts submissions from people with access to it. A static copy offers a draft download. Only a connected inbox can accept a submission and issue a receipt.

## One table, many observations

1. Use a primary report or dataset where possible. Link the HTTPS page or versioned file without a login, query or fragment. Give the UTC retrieval date and summarize the evidence in your own words. Note the license and immutable revision where available. Do not submit secrets, private logs, personal information or restricted material.
2. Select a single metric and unit. Describe the release, protocol, conditions and limitations. A score must already be a higher-is-better percentage. Do not convert a rank or Elo to a percentage. Keep throughput separate from first-token latency and claims separate from independent measurements.
3. Enter one observation or paste up to 100 spreadsheet rows with five tab-separated columns and no headers. Supply the provider or publisher, exact model ID, revision, reported value and the precise table row, page or JSON path. For a flag, use yes or no. If the revision is unclear, enter unknown. Do not infer it from the display name.
4. Review the preview, then send. Drafts live only in the open form. The server stores a private submission and returns a receipt. Retrying the same normalized batch returns the same ID even if its row order changed. Another source or a conflicting value gets a separate record.

## Redistribution evidence

When you send evidence, you offer your own original observations and notes under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) where you hold rights. Credit will refer to Model Index contributors unless a different credit has been agreed. Third-party results retain the terms set by their original publisher.

Enter the license or reuse URL if you have one. A reviewer checks the original text, its scope and any upstream exceptions. If no grant is known, submit only a link and your own summary. Keep private logs, credentials and personal details out of the form. See [Sources and reuse](./sources.md).

## Review before comparison

The inbox is separate from the versioned catalog. A reviewer must open the source independently, check rights, confirm identity and units, and reproduce the extraction. Reject unsupported claims. Keep unresolved identity, missing settings or conflicting protocols out of comparisons. Link any candidate to an independently reviewed data change with the original source and date. A second person must review the change before release. Counts of submissions, repeated mirrors and reviewer votes cannot establish a score.

## When a new benchmark would be credible

These are proposed acceptance criteria for a future shared evaluation. The archived CPU runs and short IFEval pilot do not qualify.

- Define tasks and failure rules up front. Pin the dataset, license, scorer, template, tools, reasoning budget, seed and output limits. Retain per-item decisions, raw outputs where permitted, timeouts, truncations and sample counts.
- Offer a free hosted way to rerun the scorer from permitted artifacts. Separate replaying a score from repeating inference. Document restricted model access and cost. Mark a result as independently replicated only after another team repeats the run.
- Use disjoint calibration and held-out prompts, audit leakage, and rotate dated releases. Include difficult unseen tasks across model families and sizes. Keep instruction following, reasoning, coding and other capabilities separate.
- Compare against strong existing task-specific benchmarks on matched releases. Pre-register the model panel and criteria for discrimination, rank agreement, uncertainty, saturation and stability across independent runs. Report disagreements and intervals. Correlation alone cannot demonstrate equivalent difficulty or validity.
- Compare provider speed only within a common workload, endpoint, region, load, token definition and measurement window. Include first-token latency and output rate distributions, failure rates and sample counts.

Until those checks are met, keep each result attached to the benchmark and release that produced it. The catalog has no global intelligence rank.
