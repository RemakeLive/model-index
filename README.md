# Model Index

Find a model at a specific provider, compare its limits and costs, and trace each reported value to its source. The directory works from versioned JSON files. You can read the data and contribute evidence without an API key or a model download.

[Use the API](docs/index.md) · [Read the evidence](docs/evidence.md) · [Compare benchmarks](docs/benchmarks.md) · [Contribute a source](docs/contribute.md)

![Model Index overview with a searchable deployment directory and benchmark results](docs/images/overview.png)

*The chart combines [LiveBench results](https://livebench.ai/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) with listed prices from models.dev. We selected a task, linked model references and plotted the best visible result by price. See [source credits and changes](THIRD_PARTY.md).*

## What the numbers mean

A **deployment** is the exact pair of provider and model ID. The same model can have many deployments, with different prices, limits and speeds. Provider names include routers and plan-specific catalogs.

The [December 29, 2026 release candidate](public/api/v1/manifest.json) contains **10,908 deployments**, **333 provider namespaces** and **1,827 catalog identities**. The same weights can have more than one identity. There are 623 deprecated listings. Missing facts remain unknown.

| Evidence | What is included |
| --- | --- |
| Catalog | 10,880 models.dev listings plus 28 additional historical FreeLLMAPI IDs. Check each field's source and date. |
| Quality | 4,817 task scores from 301 evaluations in LiveBench and OpenEvals. Compare within one release, task and configuration. |
| Speed | 801 accepted short probes on ten eligible OpenRouter routes. Inspect [coverage and exclusions](docs/benchmarks.md) before interpreting the medians. |
| Research archive | 72 CPU samples and an IFEval pilot using 24 prompts on four models. Neither establishes a general quality ranking. |

Read the [redistribution review](THIRD_PARTY.md) and [machine-readable permissions](public/api/v1/rights.json). Direct provider feeds and publisher comparison tables without clear distribution rights have been omitted. No confirmed free-plan entitlement appears in this snapshot.

## Run the directory

Use Bun 1.5.0 and Node.js 24. Install dependencies from the repository root. The initial install needs the npm registry and the pinned WindRust and VizePress release assets on GitHub.

```sh
bun install --frozen-lockfile
bun run build
bun run preview --host 127.0.0.1
```

Open the address printed by Vite. The build validates the checked-in snapshot, then creates the Vue directory and VizePress documentation in `dist/`. It does not refresh sources or run inference.

| Goal | Command or guide | What runs |
| --- | --- | --- |
| Edit the interface | `bun run dev` | Vite with Vue, Vize and WindRust |
| Inspect a read-only build | `bun run preview` | Static files from `dist/` |
| Accept evidence privately | [Configure the inbox](CONTRIBUTING.md#private-cloud-inbox) | Bun and a separate SQLite queue behind access control |
| Verify a change | [Run the checks](CONTRIBUTING.md#checks) | Snapshot checks, types, unit tests and browser tests |

For static hosting under a prefix, build with a trailing slash such as `SITE_BASE=/model-index/ bun run build` and serve the contents of `dist/` at that prefix. Static hosting cannot receive submissions.

## Use the data directly

The [v1 API](public/api/v1/) ships in the repository. Pin a reviewed commit and read [manifest.json](public/api/v1/manifest.json) first. Verify each payload against its SHA-256 digest before joining datasets.

| File | Purpose |
| --- | --- |
| [index.json](public/api/v1/index.json) · [schema](public/api/v1/schema.json) | Deployments, field-level source IDs, source dates and competing observations |
| [benchmarks.json](public/api/v1/benchmarks.json) · [schema](public/api/v1/benchmarks.schema.json) | Task scores, evaluation conditions, exact identity references and notices |
| [measurements.json](public/api/v1/measurements.json) | Raw attempt counts, exclusions, eligibility and daily medians |
| [rights.json](public/api/v1/rights.json) | Per-source licenses and notices |
| [cpu.json](public/api/v1/cpu.json) · [ifeval.json](public/api/v1/ifeval.json) | Archived samples, responses, settings and limitations |

To inspect the provenance of a price, find the deployment, look up `evidence.inputUsd` and match that source ID in `sources`. The [API guide](docs/index.md) includes a browser example and integrity check.

## Contribute and review

In a private preview with the inbox enabled, open **Contribute** or start from a deployment. Submit one public source for up to 100 rows, with the exact release, method and location of each value. A receipt confirms delivery. A reviewer checks the source before proposing a catalog change.

For code or data changes, read [CONTRIBUTING.md](CONTRIBUTING.md). The [FreeLLMAPI integration proposal](INTEGRATION.md) describes a possible downstream adapter. The two projects remain independent.

## Security and rights

Original software and documentation use [Apache-2.0](LICENSE). Original data contributions are available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) to the extent the project holds rights. Third-party data, fonts and libraries retain their own terms. Keep [NOTICE](NOTICE), [third-party attribution](THIRD_PARTY.md) and applicable license files with a release.

Read the [security guide](SECURITY.md) before hosting the inbox. The static build is read-only. Submissions and reviewer decisions stay outside the repository and generated files.
