# Sources and reuse

[Download the review register](../api/v1/rights.json) · [Read all notices](../NOTICES.txt) · [Review a contribution](./contribute.md)

The 29 December 2026 snapshot uses the following inputs. The register identifies each file, source, revision or date, digest and permission. Preserve the notices when you copy the data.

## Included sources

| Input | Rights and use |
| --- | --- |
| [models.dev](https://github.com/anomalyco/models.dev/blob/ec593eac14bb46d0c364e95b0178398b7ec53fa8/LICENSE) | MIT. Catalog specifications and prices, normalized by deployment. Keep the copyright and permission notice. |
| [FreeLLMAPI](https://github.com/nglmercer/freellmapiV2/blob/659f2d41c7fcebd018585422bbfd59322e325e5c/LICENSE) | MIT. Historic provider and model IDs. Preserve the upstream notice. |
| [llm-bench-data](https://github.com/Jwrede/llm-bench-data/blob/a8f21b9b7ed4596e270c86aec83f87406e79ef85/README.md#license) | CC0 1.0. Independent, short OpenRouter probes. We dropped error messages, filtered samples and calculated medians. |
| [LiveBench](https://livebench.ai/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) for [published results](https://github.com/LiveBench/LiveBench/issues/558#issuecomment-7287055599). We selected scores, added release labels, normalized column names and linked matching references. Credit the project and keep links and changes. |
| [OpenEvals](https://huggingface.co/datasets/OpenEvals/leaderboard-data/blob/d22dd54c048ab6753b37fcb594deca3013de4886/README.md) | MIT per the dataset card. Selected percentages only. Preserve OpenEvals credit and the included MIT text. |
| [Google Research IFEval](https://github.com/google-research/google-research/blob/e6890f85757dd84e27ca6df2dd30651dafad28e0/LICENSE) | Apache-2.0. We kept 24 prompts unchanged and added scores, settings and test answers. Preserve the license and change description. |
| Model Index experiments | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) for our original measurement records where rights apply. Cite Model Index contributors and the revision, and record changes. Generated answers are unverified examples. |

### What to preserve

1. Keep the [notices](../NOTICES.txt) and the [rights register](../api/v1/rights.json) with a mirror. The original implementation is licensed under Apache-2.0.
2. Give attribution at the point of use, including the publisher, canonical URL, license and material edits. Retain release-specific links when showing scores.
3. Check a provider's current terms before calling its service. A catalog listing grants no API access, free quota, logo rights or license to use a model.

## Exclusions

We excluded the direct Groq limits and speed tables, the DeepInfra and Cerebras API snapshots, the Hugging Face Router feed and five model-card comparisons from DeepSeek, Z.ai and Qwen. We found restrictions or could not establish redistribution rights for all of the material. See the excluded entries in the register for the source links and reasons. The provider name can still occur in a separately licensed database.

Contributors may submit a URL and their own summary for review. A submission stays private until a reviewer checks the rights to the exact fields, release and redistribution method. Clear permission and a separate reviewed change are required for the public snapshot.
