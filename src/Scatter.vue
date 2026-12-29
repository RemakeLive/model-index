<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChartScatter } from '@lucide/vue'
import { price, type Item } from './catalog'
import { fmt, type Bench } from './bench'
import { bestByPrice, plotRows, series, type Axis } from './market'
const props = defineProps<{ items: Item[]; compact?: boolean; bench: Bench; metric?: string }>()
const emit = defineEmits<{ open: [string] }>()
const mode = ref<Axis>(props.compact ? 'market' : 'ttftMs')
const market = computed(() => mode.value === 'market')
const active = ref('')
const metricId = ref('lb-2026-12-16-long-agentic')
const available = computed(
  () => props.bench.file.suites.find((s) => s.id === 'quality')?.metrics.slice(0, 7) ?? [],
)
const metric = computed(
  () => available.value.find((m) => m.id === (props.metric || metricId.value)) ?? available.value[0],
)
const task = computed(() =>
  metric.value.name.split(' · ')[0].replace('Long agentic tasks', 'Agentic tasks'),
)
const scale = (v: number, lo: number, hi: number) => (100 * Math.log(v / lo)) / Math.log(hi / lo)
const hide = ref<number[]>([])
function toggle(i: number) {
  hide.value = hide.value.includes(i) ? hide.value.filter((v) => v !== i) : [...hide.value, i]
}
const points = computed(() => plotRows(props.items, props.bench, metric.value.id, mode.value))
const ranges = computed(() => {
  const xs = points.value.map((p) => p.x)
  if (mode.value === 'quality') return [0, 100]
  if (mode.value === 'ttftMs') return [Math.min(200, ...xs), Math.max(2000, ...xs)]
  return [Math.min(0.01, ...xs), Math.max(100, ...xs)]
})
const yRange = computed(() => [
  Math.min(40, ...points.value.map((p) => p.y)),
  Math.max(240, ...points.value.map((p) => p.y)),
])
const ticks = computed(() =>
  mode.value === 'quality'
    ? [0, 20, 40, 60, 80, 100]
    : mode.value === 'ttftMs'
      ? [200, 400, 800, 1600]
      : [0.01, 0.1, 1, 10, 100],
)
const yTicks = computed(() => (market.value ? [0, 25, 50, 75, 100] : [40, 60, 100, 150, 240]))
const x = (n: number) => (mode.value === 'quality' ? n : scale(n, ranges.value[0], ranges.value[1]))
const y = (n: number) => 100 - (market.value ? n : scale(n, yRange.value[0], yRange.value[1]))
const visible = computed(() =>
  points.value
    .filter((p) => !hide.value.includes(p.band))
    .map((p) => ({ ...p, cx: x(p.x), cy: y(p.y) })),
)
const dots = computed(() => {
  const grouped = new Map<string, (typeof visible.value)[number]>()
  for (const p of visible.value) {
    const k = [p.x, p.y, p.band].join(':')
    if (!grouped.has(k)) grouped.set(k, p)
  }
  return [...grouped.values()].sort((a, b) => b.band - a.band)
})
const frontier = ref(true)
const frontierLine = computed(() => {
  if (!market.value || !frontier.value) return ''
  const best = bestByPrice(visible.value)
  if (!best.length) return ''
  return (
    best.map((p, i) => (i ? 'H' + p.cx + ' V' + p.cy : 'M' + p.cx + ' ' + p.cy)).join(' ') + ' H100'
  )
})
const hover = computed(() => visible.value.find((p) => p.item.d.id === active.value))
const anchor = computed(
  () =>
    hover.value ??
    (market.value
      ? visible.value.reduce<(typeof visible.value)[number] | undefined>(
          (best, p) => (!best || p.y > best.y ? p : best),
          undefined,
        )
      : undefined),
)
const labelX = computed(() =>
  mode.value === 'quality'
    ? 'LiveBench · ' + task.value + ' / 100'
    : mode.value === 'ttftMs'
      ? 'Time to first token (ms)'
      : 'Output price (USD / 1M tokens)',
)
const labelY = computed(() => (market.value ? task.value + ' / 100' : 'Throughput (tok/s)'))
const summary = computed(() =>
  market.value
    ? 'Non-deprecated listings with a positive output price and one linked score for this task. Shared coordinates overlap.'
    : 'Short OpenRouter probes. Medians apply to the measured route only.',
)
watch([mode, metric, () => props.items], () => {
  active.value = ''
})
watch(mode, () => {
  hide.value = []
})
function move(e: PointerEvent) {
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const mx = e.clientX - box.left,
    my = e.clientY - box.top
  let min = 18 ** 2,
    id = ''
  for (const p of dots.value) {
    const dist = ((p.cx * box.width) / 100 - mx) ** 2 + ((p.cy * box.height) / 100 - my) ** 2
    if (dist < min) {
      min = dist
      id = p.item.d.id
    }
  }
  active.value = id
}
function step(e: KeyboardEvent) {
  const a = visible.value
  if (!a.length) return
  if (e.key === 'Escape') {
    active.value = ''
    return
  }
  if (e.key === 'Enter' && anchor.value) {
    e.preventDefault()
    emit('open', anchor.value.item.d.id)
    return
  }
  const index = a.findIndex((p) => p.item.d.id === active.value)
  const moves: Record<string, number> = {
    ArrowLeft: Math.max(0, index - 1),
    ArrowRight: Math.min(a.length - 1, index + 1),
    Home: 0,
    End: a.length - 1,
  }
  if (Object.hasOwn(moves, e.key)) {
    e.preventDefault()
    active.value = a[moves[e.key]].item.d.id
  }
}
function click(e: MouseEvent) {
  const id = (e.target as SVGCircleElement).dataset.id || hover.value?.item.d.id
  if (id) emit('open', id)
}
</script>
<template>
  <section class="panel scatter orbit" :class="{ compact }">
    <div class="panel-head">
      <h2>
        <ChartScatter :size="19" aria-hidden="true" />{{
          market ? 'Price vs. quality' : 'Generation speed'
        }}
      </h2>
      <select v-model="mode" class="mini-select" aria-label="Horizontal axis">
        <option v-if="compact" value="market">Price × quality</option>
        <option value="ttftMs">Speed × latency</option>
        <option value="outputUsd">Speed × price</option>
        <option value="quality">Speed × quality</option>
      </select>
    </div>
    <div class="under" :title="summary">
      {{ fmt(visible.length) }} routes ·
      {{
        market
          ? 'LiveBench model scores · Log price scale'
          : mode === 'quality'
            ? 'LiveBench · Log speed scale'
            : 'OpenRouter medians · Log scales'
      }}
    </div>
    <select
      v-if="mode === 'quality' && !compact"
      v-model="metricId"
      aria-label="Trade-off benchmark"
      class="mini-select"
    >
      <option v-for="m in available" :key="m.id" :value="m.id">{{ m.name }}</option>
    </select>
    <div class="chart-unit">
      {{ labelY }}
      <button
        v-if="market"
        :aria-pressed="frontier"
        class="frontier-toggle"
        @click="frontier = !frontier"
        title="Highest observed task score at or below each price in the visible set"
      >
        <svg
          width="19"
          height="12"
          viewBox="0 0 19 12"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          aria-hidden="true"
        >
          <path d="M0 10H7V6H12V2H19" />
        </svg>
        Best score by budget
      </button>
    </div>
    <div
      class="plot"
      role="group"
      :aria-label="
        labelY + ' by ' + labelX + '. ' + summary + ' Arrow keys browse. Enter opens a route.'
      "
      :tabindex="visible.length ? 0 : -1"
      @keydown="step"
      @blur="active = ''"
      @pointermove="move"
      @pointerleave="active = ''"
      @click="click"
    >
      <div v-for="v in yTicks" :key="'y' + v" class="axis-y" :style="{ top: y(v) + '%' }">
        <span>{{ v }}</span>
      </div>
      <div v-for="v in ticks" :key="'x' + v" class="axis-x" :style="{ left: x(v) + '%' }">
        <span>{{ mode === 'market' || mode === 'outputUsd' ? '$' + v : fmt(v) }}</span>
      </div>
      <svg
        v-if="frontierLine"
        class="frontier"
        viewBox="0 0 100 100"
        width="100%"
        height="100%"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          :d="frontierLine"
          stroke="#a7f8da"
          stroke-width="1.35"
          vector-effect="non-scaling-stroke"
          stroke-linejoin="round"
          fill="none"
        />
      </svg>
      <svg width="100%" height="100%" role="img" :aria-label="labelY + ' by ' + labelX">
        <circle
          v-for="p in dots"
          :key="p.item.d.id"
          :data-id="p.item.d.id"
          :cx="p.cx + '%'"
          :cy="p.cy + '%'"
          :r="market ? 3.4 : 5.8"
          :fill="series[p.band].color"
          :opacity="market && p.band === 4 ? 0.56 : 0.94"
          stroke="#0b2030"
          stroke-width=".65"
        />
      </svg>
      <div v-if="hover" class="cross" :style="{ left: hover.cx + '%', top: hover.cy + '%' }"></div>
      <div
        class="picked"
        v-if="anchor"
        :style="{ left: anchor.cx + '%', top: anchor.cy + '%', color: series[anchor.band].color }"
      ></div>
      <div v-if="!visible.length" class="plot-empty">
        No matching {{ market ? 'prices and scores' : 'probes' }} for these axes
      </div>
      <span v-if="visible.length" class="key-hint">← → Browse · Enter opens details</span>
    </div>
    <div class="x-title">{{ labelX }}</div>
    <div class="chart-base">
      <div class="series">
        <button
          v-for="(s, i) in series"
          v-show="points.some((p) => p.band === i)"
          :key="s.name"
          :aria-pressed="!hide.includes(i)"
          @click="toggle(i)"
        >
          <span class="dot" :style="{ background: s.color }"></span>{{ s.name }}
        </button>
      </div>
      <div class="readout" aria-live="polite">
        <button v-if="anchor" @click="emit('open', anchor.item.d.id)" class="tooltip">
          <b>{{ anchor.item.title }}</b> · {{ anchor.item.d.provider }}
          <span v-if="market">{{ price(anchor.x) }} / 1M · {{ fmt(anchor.y) }} pts</span>
          <span v-else
            >{{ fmt(anchor.y) }} tok/s · {{ fmt(anchor.item.d.ttftMs) }} ms
            <template v-if="mode === 'quality'">· {{ fmt(anchor.x) }} pts</template
            ><template v-else-if="mode === 'outputUsd'">· {{ price(anchor.x) }} / 1M</template></span
          >
        </button>
        <span v-else-if="visible.length">Select a point to inspect its source</span>
      </div>
    </div>
  </section>
</template>
