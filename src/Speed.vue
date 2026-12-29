<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { Search, Download } from '@lucide/vue'
import { type Bench, fmt, median, downloadJSON, filterTerms } from './bench'
import { date, price, type Directory } from './catalog'
import type { Measurements } from '../scripts/probes'
import Scatter from './Scatter.vue'
const props = defineProps<{ bench: Bench; directory: Directory }>()
const emit = defineEmits<{ open: [string] }>()
const term = ref('')
const family = ref('')
const sort = ref<'tokensPerSecond' | 'ttftMs' | 'outputUsd'>('tokensPerSecond')
const measure = ref<'tokensPerSecond' | 'ttftMs'>('tokensPerSecond')
const families = computed(() =>
  [...new Set(props.bench.probes.map((i) => i.d.modelId.split('/')[0]))].sort(),
)
const source = computed(() => props.directory.sources.get('llm-bench')!)
const list = computed(() =>
  props.bench.probes
    .filter(
      (i) =>
        (!family.value || i.d.modelId.split('/')[0] === family.value) &&
        filterTerms(i.search, term.value),
    )
    .sort((a, b) => {
      const k = sort.value
      return k === 'tokensPerSecond' ? b.d[k]! - a.d[k]! : (a.d[k] ?? Infinity) - (b.d[k] ?? Infinity)
    }),
)
const timing = computed(() => median(list.value.map((i) => i.d.tokensPerSecond!)))
const latency = computed(() => median(list.value.map((i) => i.d.ttftMs!)))
const report = shallowRef<Measurements>()
const failed = ref(false)
async function load() {
  failed.value = false
  try {
    const r = await fetch(import.meta.env.BASE_URL + 'api/v1/measurements.json')
    if (!r.ok) throw Error('Measurements missing')
    const d: Measurements = await r.json()
    if (d.catalogRevision !== props.directory.revision || d.version !== '1.0.0' || !d.routes.length)
      throw Error('Snapshot mismatch')
    report.value = d
  } catch {
    failed.value = true
  }
}
onMounted(load)
const stats = computed(() => new Map(report.value?.routes.map((r) => [r.modelId, r])))
const rows = computed(() => list.value.map(({ d }) => ({ d, s: stats.value.get(d.modelId) })))
const days = computed(() => report.value?.routes[0]?.daily ?? [])
const dateWindow = computed(() => {
  const period = report.value?.summary
  if (!period) return ''
  const md = (value: string, year = false) =>
    new Date(value + 'T00:00:00Z').toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      ...(year ? { year: 'numeric' as const } : {}),
      timeZone: 'UTC',
    })
  return (
    md(period.start, period.start.slice(0, 4) !== period.end.slice(0, 4)) +
    '–' +
    (period.start.slice(0, 7) === period.end.slice(0, 7)
      ? Number(period.end.slice(8)) + ', ' + period.end.slice(0, 4)
      : md(period.end, true))
  )
})
const peak = computed(() =>
  Math.max(1, ...rows.value.flatMap(({ s }) => s?.daily.map((m) => m[measure.value] ?? 0) ?? [])),
)
const unit = computed(() => (measure.value === 'ttftMs' ? 'ms' : 'tok/s'))
const total = computed(() => rows.value.reduce((sum, { s }) => sum + (s?.n ?? 0), 0))
function reset() {
  family.value = ''
  term.value = ''
}
function exportView() {
  if (!report.value || !rows.value.length) return
  downloadJSON(
    {
      source: source.value,
      license: report.value?.license,
      licenseUrl: report.value?.licenseUrl,
      protocol: report.value?.protocol,
      revision: props.directory.revision,
      observations: rows.value.map(({ s }) => s),
    },
    'openrouter-measurements.json',
  )
}
</script>
<template>
  <div class="bar-controls">
    <div class="search control">
      <Search :size="17" /><input
        v-model="term"
        aria-label="Search measured routes"
        placeholder="Find a route"
        type="search"
      />
    </div>
    <select v-model="family" class="mini-select" aria-label="Model publisher">
      <option value="">All publishers</option>
      <option v-for="b in families" :key="b" :value="b">{{ b }}</option>
    </select>
    <select v-model="sort" class="mini-select" aria-label="Order measurements">
      <option value="tokensPerSecond">Highest throughput</option>
      <option value="ttftMs">Lowest latency</option>
      <option value="outputUsd">Lowest output price</option>
    </select>
    <button class="button" :disabled="!report || !rows.length" @click="exportView">
      <Download :size="15" /> Export
    </button>
  </div>
  <div class="two-up timings">
    <Scatter :items="list" :bench="bench" @open="emit('open', $event)" />
    <section class="panel daily">
      <div class="panel-head">
        <h2>Daily medians</h2>
        <select v-model="measure" class="mini-select" aria-label="Daily metric">
          <option value="tokensPerSecond">Output tok/s</option>
          <option value="ttftMs">First token, ms</option>
        </select>
      </div>
      <div v-if="failed" role="alert">
        Daily measurements unavailable. <button class="action-link" @click="load">Try again</button>
      </div>
      <p v-else-if="!report">Loading daily measurements…</p>
      <template v-else>
        <div class="under">{{ dateWindow }} · UTC · {{ fmt(total) }} accepted probes</div>
        <div class="scrollbox" role="region" tabindex="0" aria-label="Daily measurements">
          <table class="matrix">
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th v-for="m in days" :key="m.day" scope="col">{{ m.day.slice(-2) }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="{ d, s } in rows" :key="d.id">
                <th scope="row">
                  <button @click="emit('open', d.id)">{{ d.name || d.modelId }}</button>
                </th>
                <td
                  v-for="u in s?.daily"
                  :key="u.day"
                  :title="u.day + ' · ' + u.n + ' probes · ' + fmt(u[measure]) + ' ' + unit"
                  :data-level="
                    u.n ? Math.min(4, Math.floor((5 * (u[measure] ?? 0)) / peak)) : undefined
                  "
                  :class="{ dense: (u[measure] ?? 0) / peak >= 0.6, empty: !u.n }"
                >
                  {{ u.n ? Math.round(u[measure]!) : '—' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="!rows.length">
          No matching routes. <button class="action-link" @click="reset">Reset</button>
        </p>
        <p class="under">
          Stronger color indicates higher
          {{ measure === 'ttftMs' ? 'latency, which is slower' : 'throughput' }}. Gaps have no accepted
          probes. Values are rounded.
        </p>
      </template>
    </section>
  </div>
  <section class="panel source-note">
    <div class="panel-head">
      <h2>OpenRouter probes · {{ list.length }} routes</h2>
      <a :href="source.url" target="_blank" rel="noreferrer"
        >llm-bench-data · {{ date(source.retrievedAt) }}</a
      >
    </div>
    <p>
      Short requests through a router include network and buffering effects. Each timing is a median
      across accepted probes. The price comes from the catalog.
    </p>
    <div class="medians">
      <div>
        Median route speed <b>{{ fmt(timing) }} tok/s</b>
      </div>
      <div>
        Median first token <b>{{ fmt(latency) }} ms</b>
      </div>
    </div>
    <div class="scrollbox" tabindex="0" role="region" aria-label="Router probe results">
      <table class="data-table">
        <thead>
          <tr>
            <th>Model</th>
            <th>Samples</th>
            <th>Days</th>
            <th>Tokens / s</th>
            <th>First token</th>
            <th>Output / 1M</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="{ d, s } in rows" :key="d.id" @click="emit('open', d.id)">
            <th>
              <button>{{ d.modelId }}</button>
            </th>
            <td>{{ s?.n ?? '—' }} / {{ s?.attempts ?? '—' }}</td>
            <td>{{ s?.days ?? '—' }}</td>
            <td>{{ fmt(d.tokensPerSecond) }}</td>
            <td>{{ fmt(d.ttftMs) }} ms</td>
            <td>{{ price(d.outputUsd) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="!list.length">
      No measured routes match. <button class="action-link" @click="reset">Reset</button>
    </p>
  </section>
  <section v-if="report" class="panel source-note">
    <h2>What qualified for this release</h2>
    <p>{{ report.protocol }}</p>
    <p>
      Of {{ fmt(report.summary.attempts) }} attempts on {{ report.summary.routes }} routes,
      {{ fmt(report.summary.valid) }} passed the timing checks.
      {{ fmt(report.summary.reported) }} observations on {{ report.summary.measuredRoutes }} routes also
      met the coverage rule. This audit includes all routes, even when the list is filtered.
    </p>
    <details>
      <summary>Review exclusions by route</summary>
      <div class="scrollbox" tabindex="0" role="region" aria-label="Audit of all short probes">
        <table class="data-table">
          <thead>
            <tr>
              <th>Route</th>
              <th>Errors</th>
              <th>Missing timing</th>
              <th>Token count</th>
              <th>Short window</th>
              <th>Accepted</th>
              <th>Coverage</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in report.routes" :key="s.modelId">
              <th>{{ s.modelId }}</th>
              <td>{{ s.rejected.errors }}</td>
              <td>{{ s.rejected.missingTiming }}</td>
              <td>{{ s.rejected.outsideLength }}</td>
              <td>{{ s.rejected.shortInterval }}</td>
              <td>{{ s.n }}</td>
              <td>{{ s.eligible ? 'Included' : 'Insufficient' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
    <a href="./api/v1/measurements.json" download>Download measurement audit</a>
    <a :href="report.licenseUrl" target="_blank" rel="noreferrer"
      >{{ report.publisher }} · {{ report.license }}</a
    >
  </section>
</template>
<style scoped>
.timings {
  align-items: stretch;
}
.daily {
  min-width: 0;
}
.matrix {
  width: 100%;
  border-spacing: 3px;
  line-height: 1.18;
  white-space: nowrap;
  font-size: 0.8rem;
  margin: 0.45rem 0;
}
.matrix th {
  text-align: left;
  font-weight: 570;
  padding: 4px 5px 4px 0;
}
.matrix thead th {
  color: var(--muted);
}
.matrix thead th:not(:first-child),
.matrix td {
  text-align: center;
}
.matrix button:hover {
  color: var(--link);
  text-decoration: underline;
}
.matrix td {
  background: var(--cell);
  border-radius: 4px;
  font-size: 0.78rem;
  padding: 5px 4px;
  min-width: 32px;
  font-weight: 610;
  color: #102634;
}
.matrix td.dense {
  color: white;
}
.matrix td.empty {
  background: var(--wash);
  color: var(--muted);
}

.matrix [data-level='0'] {
  --cell: #e4f4ef;
}
.matrix [data-level='1'] {
  --cell: #b8e2d5;
}
.matrix [data-level='2'] {
  --cell: #81cbb7;
}
.matrix [data-level='3'] {
  --cell: #047668;
}
.matrix [data-level='4'] {
  --cell: #075349;
}
</style>
