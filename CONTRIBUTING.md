# Contributing to Model Index

A useful contribution answers three questions. Which exact model or provider route did you observe? What does the source report? Where can another person check it?

## Submit evidence without writing code

Open **Contribute** on an inbox-enabled private preview. Choose one metric and source, enter a single observation or paste up to 100 rows from a spreadsheet, then check the preview before sending. The [contribution guide](docs/contribute.md) explains column order and evidence requirements.

- Cite a public HTTPS page or versioned file and the UTC retrieval date. Give the table row, page or JSON path for each observation.
- Keep the original units and distinguish the model publisher from its serving provider. Include the task, release, test settings or plan that determine the value.
- Enter `unknown` if you cannot identify a revision. A reviewer must resolve the identity before using that result in comparisons.
- Share only information that can be checked and redistributed. Keep credentials, personal details, private logs and copies of restricted material out of the inbox and Git.

A receipt confirms that the server received the batch. Retrying an identical normalized batch returns the same receipt. Conflicting observations can be submitted separately. The form never edits a released dataset.

## Contribution terms

Submit only work you are entitled to contribute. Unless marked with different accepted terms, contributions of code and documentation are under Apache-2.0, and original measurement records are under CC BY 4.0 where rights apply. For third-party evidence, give the original license URL, publisher, date, relevant section and any attribution. A citation can be reviewed without copying a table. Unverified permission means the data stays outside a release.

## Work on the repository

Start from a reviewed commit and use a branch for a focused change. Follow the [installation steps](README.md#run-the-directory). Keep unrelated dependency updates separate from data changes.

| Path | Purpose |
| --- | --- |
| `src/` | Vue components, catalog browsing and contribution validation |
| `data/` | Normalized source observations with retrieval dates and field evidence |
| `benchmarks/` | Dated evaluation suites with per-task attribution |
| `scripts/` | Source adapters, validation, deterministic generation and private server |
| `schema/`, `public/api/v1/` | Snapshot schema, static API, manifest and archived experiment results |
| `docs/`, `tests/`, `e2e/` | VizePress guides, Bun tests and Playwright workflows |

### Update one source

1. Check the [source terms](THIRD_PARTY.md), public endpoint, plan, units and identity rules. Use credential-free metadata. A catalog update needs no inference.
2. Save a baseline and refresh only the intended source. The refresh command contacts the upstream service. The example below uses models.dev. The other supported entries are `seed` and `llm-bench`. The latter replays checked-in sanitized files offline.

```sh
baseline="$(mktemp)"
git show HEAD:public/api/v1/index.json > "$baseline"
bun run refresh models-dev
git diff -- data/models-dev.json
```

3. Review additions, removals, mappings, evidence paths, conversions and missing fields. For a new source, register the exact URL and kind in `scripts/generate.ts`, add a typed adapter to the registry in `scripts/refresh.ts` and test malformed, missing and conflicting inputs. A successful refresh validates the candidate with the existing snapshots before replacing one source file.
4. Compare the upstream terms with the reviewed scope. If approved, update the source date and SHA-256 in [rights.json](rights.json) and describe the legal basis in the PR. Rebuild the derived files, inspect the change summary and run the checks below. Include the source change and its generated files together.

```sh
bun run generate
bun scripts/diff.ts "$baseline"
git diff --stat
```

Preserve case, slashes and suffixes in IDs. Keep unknown values absent, including when a plan or limit cannot be confirmed. The generator prefers provider observations, then secondary catalog entries, then inventory IDs. Review conflicts at the field level. See [evidence rules](docs/evidence.md).

### Add a benchmark result

Use [a curated suite](benchmarks/quality.json) as a structural example. Give each study a unique file and ID. Identify the original task, release, settings, units, publisher, terms, date and source URL. Preserve valid zeroes, omit missing results and leave `refs` empty for ambiguous matches. Linked results need a mapping rationale. Never infer performance for an entire provider family.

The optional commands `bun scripts/quality.ts` and `bun scripts/leaderboard.ts` fetch pinned LiveBench and OpenEvals releases. Review changed fingerprints and mappings before updating pins. Keep advertised rates out of measured distributions. Run `bun run generate` after changes. A benchmark-only change can alter the benchmark digest without changing the catalog revision.

### Reproduce the independent measurements

`bun scripts/probes.ts` optionally downloads the seven pinned CC0 files, verifies each upstream digest and compares the normalized fields byte for byte. It never calls an inference endpoint. Builds replay the sanitized records offline. For an update, review the upstream license and method, pin all daily digests in [measurements/pins.json](measurements/pins.json), refresh `llm-bench` and check the rejection counts, coverage thresholds and all exact model IDs.

### Checks

Use Python 3.12 for the archived runner tests. For Playwright, set `CHROMIUM_PATH` to an installed Chromium executable or run `bun x playwright install chromium` once. The browser suite starts a disposable inbox on port 4194. Keep this port free.

```sh
bun run validate
bun run check
bun run test
python3 -B -m unittest discover -s cpu
python3 -B -m unittest discover -s ifeval
bun run build
bun run e2e
```

The normal checks need no model weights. Tests that require the pinned IFEval scorer cache are skipped when `IFEVAL_CACHE` is unset. Follow the [replay instructions](docs/ifeval.md#reproduce-or-verify) to verify saved responses independently. For UI changes, check keyboard navigation, mobile widths and failure states.

### Independent review

Include the source links, units, date, identity decisions and any unresolved differences in the pull request. A second reviewer should verify each new mapping or transcribed result against the source. Automation may propose a change but cannot approve its own evidence. Keep private receipts and inbox contents out of review artifacts.

Before releasing any snapshot, resolve the [redistribution checks](THIRD_PARTY.md), review the complete diff and pin the reviewed commit. Keep the manifest, schemas and payloads together. Consumers can roll back to the prior complete snapshot. Use a new major API path for incompatible changes.

## Private cloud inbox

The inbox is optional. Use a private cloud environment with authenticated access and a dedicated storage directory outside the repository and web root. Build the site at the root path. Run the following from the checkout with a fresh directory in the service account's home.

```sh
bun run build
mkdir -m 700 "$HOME/.model-index"
export MODEL_INDEX_INBOX="$HOME/.model-index/evidence.sqlite"
bun run serve
```

The server defaults to `127.0.0.1` on port `3000`. Only change `HOST` and `PORT` behind a private access boundary. Static files and the write-only submission endpoint share an origin. The database directory must be owner-only (0700). Existing database files must be private (0600) and free of links. Use `:memory:` in place of a file path for disposable tests only. The review commands require an existing persistent database.

Review from a second trusted shell in the same checkout with the same `MODEL_INDEX_INBOX` setting. Replace the example IDs with actual pending IDs. Each batch can receive one decision.

```sh
export MODEL_INDEX_INBOX="$HOME/.model-index/evidence.sqlite"
bun run serve list pending
bun run serve review UUID candidate "Source and units checked, needs independent review"
bun run serve review OTHER_UUID rejected "Reported value was absent from the cited table"
bun run serve list candidate
```

A candidate still requires a separate, independently reviewed data change. Treat all submitted text and URLs as untrusted. Read [SECURITY.md](SECURITY.md) before operating the service.
