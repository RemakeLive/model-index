<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowUpRight, Download, ExternalLink, Search } from '@lucide/vue'
import { ranked, median, fmt, filterTerms, downloadJSON, type Bench, type Result } from './bench'
import { date, type Directory } from './catalog'
const props = defineProps<{
  bench: Bench
  directory: Directory
  compact?: boolean
  route?: string
  selectedMetric?: string
  modelRefs?: Set<string>
}>()
const emit = defineEmits<{ open: [string]; metric: [string] }>()
const suiteId = ref('quality')
const metric = ref(props.selectedMetric ?? 'lb-2026-12-16-long-agentic')
const search = ref('')
const chosen = ref('')
const limit = ref(15)
const suites = computed(() => props.bench.file.suites)
const suite = computed(() => suites.value.find((s) => s.id === suiteId.value) ?? suites.value[0])
const task = computed(
  () => suite.value.metrics.find((m) => m.id === metric.value) ?? suite.value.metrics[0],
)
const top = computed(() => ranked(suite.value, task.value.id))
const visible = computed(() =>
  top.value.filter(
    (r) =>
      (!props.modelRefs || r.refs.some((ref) => props.modelRefs!.has(ref))) &&
      filterTerms(r.subject + ' ' + r.refs.join(' '), search.value),
  ),
)
const scores = computed(() => visible.value.slice(0, props.compact ? 6 : limit.value))
const current = computed(
  () => visible.value.find((r) => r.subject === chosen.value) ?? visible.value[0],
)
const links = computed(() =>
  current.value ? props.directory.items.filter((i) => current.value.refs.includes(i.d.model)) : [],
)
const selectedTasks = computed(() =>
  suite.value.metrics.filter((m) => current.value?.scores[m.id] != null),
)
const label = (r: Result) =>
  r.subject
    .split(' [')[0]
    .split('-')
    .map((part) => {
      if (!part) return ''
      if (['gpt', 'glm', 'oss'].includes(part)) return part.toUpperCase()
      return part[0].toUpperCase() + part.slice(1)
    })
    .join(' ')
const effort = (r: Result) =>
  r.subject.match(/\[\d{4}-\d{2}-\d{2}, (.+)\]$/)?.[1].replace(', refusal fallback', ' · fallback')
const taskMedian = computed(() => median(top.value.map((r) => r.scores[task.value.id])))
const scoreBand = computed(() => {
  const bins = Array.from({ length: 20 }, () => 0)
  for (const r of top.value) bins[Math.min(19, Math.floor(r.scores[task.value.id] / 5))]++
  return bins
})
const delta = computed(() =>
  Number(((current.value?.scores[task.value.id] ?? 0) - (taskMedian.value ?? 0)).toFixed(2)),
)
const score = (r: Result) =>
  Number(r.scores[task.value.id].toFixed(3)).toLocaleString('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 3,
  })
function path(r?: Result) {
  return (
    '#quality/' + suite.value.id + '/' + task.value.id + (r ? '/' + suite.value.rows.indexOf(r) : '')
  )
}
function select(r: Result) {
  if (props.compact) location.hash = path(r)
  else {
    location.hash = path(r)
    chosen.value = r.subject
    if (innerWidth <= 920) {
      const sheet = document.getElementById('score-sheet')
      sheet?.focus({ preventScroll: true })
      sheet?.scrollIntoView({ block: 'start' })
    }
  }
}
function chooseSource(e: Event) {
  location.hash = '#quality/' + (e.target as HTMLSelectElement).value
}
function navigate(e: Event) {
  const id = (e.target as HTMLSelectElement).value
  if (props.compact) {
    metric.value = id
    emit('metric', id)
  } else location.hash = '#quality/' + suite.value.id + '/' + id
}
watch(
  () => props.route,
  (value, old) => {
    if (props.compact) return
    const [, id, key, n] = value?.split('/') ?? []
    suiteId.value = id || 'quality'
    metric.value = key || 'lb-2026-12-16-long-agentic'
    const scope = (route?: string) => route?.split('/').slice(0, 3).join('/')
    if (scope(old) !== scope(value)) {
      search.value = ''
      limit.value = 15
    }
    chosen.value = suite.value.rows[Number(n)]?.subject ?? ''
    if (chosen.value && !visible.value.some((r) => r.subject === chosen.value)) search.value = ''
  },
  { immediate: true },
)
watch(search, () => {
  limit.value = 15
})
</script>
<template>
  <div :class="compact ? 'quality-brief' : 'quality-full'">
    <div v-if="!compact" class="bar-controls">
      <label
        >Source<select class="mini-select" :value="suite.id" @change="chooseSource">
          <option v-for="s in suites" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select></label
      >
      <label
        >Benchmark<select class="mini-select" :value="task.id" @change="navigate">
          <option v-for="m in suite.metrics" :key="m.id" :value="m.id">{{ m.name }}</option>
        </select></label
      >
      <div class="search control">
        <Search :size="17" /><input
          type="search"
          v-model="search"
          aria-label="Search evaluations"
          placeholder="Search evaluations"
        />
      </div>
      <button
        class="button"
        @click="
          downloadJSON(
            {
              source: suite.url,
              notice: suite.notice,
              publisher: suite.publisher,
              licenseUrl: suite.licenseUrl,
              changes: 'Selected a task and matching rows. See source for original values.',
              license: suite.license,
              metric: task,
              protocol: suite.protocol,
              rows: visible.map((r) => ({
                subject: r.subject,
                score: r.scores[task.id],
                url: r.url ?? suite.url,
              })),
            },
            task.id + '.json',
          )
        "
      >
        <Download :size="15" /> Export
      </button>
    </div>
    <div :class="{ 'two-up': !compact }">
      <section class="panel ranking">
        <div class="panel-head">
          <h2>{{ compact ? 'Task leaders' : task.name }}</h2>
          <select
            v-if="compact"
            class="mini-select"
            :value="task.id"
            @change="navigate"
            aria-label="Quality benchmark"
          >
            <option v-for="m in suite.metrics.slice(0, 7)" :key="m.id" :value="m.id">
              {{ m.name.split(' · ')[0].replace('Long agentic tasks', 'Agentic tasks') }}
            </option>
          </select>
        </div>
        <div class="under">
          {{ suite.publisher }} ·
          {{ compact ? task.name.split(' · ')[1] : fmt(visible.length) + ' results' }} ·
          {{ modelRefs ? 'Global rank · ' : '' }}Score / 100
        </div>
        <div class="ranks">
          <button
            v-for="r in scores"
            :key="r.subject"
            :class="{ active: !compact && current === r }"
            :title="r.subject"
            :aria-pressed="compact ? undefined : current === r"
            class="rank"
            @click="select(r)"
          >
            <span class="pos">{{
              top.findIndex((t) => t.scores[task.id] === r.scores[task.id]) + 1
            }}</span>
            <span class="subject"
              >{{ compact ? label(r) : r.subject
              }}<small v-if="compact && effort(r)">{{ effort(r) }}</small></span
            >
            <span class="track"><i :style="{ width: r.scores[task.id] + '%' }"></i></span>
            <strong>{{ score(r) }}</strong>
          </button>
          <p class="empty-chart" v-if="!scores.length">
            {{
              compact
                ? 'No matching model has a verified result for this task.'
                : 'No matching evaluations.'
            }}
          </p>
        </div>
        <div v-if="compact" class="panel-foot">
          <a :href="path()">All quality results <ArrowUpRight :size="15" /></a>
        </div>
        <button v-else-if="visible.length > limit" class="button" @click="limit += 25">
          Show more
        </button>
      </section>
      <section v-if="!compact && current" id="score-sheet" tabindex="-1" class="panel score-sheet">
        <p class="eyebrow">{{ suite.publisher }} · Selected result</p>
        <h2>{{ current.subject }}</h2>
        <div class="distribution" v-if="taskMedian != null">
          <div>
            <strong>{{ score(current) }}</strong> / 100
            <p>
              {{ fmt(Math.abs(delta)) }} points
              {{ delta === 0 ? 'from' : delta > 0 ? 'above' : 'below' }} the median of
              {{ fmt(taskMedian) }}
            </p>
          </div>
          <div
            class="density"
            role="img"
            :aria-label="
              'Distribution of ' +
              top.length +
              ' results in five point intervals. ' +
              scoreBand.join(', ')
            "
          >
            <div class="bins">
              <span
                v-for="(n, i) in scoreBand"
                :key="i"
                :title="i * 5 + ' to ' + (i + 1) * 5 + ' · ' + n + ' results'"
                :style="{ height: (100 * n) / Math.max(1, ...scoreBand) + '%' }"
                :class="{ highlight: Math.min(19, Math.floor(current.scores[task.id] / 5)) === i }"
              ></span>
            </div>
            <div class="extents">
              <span>0</span><span>{{ top.length }} results</span><span>100</span>
            </div>
          </div>
        </div>
        <p class="under">{{ task.description }}</p>
        <div class="profile">
          <a
            v-for="m in selectedTasks"
            :key="m.id"
            :href="'#quality/' + suite.id + '/' + m.id + '/' + suite.rows.indexOf(current)"
            :class="{ chosen: m.id === task.id }"
          >
            <span>{{ m.name.split(' · ')[0] }}</span>
            <span class="track"><i :style="{ width: current.scores[m.id] + '%' }"></i></span>
            <b>{{ current.scores[m.id] }}</b>
          </a>
        </div>
        <a
          class="action-link"
          :href="current.url || suite.url"
          target="_blank"
          rel="noopener noreferrer"
          >Original results <ExternalLink :size="14"
        /></a>
        <p class="under">{{ current.mapping || 'No verified link to a catalog model.' }}</p>
        <details v-if="links.length">
          <summary>{{ links.length }} related deployments</summary>
          <button class="related" v-for="i in links" :key="i.d.id" @click="emit('open', i.d.id)">
            {{ i.d.provider }} · {{ i.d.modelId }}
          </button>
        </details>
      </section>
    </div>
    <section v-if="!compact" class="panel source-note">
      <h2>{{ suite.name }}</h2>
      <p>{{ suite.protocol }}</p>
      <a :href="suite.url" target="_blank" rel="noreferrer"
        >{{ suite.publisher }} · Retrieved {{ date(suite.retrievedAt) }}</a
      >
      <a :href="suite.licenseUrl" target="_blank" rel="noreferrer">{{ suite.license }}</a>
    </section>
  </div>
</template>
