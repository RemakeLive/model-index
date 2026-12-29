# CPU measurements

<a href="../#speed/cpu" target="_self">Open the comparison</a> · [Raw samples and responses](../api/v1/cpu.json) · [SHA-256 manifest](../api/v1/manifest.json)

## What was measured

Three Q4_K_M instruction models ran on one shared Linux x86-64 cloud VM with an AMD EPYC 9V74 CPU. The VM exposed five logical CPUs with a four-CPU quota and a 16 GiB memory limit. Each run used **one inference thread**, one batch thread, one llama.cpp slot and zero GPU layers. The backend was the Linux x64 build of [llama.cpp b7700](https://github.com/ggml-org/llama.cpp/releases/tag/b7700), MIT, with its CPU library selected at runtime. The raw report includes the loaded backend, kernel, Python version and exact build ID.

The model repositories identify their GGUF weights as Apache-2.0. Each link points to the exact revision that supplied the bytes. The two SmolLM2 conversions are from bartowski. The Qwen conversion is from Qwen.

- [SmolLM2 135M Instruct](https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/tree/09816acd5d99df7be770d85ea30822623dab342c)
- [SmolLM2 360M Instruct](https://huggingface.co/bartowski/SmolLM2-360M-Instruct-GGUF/tree/7be6f65f1db715fe5dc5a4634c0d459b4eed42ec)
- [Qwen2.5 0.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/tree/9217f5db79a29953eb74d5343926648285ec7e67)

These speeds apply only to this workload and runtime. A provider may use other weights, hardware, batch sizes or tokenizers. The models ran sequentially in a fixed order. Load on the shared host may vary. No observations are assigned to provider routes.

## Protocol

For each loaded model the runner performs two warmups and 24 sequential timed completions. The same English prompt asks about rain formation. The raw report contains the prompt and the ChatML template. Greedy sampling uses temperature zero and seed 42. The context window is 1,024 tokens. Prompt caching is disabled and the runner checks that the server reports zero cached tokens. Each measured generation is forced to 32 tokens with EOS ignored, which creates a fixed speed workload. Token counts use each model's tokenizer.

- **Time to first token** starts before the loopback HTTP request and ends at receipt of the first SSE line containing token IDs. This includes connection setup and prompt processing. The first token can be whitespace. Model loading and warmups are excluded.
- **Output speed** is 31 token intervals divided by the elapsed seconds between arrival of the first and last generated token. This measures client-observed streaming, including transport and buffering. Raw llama.cpp prompt and prediction timings are also saved. The speed response token IDs are hashed to check repeatability.
- **Distribution** reports the median, median absolute deviation and nearest-rank 5th and 95th percentiles across all 24 measured samples. The range illustrates dispersion within this run. Warmups are retained separately. The runner stops on failed or incomplete requests and never emits a partial report.

A separate check runs the six public Lab prompts once each on fresh context with EOS enabled and a 32-token limit. Grading requires the exact expected string after trimming outer whitespace. A length stop can truncate an answer. These are small instruction and formatting checks, unsuitable for a general quality ranking. Inspect the generated text and stop reasons before interpreting any misses.

## Reproduce the run

From a source checkout use Python 3.12 or newer on Linux x86-64 with a compatible glibc. No pip dependencies are required. Use an empty, private cache directory outside the repository. The first run downloads approximately 890 MB including the pinned server and weights. No API key or hosted inference is used.

```sh
python3 -B -m unittest discover -s cpu
python3 -B cpu/run.py --cache ../cpu-cache --fetch > ../first-run.json
python3 -B cpu/run.py --cache ../cpu-cache > ../repeat.json
```

The second command verifies each SHA-256 in `cpu/pins.json` before extracting or loading it. The third command works offline with the verified cache. Inference requests go only to the server on 127.0.0.1. Repeated timings will vary. Keep your report separate from the checked-in evidence.

Run `bun run validate` and `bun run test` to verify the stored report against the source pins, runner hash, counts, summaries, prompt results and manifest. The API entry `manifest.cpu` is independent of the deployment and external benchmark files.
