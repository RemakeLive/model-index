<script setup lang="ts">
import { ref, computed, nextTick } from 'vue'
import { Search, X, Plus, Download, ArrowRightLeft, ArrowUpRight } from '@lucide/vue'
import { cost, fmt, filterTerms, downloadJSON, type Bench } from './bench'
import { series, group } from './market'
import { price, type Directory } from './catalog'
import type { Deployment } from '../scripts/types'
const props = defineProps<{ directory: Directory; bench: Bench; ids: string[] }>()
const emit = defineEmits<{ toggle: [string]; open: [string]; reset: [] }>()
const search = ref('')
const input = ref(1000)
const output = ref(500)
const requests = ref(1000)
const entries = computed(() => props.ids.map((id) => props.directory.byId.get(id)!.d))
const tableTitle = ref<HTMLElement>()
const choice = ref<'tokensPerSecond' | 'ttftMs' | 'outputUsd'>('tokensPerSecond')
const pool = computed(() =>
  props.bench.probes.filter((i) => i.d.status !== 'deprecated' && i.d[choice.value] != null),
)
const shortlist = computed(() => {
  const key = choice.value
  const direction = key === 'tokensPerSecond' ? -1 : 1
  return pool.value
    .map(({ d }) => ({ d, v: d[key]!, color: series[group(d.model)].color }))
    .sort((a, b) => direction * (a.v - b.v) || a.d.id.localeCompare(b.d.id))
    .slice(0, 4)
})
const ceiling = computed(() => Math.max(...shortlist.value.map((i) => i.v), 0))
async function useList() {
  if (props.ids.length) return
  for (const { d } of shortlist.value) emit('toggle', d.id)
  search.value = ''
  await nextTick()
  tableTitle.value?.focus()
}
const candidates = computed(() =>
  props.directory.items
    .filter(
      (i) =>
        !props.ids.includes(i.d.id) &&
        filterTerms(i.search, search.value) &&
        (search.value.trim() || (i.d.tokensPerSecond != null && props.bench.results.has(i.d.model))),
    )
    .slice(0, 8),
)
const limits = (d: Deployment) =>
  (d.maxOutput != null && d.maxOutput < output.value) ||
  (d.context != null && d.context < input.value + output.value)
const rows = computed(() => [
  {
    name: 'Throughput',
    key: 'tokensPerSecond',
    unit: 'tok/s',
    values: entries.value.map((d) => d.tokensPerSecond),
  },
  { name: 'First token', key: 'ttftMs', unit: 'ms', values: entries.value.map((d) => d.ttftMs) },
  { name: 'Context', key: 'context', unit: 'tokens', values: entries.value.map((d) => d.context) },
  {
    name: 'Max output',
    key: 'maxOutput',
    unit: 'tokens',
    values: entries.value.map((d) => d.maxOutput),
  },
])
const valid = computed(
  () =>
    [input.value, output.value, requests.value].every(
      (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1e9,
    ) && requests.value >= 1,
)
const estimates = computed(() =>
  entries.value.map((d) => {
    if (!valid.value || limits(d)) return
    const inputPart = cost(d, input.value * requests.value, 0)
    const outputPart = cost(d, 0, output.value * requests.value)
    if (inputPart == null || outputPart == null) return
    return { inputPart, outputPart, total: inputPart + outputPart }
  }),
)
const scale = computed(() => Math.max(0, ...estimates.value.map((t) => t?.total ?? 0)))
const options = computed(() =>
  props.bench.file.suites
    .flatMap((s) =>
      s.metrics.flatMap((m) => {
        const runs = entries.value.map((d) =>
          s.rows.filter((r) => r.refs.includes(d.model) && r.scores[m.id] != null),
        )
        const count = runs.filter((r) => r.length).length
        return count
          ? [
              {
                name: s.publisher + ' · ' + m.name + ' · ' + s.name,
                id: s.id + '.' + m.id,
                m,
                s,
                runs,
                count,
              },
            ]
          : []
      }),
    )
    .sort((a, b) => b.count - a.count),
)
const metric = ref('')
const task = computed(() => options.value.find((o) => o.id === metric.value) ?? options.value[0])
function download() {
  downloadJSON(
    {
      catalogRevision: props.directory.revision,
      attribution: 'See NOTICES.txt and per-source rights',
      deployments: entries.value,
      sources: [...props.directory.sources.values()],
      workload: { input: input.value, output: output.value, requests: requests.value },
      quality: task.value
        ? {
            protocol: task.value.s.protocol,
            source: task.value.s.url,
            license: task.value.s.license,
            licenseUrl: task.value.s.licenseUrl,
            publisher: task.value.s.publisher,
            notice: task.value.s.notice,
            metric: task.value.m,
            results: task.value.runs,
          }
        : null,
    },
    'comparison.json',
  )
}
function add(id: string) {
  emit('toggle', id)
  search.value = ''
}
</script>
<template>
  <div :class="{ 'start-grid': !entries.length && shortlist.length >= 2 }">
    <div class="panel compare-picker">
      <div class="panel-head">
        <h2>Selected routes · {{ ids.length }} / 4</h2>
        <button v-if="ids.length" class="action-link" @click="emit('reset')">Clear all</button>
      </div>
      <template v-if="ids.length < 4">
        <div class="control search">
          <Search :size="17" /><input
            type="search"
            aria-label="Add deployment"
            v-model="search"
            placeholder="Search by model, provider or route"
          />
        </div>
        <div class="choices">
          <button v-for="i in candidates" :key="i.d.id" @click="add(i.d.id)">
            <Plus :size="16" /><span>{{ i.d.provider }} · {{ i.d.modelId }}</span>
          </button>
        </div>
        <p class="under" v-if="!candidates.length">No matching deployments</p>
        <p class="under" v-else-if="!search">
          Suggestions have a speed probe and a related model evaluation. Search the full catalog above.
        </p>
      </template>
    </div>
    <section
      class="starter"
      v-if="!entries.length && shortlist.length >= 2"
      aria-label="Quick comparison"
    >
      <div class="panel-head">
        <h2>Compare a shortlist</h2>
        <select class="mini-select" v-model="choice" aria-label="Shortlist by">
          <option value="tokensPerSecond">Fastest output</option>
          <option value="ttftMs">Lowest latency</option>
          <option value="outputUsd">Lowest output price</option>
        </select>
      </div>
      <p>
        {{ pool.length }} measured OpenRouter routes ·
        {{
          choice === 'tokensPerSecond'
            ? 'Median tokens per second'
            : choice === 'ttftMs'
              ? 'Median time to first token'
              : 'Listed USD per 1M output tokens'
        }}
      </p>
      <div class="shortlist">
        <button v-for="{ d, v, color } in shortlist" :key="d.id" @click="emit('open', d.id)">
          <span>{{ d.name || d.modelId }} <ArrowUpRight :size="13" aria-hidden="true" /></span>
          <strong>{{
            choice === 'outputUsd' ? price(v) : fmt(v) + (choice === 'ttftMs' ? ' ms' : ' tok/s')
          }}</strong>
          <span class="meter" aria-hidden="true"
            ><i :style="{ width: (ceiling ? (100 * v) / ceiling : 0) + '%', background: color }"></i
          ></span>
        </button>
      </div>
      <button class="load-list" @click="useList">
        <ArrowRightLeft :size="15" aria-hidden="true" />Compare these {{ shortlist.length }} routes
      </button>
    </section>
  </div>
  <section v-if="entries.length" class="panel source-note comparison">
    <div class="panel-head">
      <h2 ref="tableTitle" tabindex="-1">Side by side</h2>
      <button class="button" :disabled="!valid" @click="download"><Download :size="15" />Export</button>
    </div>
    <div class="bar-controls">
      <label>Input tokens<input type="number" v-model.number="input" min="0" max="1000000000" /></label>
      <label
        >Output tokens<input type="number" v-model.number="output" min="0" max="1000000000"
      /></label>
      <label>Requests<input type="number" v-model.number="requests" min="1" max="1000000000" /></label>
    </div>
    <p v-if="!valid" role="alert">
      Enter whole token counts from 0 to 1 billion and at least one request, up to 1 billion.
    </p>
    <section v-if="valid && entries.length > 1" class="cost-graph" aria-label="Workload cost breakdown">
      <div class="panel-head">
        <h3>Cost for {{ fmt(requests) }} requests</h3>
        <span><i></i>Input <i></i>Output</span>
      </div>
      <button
        v-for="(d, j) in entries"
        :key="d.id"
        @click="emit('open', d.id)"
        :title="
          estimates[j]
            ? 'Input ' + price(estimates[j]?.inputPart) + ' · output ' + price(estimates[j]?.outputPart)
            : 'No estimate'
        "
      >
        <span
          >{{ d.name || d.modelId }} <small>{{ d.provider }}</small></span
        >
        <span class="stacked-rate" aria-hidden="true">
          <i :style="{ width: scale ? (100 * (estimates[j]?.inputPart ?? 0)) / scale + '%' : '0' }"></i>
          <i
            :style="{ width: scale ? (100 * (estimates[j]?.outputPart ?? 0)) / scale + '%' : '0' }"
          ></i>
        </span>
        <strong>{{ limits(d) ? 'Exceeds limit' : price(estimates[j]?.total) }}</strong>
        <span v-if="estimates[j]" class="sr-only"
          >Input {{ price(estimates[j]?.inputPart) }}, output
          {{ price(estimates[j]?.outputPart) }}</span
        >
      </button>
    </section>
    <label v-if="task" class="task-picker"
      >Quality benchmark
      <select
        class="mini-select"
        :value="task.id"
        @change="metric = ($event.target as HTMLSelectElement).value"
      >
        <option v-for="o in options" :key="o.id" :value="o.id">
          {{ o.name }} ({{ o.count }}/{{ entries.length }})
        </option>
      </select>
    </label>
    <div class="scrollbox" tabindex="0" role="region" aria-label="Side by side comparison">
      <table class="compare-table">
        <thead>
          <tr>
            <th scope="col">Deployment</th>
            <th scope="col" v-for="d in entries" :key="d.id">
              <button class="remove" :aria-label="'Remove ' + d.modelId" @click="emit('toggle', d.id)">
                <X :size="16" />
              </button>
              <button class="action-link" @click="emit('open', d.id)">
                {{ d.provider }} · {{ d.modelId }}
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>Estimated cost</th>
            <td v-for="d in entries" :key="d.id">
              <template v-if="valid">{{
                limits(d) ? 'Exceeds limit' : price(cost(d, input * requests, output * requests))
              }}</template
              ><template v-else>—</template>
            </td>
          </tr>
          <tr>
            <th>Quality / 100</th>
            <td v-for="(d, j) in entries" :key="d.id">
              <template v-if="task?.runs[j].length">
                <div v-for="r in task.runs[j]" :key="r.subject">
                  {{ r.scores[task.m.id] }}<small>{{ r.subject }}</small>
                </div> </template
              ><template v-else>—</template>
            </td>
          </tr>
          <tr v-for="r in rows" :key="r.key">
            <th>{{ r.name }}</th>
            <td v-for="(v, i) in r.values" :key="i">
              <template v-if="v != null"
                >{{ fmt(v) }} {{ r.unit
                }}<span class="track"
                  ><i
                    :style="{ width: (100 * v) / Math.max(1, ...r.values.map((n) => n ?? 0)) + '%' }"
                  ></i></span></template
              ><template v-else>—</template>
            </td>
          </tr>
          <tr>
            <th>Input / output per 1M</th>
            <td v-for="d in entries" :key="d.id">{{ price(d.inputUsd) }} / {{ price(d.outputUsd) }}</td>
          </tr>
          <tr>
            <th>Tool calling</th>
            <td v-for="d in entries" :key="d.id">
              {{ d.tools == null ? '—' : d.tools ? 'Yes' : 'No' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p>
      Each bar is scaled to the largest selected value in its row. Lower latency is better. A dash means
      unknown. Cost uses listed USD token rates without discounts or other charges. Unknown limits may
      still apply.
    </p>
    <p v-if="task">
      Model-level evaluation only.
      <a :href="task.s.url" target="_blank" rel="noreferrer">{{ task.s.name }}</a> ·
      {{ task.m.description }}
    </p>
  </section>
</template>

<style scoped>
.start-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.23fr) minmax(0, 1fr);
  gap: 18px;
  align-items: stretch;
}
.start-grid .compare-picker {
  margin-bottom: 0;
}
.start-grid .choices button {
  min-height: 53px;
}
.starter {
  background: linear-gradient(115deg, #102733, #123641);
  color: #fff;
  border-radius: 17px;
  padding: clamp(17px, 2vw, 24px);
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.starter .panel-head {
  flex-wrap: wrap;
  gap: 10px;
}
.starter h2 {
  color: #fff;
  font-weight: 650;
  font-size: 1.15rem;
}
.starter .mini-select {
  color: #fff;
  background-color: #173948;
  border-color: #57717d;
  max-width: 100%;
}
.starter option {
  color: var(--ink);
  background: var(--paper);
}
.starter p {
  color: #c7dbe4;
  font-size: 0.83rem;
  line-height: 1.52;
}
.shortlist {
  display: grid;
  gap: 9px;
  margin: 3px 0 8px;
  flex: 1;
}
.shortlist button {
  display: grid;
  text-align: left;
  grid-template-columns: minmax(0, 1fr) auto;
  align-content: center;
  font-size: 0.88rem;
  gap: 7px 12px;
  color: #fff;
  overflow-wrap: anywhere;
}
.shortlist button svg {
  display: inline-block;
  vertical-align: middle;
  color: #b6d9de;
}
.shortlist button:hover span:first-child {
  text-decoration: underline;
}
.shortlist strong {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}
.meter {
  grid-column: 1 / -1;
  height: 6px;
  background: #ffffff24;
  border-radius: 3px;
  overflow: hidden;
}
.meter i {
  display: block;
  height: 100%;
  border-radius: 3px;
}
.starter :focus-visible {
  outline: 2px solid #6af1cc;
  outline-offset: 2px;
  border-radius: 4px;
}
.load-list {
  display: flex;
  align-items: center;
  gap: 8px;
  align-self: flex-start;
  min-height: 41px;
  background: #7ce8c7;
  color: #102833;
  font-size: 0.87rem;
  font-weight: 680;
  padding: 7px 16px;
  border-radius: 8px;
}
.load-list:hover {
  background: #a8f7df;
}
@media (max-width: 970px) {
  .start-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .start-grid .choices button {
    min-height: 42px;
  }
}
</style>
