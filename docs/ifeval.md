# IFEval pilot

<a href="../#quality/ifeval" target="_self">Open the pilot</a> · [Run data and replies](../api/v1/ifeval.json) · [SHA-256 manifest](../api/v1/manifest.json)

We ran the same 24 prompts, containing 36 verifiable instructions, once per model. This is a short-form pilot with a forced audit item. The scores describe these specific quantized models, this sample and this generation budget. They cannot be compared to the full 541-prompt leaderboard. The scorers check formal requirements. A response can pass while being repetitive, factually wrong or incomplete.

## Dataset and correction

[IFEval by Zhou et al. (2023)](https://arxiv.org/abs/2311.07911) is distributed under [Apache 2.0](https://huggingface.co/datasets/google/IFEval/blob/966cd89545d6b6acfd7638bc708b98261ca58e84/README.md). The [DeepMind gBench notes](https://github.com/google-deepmind/gbench/blob/2bbf4a36407b374f7ba1f4cb78e0c8f1129536ee/docs/evals/ifeval.md) document a discrepancy at key 2785. The pinned mirror asks for at least one placeholder. Its checker expects at least three. The [June 2024 correction](https://github.com/google-research/google-research/commit/26d8ccdab6fec61b5c83ad6327ea8bda9e580288) updates the prompt to require three.

We inspected the input files without generating responses for the full dataset. Parsing the two JSONL sources exposed exactly one different record. Correcting that phrase makes the records identical. The original file at the fix and the file at our [scorer revision](https://github.com/google-research/google-research/tree/e6890f85757dd84e27ca6df2dd30651dafad28e0/instruction_following_eval) have the same SHA-256, `67ffeee0fcb87c317c5b08a2de85557b4a7e96ada6178aa645b4954fe4b53d49`. We selected prompts from the corrected file verbatim.

## Selection before inference

1. Start with the 541 upstream records. Exclude keys 1122 and 1129 because the upstream checker substitutes random letters for punctuation. Use at most 320 UTF-8 bytes per prompt. Exclude explicit minimums over 100 words or 10 sentences in the instruction arguments. This leaves 429 eligible prompts and favors short tasks.
2. Include 2785 first to exercise the corrected case. Sort the rest by the hexadecimal SHA-256 of the UTF-8 text `model-index/ifeval/v1:` followed by the decimal key. Take the first 23. All four models use the same order.
3. Use the original instruction IDs and arguments. No prompt is removed in response to a bad answer, a length stop or a low score.

## Runtime

- Linux x86-64 cloud CPU, llama.cpp b7700 (707cbafca), three inference threads, three batch threads, eight parallel slots with 1,024 tokens apiece and no GPU layers. The process talks only to its own loopback server during inference. Prompts use fresh context with prompt caching disabled. This is a separate workload from the [CPU speed test](./cpu.md).
- All four GGUF files use Q4_K_M. The two SmolLM2 conversions are from bartowski. Both Qwen2.5 conversions are from Qwen. Each repository identifies its license as Apache-2.0. The 1.5B model is a larger reference, with no performance advantage assumed. The raw report records each repository, immutable revision, file, size and SHA-256.
- One user message with the same explicit ChatML wrapper for every model, no system prompt, greedy temperature 0, seed 42, EOS enabled and a maximum of 256 generated tokens. The JSON string below uses `\n` for a newline. Replace `{}` with the unchanged prompt.

```json
"<|im_start|>user\n{}<|im_end|>\n<|im_start|>assistant\n"
```

Model output is untrusted text. Inspect it as text only. Batching, floating point behavior and hardware can change a regenerated answer. The saved replies make it possible to reproduce the scoring without a second inference run.

## Scoring

The runner imports the four verified upstream Python files without editing them. It calls `test_instruction_following_strict` on the raw reply, without stripping it first. It seeds langdetect at zero and uses the pinned English NLTK punkt_tab data. No LLM acts as a judge. We do not report loose scores.

Before generation the runner checks three controls for 2785. Three markdown highlights plus three bracketed placeholders must pass both checks. The same highlights with only one placeholder must fail only the second. Plain text without either must fail both. The runner stops if a control fails.

- Prompt strict equals the number of responses passing every instruction divided by the number of scored responses.
- Instruction strict equals the number of individual checks passed divided by the number of checks across scored responses. The denominator can differ from the number of prompts.
- A capped response is scored exactly as received. An empty response fails its checks. A runner error has no score and is excluded from both denominators. Zero scored attempts display a dash. The response inspector reports cap hits independently of success.

## Reproduce or verify

Use Python 3.12 in a clean environment from the source root. Keep caches outside the project. The verification command downloads only pinned public inputs, checks their hashes and replays the official scorer over the saved pilot. It does not load model weights. Omit `--fetch` once the cache is ready.

```sh
python3.12 -m venv ../ifeval-env
. ../ifeval-env/bin/activate
python -m pip install -r ifeval/requirements.txt
python -B ifeval/pilot.py --cache ../ifeval-cache --fetch --verify public/api/v1/ifeval.json
IFEVAL_CACHE=../ifeval-cache python -B -m unittest discover -s ifeval -v
```

To reproduce only the fixed pilot on a compatible Linux x86-64 host, supply a fresh output path. The command also downloads and verifies the pinned Linux engine and model files, about 2 GB in total. The runner has no full-dataset switch. A partial checkpoint does not constitute a complete report.

```sh
python -B ifeval/pilot.py --cache ../ifeval-cache --weights ../cpu-cache --fetch --out ../pilot-reproduction.json
```

The source cache pins are in `ifeval/pins.json`, the shared weight pins in `cpu/pins.json` and the Python package versions in `ifeval/requirements.txt`. The API manifest includes a dedicated checksum for `ifeval.json`. Use `bun run validate` for offline integrity and count checks. It does not execute a model or the Python scorer.
