# Measure local generation speed

Use an already installed Ollama model on your own machine. This optional Bun command sends a fixed prompt over loopback and writes JSON to standard output. It never pulls weights, submits results, or modifies the index. A local measurement describes one model digest on one machine. Keep it separate from provider performance.

## Run offline

1. Disconnect from the network. Start a trusted local Ollama server with [cloud features disabled](https://docs.ollama.com/faq#how-do-i-disable-ollama-cloud-features). On Unix, run `OLLAMA_NO_CLOUD=1 ollama serve` in its own terminal after stopping any existing instance. The setting belongs on the **server**.
2. Use `ollama list` to find the exact installed name and tag. Avoid competing workloads and keep the same power settings across runs.
3. From the repository root, replace the example tag and hardware description below. Include the accelerator, memory, driver and offload settings if applicable. Omit personal details. The report also includes the OS, CPU, RAM, Ollama and Bun versions, quantization when available, timestamps and model digest.

```sh
bun scripts/measure.ts --run-local --model qwen3:4b --hardware "CPU only, 8 threads" --warmups 2 --samples 20 > measurements.json
```

The example uses the defaults. Choose 0–10 warmups and 1–100 measured requests. The only destination is HTTP on 127.0.0.1, port 11434 by default. To change ports, use `--url http://127.0.0.1:PORT`. The command disables proxies, credentials and redirects. It requires [Ollama’s status endpoint](https://github.com/ollama/ollama/blob/main/server/routes.go) to return `cloud.disabled: true`, rejects remote model metadata and checks the local tag digest before each request and after the run. If the status check fails, verify the server configuration and Ollama version. Do not use a forwarding proxy.

## Read the report

- Requests run one at a time with a three-minute timeout, a fixed prompt, a 128-token generation limit and thinking disabled. See `protocol` for the exact options. Repeated prompts can benefit from caching. Some models may stop early or require thinking.
- `ttftMs` measures elapsed time from sending the request until the first streamed response text with visible content. It includes loading and prompt processing. Hidden thinking and whitespace don't count.
- `tokensPerSecond` measures decoding using [Ollama’s generation counters](https://docs.ollama.com/api/generate). The formula is `eval_count × 1,000,000,000 / eval_duration` because duration is in nanoseconds.
- `summary.sampleSize` counts successful measured requests. Warmups and failures are listed separately and excluded from nearest-rank p50 and p95. An empty sample gives null statistics. Use at least 20 successful samples to interpret p95 and repeat before comparing hardware.
- Inspect `samples`, `warmups`, error counts and hardware details before sharing a file. Any failed request causes a nonzero exit even when a partial report exists. A failed safety check discards the run.

Run `bun test tests/measure.test.ts` to exercise the streaming parser and safety checks with fixtures. These tests run without Ollama or inference.
