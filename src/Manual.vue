<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { Download, NotebookPen, Trash2 } from '@lucide/vue'
import { fmt, downloadJSON } from './bench'

const key = 'model-index:manual:v1'
const kind = ref<'score' | 'time'>('score')
const model = ref(''),
  revision = ref(''),
  method = ref(''),
  url = ref(''),
  backend = ref(''),
  task = ref('')
const today = new Date().toISOString().slice(0, 10)
const day = ref(today)
const score = ref<number | string>(''),
  tokens = ref<number | string>(''),
  elapsed = ref<number | string>(''),
  ttft = ref<number | string>('')
const error = ref('')
type Entry = {
  model: string
  revision: string
  method: string
  day: string
  source: string
  recordedAt: string
} & (
  | { kind: 'score'; task: string; score: number }
  | {
      kind: 'time'
      backend: string
      elapsedMs: number
      tokens: number
      ttftMs?: number
      tokensPerSecond: number
    }
)
const entries = shallowRef<Entry[]>([])
const preview = shallowRef<Entry>()
try {
  const data = JSON.parse(localStorage.getItem(key) ?? '[]')
  if (
    !Array.isArray(data) ||
    data.some((i) => !i?.model || !i.revision || !['time', 'score'].includes(i.kind))
  )
    throw Error()
  entries.value = data
} catch {
  error.value = 'Could not read manual records. Storage may be disabled.'
}
const valid = computed(
  () =>
    day.value <= today &&
    day.value.length === 10 &&
    model.value.trim() &&
    revision.value.trim() &&
    method.value.trim() &&
    (kind.value === 'score'
      ? task.value.trim() &&
        score.value !== '' &&
        +score.value >= 0 &&
        +score.value <= 100 &&
        url.value.trim()
      : backend.value.trim() &&
        Number.isSafeInteger(+tokens.value) &&
        +tokens.value > 0 &&
        +elapsed.value > 0),
)
function review() {
  error.value = ''
  if (!valid.value) {
    error.value = 'Check all required fields.'
    return
  }
  if (url.value.trim()) {
    try {
      const u = new URL(url.value)
      if (u.protocol !== 'https:' || u.username || u.password || u.search) throw Error()
    } catch {
      error.value = 'Use a public HTTPS link without credentials or query parameters.'
      return
    }
  }
  const common = {
    model: model.value.trim(),
    revision: revision.value.trim(),
    method: method.value.trim(),
    source: url.value.trim(),
    day: day.value,
    recordedAt: new Date().toISOString(),
  }
  preview.value =
    kind.value === 'score'
      ? { ...common, kind: 'score', task: task.value.trim(), score: Number(score.value) }
      : {
          ...common,
          kind: 'time',
          backend: backend.value.trim(),
          elapsedMs: Number(elapsed.value),
          tokens: Number(tokens.value),
          ttftMs: ttft.value === '' ? undefined : Number(ttft.value),
          tokensPerSecond: (1000 * Number(tokens.value)) / Number(elapsed.value),
        }
}
function persist(rows: Entry[]) {
  try {
    localStorage.setItem(key, JSON.stringify(rows))
    entries.value = rows
    error.value = ''
    return true
  } catch {
    error.value = 'Could not save. Export the record or enable browser storage.'
    return false
  }
}
function save() {
  if (!preview.value || !persist([preview.value, ...entries.value])) return
  preview.value = undefined
  score.value = tokens.value = elapsed.value = ttft.value = ''
}
function exportRows(rows: Entry[]) {
  downloadJSON({ version: 1, review: 'unverified', entries: rows }, 'manual-evidence.json')
}
</script>
<template>
  <section class="panel manual-book">
    <div class="panel-head">
      <h2><NotebookPen :size="18" /> Manual evidence</h2>
      <button v-if="entries.length" class="button" @click="exportRows(entries)">
        <Download :size="14" />Export records
      </button>
    </div>
    <p>
      Transcribe one result with its source or record a timed generation. These unverified notes stay in
      this browser and never enter public rankings. Do not include private links or secrets.
    </p>
    <p v-if="error" role="alert">{{ error }}</p>
    <form v-if="!preview" @submit.prevent="review">
      <div class="manual-fields">
        <label
          >Measurement<select v-model="kind">
            <option value="score">Published score</option>
            <option value="time">Generation timing</option>
          </select></label
        >
        <label>Model identifier<input v-model="model" maxlength="256" required /></label>
        <label>Revision or digest<input v-model="revision" maxlength="256" required /></label>
        <label>Observation date<input type="date" v-model="day" :max="today" required /></label>
        <template v-if="kind === 'score'">
          <label>Benchmark and version<input v-model="task" maxlength="256" required /></label>
          <label
            >Score out of 100<input v-model="score" type="number" min="0" max="100" step="any" required
          /></label>
        </template>
        <template v-else>
          <label>Backend and hardware<input v-model="backend" maxlength="256" required /></label>
          <label
            >Decoded tokens<input v-model="tokens" type="number" min="1" step="1" required
          /></label>
          <label
            >Decode duration (ms)<input v-model="elapsed" type="number" min="0.001" step="any" required
          /></label>
          <label
            >First token (ms, optional)<input v-model="ttft" type="number" step="any" min="0"
          /></label>
        </template>
        <label
          >Source URL {{ kind === 'time' ? '(optional)' : ''
          }}<input v-model="url" type="url" placeholder="https://" :required="kind === 'score'"
        /></label>
        <label>Protocol and settings<input v-model="method" maxlength="600" required /></label>
      </div>
      <p v-if="kind === 'time'">
        Use exact tokenizer counts and the corresponding decode duration. Exclude prompt processing.
        Record the wait for the first token separately.
      </p>
      <button class="button primary" type="submit">Review record</button>
    </form>
    <div v-else>
      <h3>
        {{ preview.model }} ·
        {{
          preview.kind === 'score' ? preview.score + ' / 100' : fmt(preview.tokensPerSecond) + ' tok/s'
        }}
      </h3>
      <pre>{{ JSON.stringify(preview, null, 2) }}</pre>
      <div class="lab-actions">
        <button class="button primary" @click="save">Save record</button>
        <button class="button" @click="exportRows([preview])">Download record</button>
        <button class="button" @click="preview = undefined">Edit</button>
      </div>
    </div>
    <details class="lab-record" v-for="(record, i) in entries" :key="record.recordedAt">
      <summary>
        {{ record.model }} · {{ record.day }} ·
        {{
          record.kind === 'score'
            ? record.task + ' · ' + record.score + ' / 100'
            : fmt(record.tokensPerSecond) + ' tok/s'
        }}
      </summary>
      <pre>{{ JSON.stringify(record, null, 2) }}</pre>
      <button class="button" @click="persist(entries.filter((_, j) => j !== i))">
        <Trash2 :size="14" />Remove record
      </button>
    </details>
  </section>
</template>
