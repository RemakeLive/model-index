<script setup lang="ts">
import {
  defineAsyncComponent,
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch,
} from 'vue'
import {
  ArrowDownToLine,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from '@lucide/vue'
import {
  costLabels,
  counts,
  date,
  evidenceLabels,
  evidenceOrder,
  indexUrl,
  matchesCost,
  order,
  prepare,
  price,
  type Directory,
} from './catalog'
import Detail from './Detail.vue'
import {
  ChartNoAxesCombined,
  CalendarDays,
  Plus,
  ChartSpline,
  Moon,
  Sun,
  Layers,
  ListFilter,
  BookOpen,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  FlaskConical,
  Gauge,
  Database,
  Trophy,
  ArrowRightLeft,
} from '@lucide/vue'
import { prepareBenchmarks, fmt, type Bench } from './bench'
import Quality from './Quality.vue'
import Scatter from './Scatter.vue'
import Speed from './Speed.vue'
import Compare from './Compare.vue'
import mark from './mark.svg'
import { group, series, taskScore } from './market'
const chartsHidden = ref(false)
const dark = ref(false)
try {
  dark.value = localStorage.getItem('model-index:theme') === 'dark'
  chartsHidden.value = localStorage.getItem('model-index:charts') === 'hidden'
} catch {}
watch(
  dark,
  (on) => {
    document.documentElement.classList.toggle('dark', on)
    try {
      localStorage.setItem('model-index:theme', on ? 'dark' : 'light')
    } catch {}
  },
  { immediate: true },
)
watch(chartsHidden, (hidden) => {
  try {
    localStorage.setItem('model-index:charts', hidden ? 'hidden' : 'visible')
  } catch {}
})

const Contribute = defineAsyncComponent(() => import('./Contribute.vue'))
const Lab = defineAsyncComponent(() => import('./Lab.vue'))

const IFEval = defineAsyncComponent(() => import('./IFEval.vue'))
const CpuRuns = defineAsyncComponent(() => import('./CpuRuns.vue'))
const directory = shallowRef<Directory>()
const overviewMetric = ref('lb-2026-12-16-long-agentic')
const bench = shallowRef<Bench>()
const benchError = ref(false)
const selection = ref<string[]>([])
const preferences = 'model-index:comparison'
function toggle(id: string) {
  const ids = selection.value
  if (ids.includes(id)) selection.value = ids.filter((key) => key !== id)
  else if (ids.length < 4) selection.value = [...ids, id]
}
watch(selection, (ids) => {
  try {
    localStorage.setItem(preferences, JSON.stringify(ids))
  } catch {}
})
const failed = ref(false)
const search = ref<HTMLInputElement>()
const results = ref<HTMLElement>()
const defaults = { query: '', provider: '', capability: '', cost: '', evidence: '', measurement: '' }
const filters = ref({ ...defaults })
const sort = ref('speed')
const page = ref(1)
const size = 25

const shownModels = computed(() => new Set(matched.value.map(({ d }) => d.model)))
const shownProviders = computed(() => new Set(matched.value.map(({ d }) => d.provider)).size)
const scoreFor = (model: string) =>
  bench.value ? taskScore(bench.value, model, overviewMetric.value) : undefined
const selectedTask = computed(() =>
  bench.value?.file.suites
    .find((s) => s.id === 'quality')
    ?.metrics.find((m) => m.id === overviewMetric.value)
    ?.name.split(' · ')[0]
    .replace('Long agentic tasks', 'Agentic tasks'),
)
const measured = computed(() => matched.value.filter((i) => i.d.tokensPerSecond != null).length)
const fastest = computed(() =>
  matched.value.reduce((max, { d }) => Math.max(max, d.tokensPerSecond ?? 0), 1),
)
function briefName(provider: string, title: string) {
  return provider === 'huggingface' ? title.split(':')[0].split('/').at(-1) : title
}
function routeName(provider: string, model: string) {
  if (provider !== 'huggingface') return provider
  const split = model.lastIndexOf(':')
  return split < 0 ? 'Hugging Face' : 'Hugging Face / ' + model.slice(split + 1)
}
function skip() {
  if (view.value.id !== 'overview') {
    history.pushState(null, '', '#overview')
    syncHash()
  }
  nextTick(() => search.value?.focus())
}
const hasFree = computed(() => directory.value?.items.some((i) => i.d.freeTier))
const filtered = computed(() => Object.values(filters.value).some(Boolean))
const matched = computed(() => {
  const f = { ...filters.value }
  const terms = f.query.trim().toLowerCase().split(/\s+/)
  return (
    directory.value?.items.filter(
      (item) =>
        (!f.provider || item.d.provider === f.provider) &&
        (!f.capability || item.caps.includes(f.capability)) &&
        (!f.evidence || item.kind === f.evidence) &&
        (!f.measurement ||
          (f.measurement === 'speed' && item.d.tokensPerSecond != null) ||
          (f.measurement === 'quality' && bench.value?.results.has(item.d.model)) ||
          (f.measurement === 'both' &&
            bench.value?.results.has(item.d.model) &&
            item.d.tokensPerSecond != null)) &&
        matchesCost(item.d, f.cost) &&
        terms.every((term) => item.search.includes(term)),
    ) ?? []
  )
})
const sorted = computed(() => {
  const rows = matched.value.slice()
  if (sort.value === 'task') {
    const scores = new Map([...shownModels.value].map((model) => [model, scoreFor(model) ?? -1]))
    return rows.sort(
      (a, b) =>
        scores.get(b.d.model)! - scores.get(a.d.model)! ||
        (a.d.outputUsd ?? Infinity) - (b.d.outputUsd ?? Infinity),
    )
  }
  if (sort.value === 'speed')
    return rows.sort((a, b) => (b.d.tokensPerSecond ?? -1) - (a.d.tokensPerSecond ?? -1))
  if (sort.value === 'latency')
    return rows.sort((a, b) => (a.d.ttftMs ?? Infinity) - (b.d.ttftMs ?? Infinity))
  return order(rows, sort.value)
})
const pages = computed(() => Math.ceil(matched.value.length / size))
const offset = computed(() => (page.value - 1) * size)
const rows = computed(() => sorted.value.slice(offset.value, offset.value + size))
watch(
  [filters, sort, () => (sort.value === 'task' ? overviewMetric.value : null)],
  () => {
    page.value = 1
  },
  { deep: true },
)

function clear() {
  filters.value = { ...defaults }
  search.value?.focus()
}

function go(destination: number) {
  page.value = destination
  nextTick(() => {
    results.value?.focus({ preventScroll: true })
    results.value?.scrollIntoView({ block: 'start' })
  })
}

async function loadBench() {
  if (!directory.value) return
  benchError.value = false
  try {
    const response = await fetch(import.meta.env.BASE_URL + 'api/v1/benchmarks.json')
    if (!response.ok) throw Error('Missing benchmark file')
    bench.value = prepareBenchmarks(await response.json(), directory.value)
  } catch {
    benchError.value = true
  }
}
async function load() {
  failed.value = false
  try {
    const response = await fetch(indexUrl)
    if (!response.ok) throw new Error(String(response.status))
    directory.value = prepare(await response.json())
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(preferences) || '[]')
      if (Array.isArray(stored))
        selection.value = Array.from(new Set(stored.filter((i) => directory.value?.byId.has(i)))).slice(
          0,
          4,
        )
    } catch {}
    void loadBench()
  } catch {
    failed.value = true
  }
}

const hash = ref(location.hash)
const selected = computed(() => {
  if (!hash.value.startsWith('#model/')) return
  try {
    return decodeURIComponent(hash.value.slice(7))
  } catch {
    return hash.value.slice(7)
  }
})
const views = [
  {
    id: 'overview',
    title: 'Overview',
    icon: ChartNoAxesCombined,
    heading: 'Model directory',
    caption: '',
  },
  {
    id: 'quality',
    title: 'Quality',
    icon: Trophy,
    heading: 'Quality benchmarks',
    caption: 'Compare one task and release at a time. Select a model for its full scorecard.',
  },
  {
    id: 'speed',
    title: 'Speed',
    icon: Gauge,
    heading: 'Speed & latency',
    caption: 'Inspect short OpenRouter probes, daily changes and accepted sample counts.',
  },
  {
    id: 'compare',
    title: 'Compare',
    icon: ArrowRightLeft,
    heading: 'Compare deployments',
    caption: 'Choose up to four routes to compare cost, limits and performance.',
  },
  {
    id: 'contribute',
    title: 'Contribute',
    icon: Database,
    heading: 'Contribute evidence',
    caption: 'Cite a public source for one model or paste up to 100 spreadsheet rows.',
  },
]
const route = computed<string>(() =>
  selected.value ? history.state?.previous || '#overview' : hash.value,
)
// Keep explicit legacy bookmarks isolated. No notebook reads or imports in the contribution flow.
const view = computed(() =>
  route.value === '#lab'
    ? {
        id: 'lab',
        heading: 'Legacy notebook',
        caption: 'Browser-only archive. Entries here never enter the review queue.',
      }
    : (views.find((v) => v.id === route.value.slice(1).split('/')[0]) ?? views[0]),
)
watch(route, (to, from) => {
  if (!selected.value && (to.split('/')[0] !== from.split('/')[0] || to === '#overview'))
    window.scrollTo(0, 0)
})
watch(
  view,
  (current) => {
    if (!selected.value) document.title = current.heading + ' · Model Index'
  },
  { immediate: true },
)
function openDetail(id: string) {
  history.pushState(
    { modelDialog: true, previous: route.value },
    '',
    '#model/' + encodeURIComponent(id),
  )
  syncHash()
}
function syncHash() {
  hash.value = location.hash
}
function show(event: MouseEvent, id: string) {
  if ((event.target as HTMLElement).closest('button,input,label')) return
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return
  if (
    !(event.target instanceof Element) ||
    (!event.target.closest('a') && window.getSelection()?.toString())
  )
    return
  event.preventDefault()
  openDetail(id)
}
function close() {
  if (history.state?.modelDialog) return history.back()
  history.replaceState(null, '', location.pathname + location.search)
  syncHash()
}
function shortcut(event: KeyboardEvent) {
  if (
    event.key === '/' &&
    !selected.value &&
    view.value.id === 'overview' &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)
  ) {
    event.preventDefault()
    search.value?.focus()
  }
}
onMounted(() => {
  window.addEventListener('hashchange', syncHash)
  window.addEventListener('keydown', shortcut)
  void load()
})
onUnmounted(() => {
  window.removeEventListener('hashchange', syncHash)
  window.removeEventListener('keydown', shortcut)
})
</script>

<template>
  <a class="skip" href="#directory" @click.prevent="skip">Skip to catalog</a>
  <header id="overview">
    <nav class="wrap flex items-center justify-between" aria-label="Main">
      <a href="#overview" class="brand flex items-center">
        <img :src="mark" alt="" width="32" height="32" />
        Model Index
      </a>
      <div class="tabs">
        <a
          v-for="tab in views"
          :key="tab.id"
          :href="'#' + tab.id"
          :aria-current="view.id === tab.id ? 'page' : undefined"
        >
          <component :is="tab.icon" :size="16" aria-hidden="true" />{{ tab.title
          }}<small v-if="tab.id === 'compare' && selection.length">{{ selection.length }}</small>
        </a>
      </div>
      <div class="nav-actions flex items-center">
        <button
          type="button"
          class="theme-switch"
          aria-label="Dark theme"
          :aria-pressed="dark"
          @click="dark = !dark"
        >
          <Sun v-if="dark" :size="17" /><Moon v-else :size="17" />
        </button>
        <a class="inline-flex items-center gap-1" href="./docs/"
          ><BookOpen :size="16" aria-hidden="true" /> Docs <ArrowUpRight :size="13" aria-hidden="true"
        /></a>
        <a
          class="button primary"
          href="./api/v1/index.json"
          download="model-index.json"
          aria-label="Download JSON"
        >
          <ArrowDownToLine :size="16" aria-hidden="true" />
          <span class="download">Download</span> JSON
        </a>
      </div>
    </nav>
  </header>

  <main id="directory" class="wrap">
    <div v-if="failed" class="notice" role="alert">
      <h1>Catalog unavailable</h1>
      <p>We couldn’t load the public snapshot. Check your connection and try again.</p>
      <button class="button" @click="load">Try again</button>
    </div>
    <div v-else-if="!directory" class="notice" role="status">Loading model index…</div>
    <template v-else>
      <div class="heading">
        <div>
          <h1 class="ts-title">{{ view.heading }}</h1>
          <p v-if="view.id === 'overview'" class="catalog-summary">
            <span
              ><Layers :size="15" /> <b>{{ fmt(shownModels.size) }}</b> model references</span
            >
            <span
              ><Database :size="15" /><b>{{ fmt(shownProviders) }}</b> providers</span
            >
            <span v-if="bench"
              ><Trophy :size="15" /><b>{{ fmt(bench.scores) }}</b> scores in archive</span
            >
          </p>
          <p v-else-if="route === '#quality/ifeval'">
            Inspect first-party instruction checks on a fixed, short-form subset.
          </p>
          <p v-else-if="route === '#speed/cpu'">
            Archived measurements on one cloud CPU. These timings apply only to this setup.
          </p>
          <p v-else-if="view.caption">{{ view.caption }}</p>
        </div>
        <div class="heading-tools">
          <div class="snapshot">
            <CalendarDays :size="15" aria-hidden="true" />Snapshot {{ date(directory.asOf) }}
          </div>
          <a class="button primary" v-if="view.id === 'overview'" href="#contribute">
            <Plus :size="17" aria-hidden="true" />Contribute evidence
          </a>
        </div>
      </div>
      <div v-if="benchError" class="panel" role="alert">
        Benchmark data unavailable.
        <button class="action-link" @click="loadBench">Retry benchmarks</button>
      </div>
      <template v-if="view.id === 'overview'">
        <form role="search" class="toolbar" @submit.prevent="go(1)">
          <div class="search control">
            <Search :size="18" aria-hidden="true" />
            <input
              ref="search"
              v-model="filters.query"
              aria-label="Search by name, model ID or provider"
              type="search"
              placeholder="Search models, IDs or providers"
              autocomplete="off"
            />
            <kbd v-if="!filters.query" aria-hidden="true">/</kbd>
          </div>
          <div class="control" :class="{ chosen: filters.provider }">
            <select v-model="filters.provider" aria-label="Provider">
              <option value="">All providers</option>
              <option v-for="p in directory.providers" :key="p" :value="p">{{ p }}</option>
            </select>
            <ChevronDown :size="16" aria-hidden="true" />
          </div>
          <div class="control" :class="{ chosen: filters.capability }">
            <select v-model="filters.capability" aria-label="Capability">
              <option value="">Capability</option>
              <option v-for="f in directory.features" :key="f" :value="f">{{ f }}</option>
            </select>
            <ChevronDown :size="16" aria-hidden="true" />
          </div>
          <div class="control" :class="{ chosen: filters.cost }">
            <select v-model="filters.cost" aria-label="Cost">
              <option value="">Cost</option>
              <option v-for="(label, key) in costLabels" :key="key" :value="key">
                {{ key === 'free' && !hasFree ? 'Free tier (no evidence)' : label }}
              </option>
            </select>
            <ChevronDown :size="16" aria-hidden="true" />
          </div>
          <div class="control" :class="{ chosen: filters.evidence }">
            <select v-model="filters.evidence" aria-label="Evidence">
              <option value="">Evidence</option>
              <option
                v-for="kind in evidenceOrder.filter((k) => directory?.totals[k])"
                :key="kind"
                :value="kind"
              >
                {{ evidenceLabels[kind] }}
              </option>
            </select>
            <ChevronDown :size="16" aria-hidden="true" />
          </div>
          <div class="control" :class="{ chosen: filters.measurement }">
            <select v-model="filters.measurement" aria-label="Benchmark coverage">
              <option value="">Benchmarks</option>
              <option value="quality">Model quality</option>
              <option value="speed">Speed probes</option>
              <option value="both">Both</option></select
            ><ChevronDown :size="16" aria-hidden="true" />
          </div>
        </form>

        <div class="jump-mobile">
          <button @click="go(page)">
            <ListFilter :size="16" />View {{ fmt(matched.length) }} results <ArrowDown :size="14" />
          </button>
          <button
            :aria-expanded="!chartsHidden"
            aria-controls="charts"
            @click="chartsHidden = !chartsHidden"
          >
            {{ chartsHidden ? 'Show' : 'Hide' }} charts
          </button>
        </div>
        <aside v-show="!chartsHidden" class="dashboard" id="charts" aria-label="Benchmark charts">
          <template v-if="bench">
            <Scatter
              :items="matched"
              :bench="bench"
              :metric="overviewMetric"
              compact
              @open="openDetail"
            />
            <Quality
              :bench="bench"
              :directory="directory"
              compact
              :selected-metric="overviewMetric"
              :model-refs="filtered ? shownModels : undefined"
              @metric="overviewMetric = $event"
            />
          </template>
          <p v-else-if="!benchError" class="loading-chart">Loading benchmarks…</p>
        </aside>
        <div class="workspace">
          <section class="deployments" aria-label="Deployments">
            <div ref="results" tabindex="-1" class="results-line flex items-center justify-between">
              <div class="flex items-center gap-3">
                <span role="status"
                  ><strong>{{ counts.format(matched.length) }}</strong>
                  {{ matched.length === 1 ? 'deployment' : 'deployments' }}</span
                >
                <span v-if="filtered" class="provider-count"
                  >{{ fmt(shownProviders) }} {{ shownProviders === 1 ? 'provider' : 'providers' }}</span
                >
                <button v-if="filtered" type="button" class="reset" @click="clear">
                  <X :size="14" aria-hidden="true" />Clear filters
                </button>
              </div>
              <div class="list-actions">
                <button
                  type="button"
                  class="chart-toggle button"
                  :aria-expanded="!chartsHidden"
                  aria-controls="charts"
                  @click="chartsHidden = !chartsHidden"
                >
                  <ChartSpline :size="16" />{{ chartsHidden ? 'Show' : 'Hide' }} charts
                </button>
                <div class="sort control">
                  <label for="sort">Sort by</label>
                  <select id="sort" aria-label="Sort by" v-model="sort">
                    <option value="evidence">Evidence</option>
                    <option value="name">Name A–Z</option>
                    <option value="speed">Fastest generation</option>
                    <option v-if="bench" value="task">Highest task score</option>
                    <option value="latency">Lowest first-token latency</option>
                    <option value="context">Largest context</option>
                    <option value="inputUsd">Lowest input price</option>
                    <option value="outputUsd">Lowest output price</option>
                  </select>
                  <ChevronDown :size="14" aria-hidden="true" />
                </div>
                <a class="button compare-link" :class="{ selected: selection.length }" href="#compare">
                  <ArrowRightLeft :size="15" aria-hidden="true" /> Compare{{
                    selection.length ? ' (' + selection.length + ')' : ''
                  }}
                </a>
              </div>
            </div>
            <div v-if="!rows.length" class="notice">
              <h2>No matching deployments</h2>
              <p>Try a shorter search or remove a filter.</p>
              <button class="button" @click="clear">Reset search</button>
            </div>
            <table v-else class="directory">
              <caption class="sr-only">
                Model deployments. Input and output prices in USD per million tokens. Dash means
                unknown.
              </caption>
              <thead>
                <tr>
                  <th scope="col" :aria-sort="sort === 'name' ? 'ascending' : undefined">
                    <button @click="sort = 'name'">
                      Model &amp; route <ArrowUp v-if="sort === 'name'" :size="13" /><ArrowUpDown
                        v-else
                        :size="13"
                      />
                    </button>
                  </th>
                  <th
                    v-if="bench"
                    class="task-head"
                    scope="col"
                    :aria-sort="sort === 'task' ? 'descending' : undefined"
                  >
                    <button @click="sort = 'task'">
                      Quality <ArrowDown v-if="sort === 'task'" :size="13" />
                    </button>
                    <small>{{ selectedTask }} / 100</small>
                  </th>
                  <th scope="col" :aria-sort="sort === 'context' ? 'descending' : undefined">
                    <button @click="sort = 'context'">
                      Context <ArrowDown v-if="sort === 'context'" :size="13" />
                    </button>
                  </th>
                  <th scope="col">Input / output <small>USD per 1M</small></th>
                  <th scope="col" :aria-sort="sort === 'speed' ? 'descending' : undefined">
                    <button @click="sort = 'speed'">
                      Speed <ArrowDown v-if="sort === 'speed'" :size="13" />
                    </button>
                    <small>tok/s · {{ fmt(measured) }} routes</small>
                  </th>
                  <th scope="col">Source <small>and features</small></th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="item in rows"
                  :key="item.d.id"
                  :class="{ checked: selection.includes(item.d.id) }"
                  @click="show($event, item.d.id)"
                >
                  <th scope="row">
                    <div class="identity">
                      <input
                        type="checkbox"
                        :checked="selection.includes(item.d.id)"
                        :disabled="selection.length === 4 && !selection.includes(item.d.id)"
                        :aria-label="'Compare ' + item.d.modelId + ' on ' + item.d.provider"
                        @change="toggle(item.d.id)"
                      />
                      <span class="monogram" aria-hidden="true" :data-family="group(item.d.model)">{{
                        series[group(item.d.model)].code || item.title[0].toUpperCase()
                      }}</span>
                      <div class="model-key">
                        <a
                          :href="'#model/' + encodeURIComponent(item.d.id)"
                          :title="item.d.modelId"
                          :aria-label="item.title"
                          >{{ briefName(item.d.provider, item.title) }}</a
                        >
                        <span
                          class="scored"
                          v-if="bench?.results.has(item.d.model)"
                          title="Related model evaluation"
                          ><Trophy :size="13" role="img" aria-label="Model scores available"
                        /></span>
                        <span v-if="item.d.status" class="release" :class="item.d.status">{{
                          item.d.status
                        }}</span>
                        <span class="route-name"
                          >{{ routeName(item.d.provider, item.d.modelId) }}
                          <span
                            v-if="item.title !== item.d.modelId && item.d.provider !== 'huggingface'"
                          >
                            · {{ item.d.modelId }}</span
                          >
                        </span>
                      </div>
                    </div>
                  </th>
                  <td v-if="bench" class="task-value">
                    <span>{{ selectedTask }} / 100</span>
                    <strong v-if="scoreFor(item.d.model) != null">{{
                      fmt(scoreFor(item.d.model))
                    }}</strong
                    ><template v-else>—</template>
                  </td>
                  <td class="context">
                    <span>Context</span
                    >{{ item.d.context == null ? '—' : counts.format(item.d.context) }}
                  </td>
                  <td class="rates">
                    <span>Input / output per 1M</span>
                    {{ price(item.d.inputUsd) }} <i>/</i> {{ price(item.d.outputUsd) }}
                    <small v-if="item.d.freeTier" class="free">Free tier</small>
                  </td>
                  <td class="throughput">
                    <span>Tokens / s</span>
                    <strong>{{ fmt(item.d.tokensPerSecond) }}</strong>
                    <div v-if="item.d.tokensPerSecond != null" class="speed-bar" aria-hidden="true">
                      <i :style="{ width: (100 * item.d.tokensPerSecond) / fastest + '%' }"></i>
                    </div>
                  </td>
                  <td class="evidence">
                    <span :title="evidenceLabels[item.kind]"
                      ><span class="dot" :class="item.kind"></span
                      >{{
                        item.kind === 'probe'
                          ? 'Measured'
                          : item.kind === 'provider'
                            ? 'Provider'
                            : item.kind === 'catalog'
                              ? 'Catalog'
                              : 'Inventory'
                      }}</span
                    >
                    <span v-if="item.caps.length" class="cap-summary" :title="item.caps.join(', ')"
                      >{{ item.caps[0]
                      }}<template v-if="item.caps.length > 1">
                        +{{ item.caps.length - 1 }}</template
                      ></span
                    >
                    <ChevronRight :size="15" aria-hidden="true" />
                  </td>
                </tr>
              </tbody>
            </table>
            <div v-if="rows.length" class="page-row flex items-center justify-between">
              <span
                >{{ counts.format(offset + 1) }}–{{ counts.format(offset + rows.length) }} of
                {{ counts.format(matched.length) }}</span
              >
              <nav aria-label="Pagination" class="flex items-center gap-3">
                <button class="button" :disabled="page <= 1" @click="go(page - 1)">
                  <ChevronLeft :size="15" aria-hidden="true" />Previous
                </button>
                <span>Page {{ page }} of {{ pages }}</span>
                <button class="button" :disabled="page >= pages" @click="go(page + 1)">
                  Next<ChevronRight :size="15" aria-hidden="true" />
                </button>
              </nav>
            </div>
            <p class="guide">
              A dash means unknown or ambiguous. Quality shows one matching LiveBench model score for
              the selected task. Speed compares short OpenRouter probes against the fastest matching
              route. A zero price does not guarantee a free plan.
            </p>
            <details class="panel coverage-note">
              <summary>Where the data comes from</summary>
              <p>Full catalog · {{ fmt(directory.items.length) }} deployments</p>
              <div v-for="kind in evidenceOrder.filter((k) => directory?.totals[k])" :key="kind">
                <span class="dot" :class="kind"></span>{{ evidenceLabels[kind] }} ·
                {{ fmt(directory.totals[kind]) }}
              </div>
              <p v-if="bench">
                {{ fmt(bench.results.size) }} model references have related scores across
                {{ fmt(bench.coverage) }} deployments. The trophy indicates a model evaluation. Speed is
                specific to the listed route.
              </p>
            </details>
          </section>
        </div>
        <div class="archives">
          <h2>Research archive</h2>
          <a class="pilot-cta" href="#quality/ifeval"
            ><FlaskConical :size="17" aria-hidden="true" />
            <span>IFEval pilot <small>24 prompts across four models</small></span
            ><ChevronRight :size="16" aria-hidden="true"
          /></a>
          <a class="cpu-cta" href="#speed/cpu"
            ><Gauge :size="17" aria-hidden="true" />
            <span>CPU measurements <small>SmolLM2 and Qwen2.5</small></span
            ><ChevronRight :size="16" aria-hidden="true"
          /></a>
        </div>
      </template>
      <Contribute
        v-else-if="view.id === 'contribute'"
        :key="route"
        :item="directory.byId.get(route.split('/')[1])"
      />
      <Lab v-else-if="view.id === 'lab'" />
      <template v-else-if="view.id === 'speed'">
        <nav aria-label="Measurement source" class="sources-nav">
          <a href="#speed" :aria-current="route !== '#speed/cpu' ? 'page' : undefined"
            >OpenRouter data</a
          >
          <a href="#speed/cpu" :aria-current="route === '#speed/cpu' ? 'page' : undefined"
            >CPU archive</a
          >
        </nav>
        <CpuRuns v-if="route === '#speed/cpu'" />
        <Speed v-else-if="bench" :bench="bench" :directory="directory" @open="openDetail" />
        <p v-else-if="!benchError">Loading route measurements…</p>
      </template>
      <template v-else-if="view.id === 'quality'">
        <nav aria-label="Quality source" class="sources-nav">
          <a href="#quality" :aria-current="route !== '#quality/ifeval' ? 'page' : undefined"
            >External scores</a
          >
          <a href="#quality/ifeval" :aria-current="route === '#quality/ifeval' ? 'page' : undefined"
            >IFEval pilot</a
          >
        </nav>
        <IFEval v-if="route === '#quality/ifeval'" />
        <Quality
          v-else-if="bench"
          :route="route"
          :bench="bench"
          :directory="directory"
          @open="openDetail"
        />
        <p v-else-if="!benchError">Loading quality data…</p>
      </template>
      <template v-else-if="bench">
        <Compare
          v-if="view.id === 'compare'"
          :bench="bench"
          :directory="directory"
          :ids="selection"
          @toggle="toggle"
          @reset="selection = []"
          @open="openDetail"
        />
      </template>
      <p v-else-if="!benchError">Loading benchmarks…</p>
      <Detail
        v-if="selected"
        :bench="bench"
        :key="selected"
        :item="directory.byId.get(selected)"
        :sources="directory.sources"
        @close="close"
      />
    </template>
  </main>
  <footer class="wrap flex items-center justify-between">
    <span
      >Model Index
      <template v-if="directory"
        >· v{{ directory.version }} ·
        <span :title="directory.revision">{{ directory.revision.slice(0, 12) }}</span></template
      ></span
    >
    <a href="./api/v1/benchmarks.json" download="benchmarks.json"
      >Benchmark JSON <ArrowDownToLine :size="14"
    /></a>
    <a href="./docs/sources.html">Source review</a>
    <a href="./NOTICES.txt">Credits and licenses</a>
    <a href="./api/v1/manifest.json">API manifest <ArrowUpRight :size="14" aria-hidden="true" /></a>
  </footer>
</template>
