<script setup lang="ts">
import Manual from './Manual.vue'
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { Copy, Download, Gauge, ListChecks, NotebookPen } from '@lucide/vue'
import { downloadJSON, fmt } from './bench'
import { grade, prompts, readSession, readSpeed, sessionKey, type Session } from './lab'
import './lab.css'

const manual = ref(false)
const mode = ref<'quality' | 'speed'>('quality')
const modelId = ref('')
const revision = ref('')
const settings = ref('')
const empty = () => prompts.map(() => '' as string)
const answers = ref(empty())
const ready = computed(() => answers.value.filter((a) => a.trim()).length)
const preview = shallowRef<Session>()
const records = shallowRef<Session[]>([])
const result = ref<HTMLElement>()
const message = ref('')
const problem = ref('')
const storageNote = ref('')
const busy = ref(false)
const prefix = 'model-index:lab:v1:'
const copied = ref<number>()
let timer: number

function load() {
  const sessions: Session[] = []
  storageNote.value = ''
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue
      try {
        const session = readSession(JSON.parse(localStorage.getItem(key)!))
        if (key !== prefix + sessionKey(session)) throw Error()
        sessions.push(session)
      } catch {
        storageNote.value = 'Some unreadable records were skipped.'
      }
    }
    records.value = sessions.sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  } catch {
    storageNote.value = 'Storage unavailable. Download your review before leaving this page.'
  }
}

function update(event: StorageEvent) {
  if (!event.key || event.key.startsWith(prefix)) load()
}
onMounted(() => {
  load()
  window.addEventListener('storage', update)
})
onUnmounted(() => {
  window.clearTimeout(timer)
  window.removeEventListener('storage', update)
})

function reset() {
  preview.value = undefined
  problem.value = message.value = ''
}
function toggle(next: typeof mode.value) {
  reset()
  mode.value = next
}
function show(session: Session) {
  preview.value = session
  nextTick(() => result.value?.focus())
}
function score() {
  reset()
  try {
    show(grade(modelId.value, revision.value, settings.value, answers.value))
    answers.value = empty()
  } catch (error) {
    problem.value = (error as Error).message
  }
}
async function copyPrompt(i: number) {
  problem.value = ''
  try {
    await navigator.clipboard.writeText(prompts[i].text)
    window.clearTimeout(timer)
    copied.value = i
    timer = window.setTimeout(() => {
      copied.value = undefined
    }, 1800)
  } catch {
    problem.value = 'Clipboard unavailable. Select and copy the prompt text manually.'
  }
}

async function importFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  input.value = ''
  busy.value = true
  reset()
  try {
    if (file.size > 256 * 1024) throw Error('Select a CLI report under 256 KiB.')
    show(readSpeed(JSON.parse(await file.text())))
  } catch (error) {
    problem.value =
      error instanceof SyntaxError ? 'The selected file is not valid JSON.' : (error as Error).message
  } finally {
    busy.value = false
  }
}
function save() {
  const session = preview.value
  if (!session) return
  const key = prefix + sessionKey(session)
  try {
    if (localStorage.getItem(key) !== null) {
      problem.value = 'This session is already in the notebook.'
      return
    }
    localStorage.setItem(key, JSON.stringify(session))
    reset()
    load()
    message.value = 'Session saved in this browser.'
  } catch {
    problem.value = 'Could not save locally. Download this session to keep it.'
  }
}
function remove(session: Session) {
  if (!window.confirm('Remove this session for ' + session.modelId + ' from this browser?')) return
  try {
    localStorage.removeItem(prefix + sessionKey(session))
    load()
    message.value = 'Session removed.'
    problem.value = ''
  } catch {
    problem.value = 'Could not remove the session. Check browser storage settings.'
  }
}
function exportBook() {
  downloadJSON(
    { version: 1, kind: 'private-notebook', sessions: records.value },
    'model-index-notebook.json',
  )
}
function date(iso: string) {
  return new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
}
</script>

<template>
  <div class="lab">
    <div class="lab-intro">
      <span>Run six prompt checks, review an offline report or enter results manually.</span
      ><button class="button" @click="manual = !manual">
        {{ manual ? 'Back to tests' : 'Add manual evidence' }}
      </button>
    </div>
    <Manual v-if="manual" />
    <div v-show="!manual" class="lab-layout">
      <section class="panel lab-work" aria-label="New session">
        <div class="lab-modes" role="group" aria-label="Session type">
          <button
            :aria-pressed="mode === 'quality'"
            :disabled="busy || !!preview"
            @click="toggle('quality')"
          >
            <ListChecks :size="17" aria-hidden="true" />Prompt check
          </button>
          <button
            :aria-pressed="mode === 'speed'"
            :disabled="busy || !!preview"
            @click="toggle('speed')"
          >
            <Gauge :size="17" aria-hidden="true" />Speed report
          </button>
        </div>
        <p v-if="problem" role="alert" class="lab-error">{{ problem }}</p>
        <p v-if="message" role="status" class="lab-note">{{ message }}</p>

        <div v-if="preview" ref="result" tabindex="-1" class="lab-review">
          <h2>Review session</h2>
          <p>
            <strong>{{ preview.modelId }}</strong> · {{ date(preview.startedAt) }}
          </p>
          <template v-if="preview.kind === 'exact-match'">
            <p>Version {{ preview.revision }} · {{ preview.settings }}</p>
            <div class="lab-score">{{ preview.correct }} / {{ preview.total }} exact matches</div>
            <p>
              Prompt check v1 · Each answer has equal weight. This small public set cannot establish
              general model quality.
            </p>
            <ol class="lab-review-list">
              <li v-for="(task, i) in prompts" :key="task.topic">
                <span>{{ task.topic }}</span>
                <strong :class="{ 'lab-miss': !preview.matches[i] }">{{
                  preview.matches[i] ? 'Match' : 'Miss'
                }}</strong>
                <span
                  >Expected <code>{{ task.answer }}</code></span
                >
              </li>
            </ol>
          </template>
          <template v-else>
            <p>
              Digest <code>{{ preview.digest }}</code>
            </p>
            <p>
              {{ preview.environment.hardware }} · {{ preview.environment.platform }} /
              {{ preview.environment.arch }} · Ollama {{ preview.environment.ollama }}
            </p>
            <div class="lab-score">
              {{ preview.summary.sampleSize }} / {{ preview.protocol.samples }} valid samples
            </div>
            <div class="lab-stats">
              <p><strong>Decode speed</strong>Tokens per second</p>
              <p>
                p50 <strong>{{ fmt(preview.summary.tokensPerSecond?.p50) }}</strong>
              </p>
              <p>
                p95 <strong>{{ fmt(preview.summary.tokensPerSecond?.p95) }}</strong>
              </p>
              <p><strong>First visible text</strong>Milliseconds</p>
              <p>
                p50 <strong>{{ fmt(preview.summary.ttftMs?.p50) }}</strong>
              </p>
              <p>
                p95 <strong>{{ fmt(preview.summary.ttftMs?.p95) }}</strong>
              </p>
            </div>
            <p>
              Excluded {{ preview.protocol.warmups }} warmups ({{
                preview.summary.warmupErrors
              }}
              failed) and {{ preview.summary.errors }} failed samples. A dash means no valid
              measurements.
            </p>
            <p v-if="preview.summary.sampleSize < 20" class="lab-miss">
              Fewer than 20 successful requests. Interpret p95 cautiously.
            </p>
            <p>
              Checked the counters and recomputed nearest-rank percentiles. The file’s origin and
              hardware are self-reported.
            </p>
            <details>
              <summary>Review measurements and hardware</summary>
              <pre>{{ JSON.stringify(preview, null, 2) }}</pre>
            </details>
          </template>
          <div class="lab-actions">
            <button class="button primary" @click="save">Save to notebook</button>
            <button class="button" @click="downloadJSON(preview, 'model-index-session.json')">
              Download session
            </button>
            <button class="button" @click="reset">Discard</button>
          </div>
        </div>

        <form v-else-if="mode === 'quality'" autocomplete="off" @submit.prevent="score">
          <h2>Exact match · v1</h2>
          <p>
            Use a fresh chat for each prompt with the same model and settings. Paste each complete
            response. Only leading and trailing whitespace is ignored. Case, punctuation and formatting
            count.
          </p>
          <div class="lab-fields">
            <label
              >Exact model ID<input
                v-model="modelId"
                maxlength="300"
                required
                placeholder="Provider / model ID"
            /></label>
            <label
              >Model version<input
                v-model="revision"
                maxlength="300"
                required
                placeholder="Snapshot or digest"
            /></label>
            <label
              >Run settings<input
                v-model="settings"
                maxlength="300"
                required
                placeholder="Temperature, seed, system instructions"
            /></label>
          </div>
          <ol class="lab-prompts">
            <li v-for="(task, i) in prompts" :key="task.topic">
              <div class="lab-row">
                <label :for="'lab-answer-' + i">{{ i + 1 }}. {{ task.topic }}</label>
                <button
                  class="button"
                  type="button"
                  :aria-label="'Copy ' + task.topic + ' prompt'"
                  @click="copyPrompt(i)"
                >
                  <Copy :size="14" aria-hidden="true" />{{ copied === i ? 'Copied' : 'Copy' }}
                </button>
              </div>
              <p :id="'lab-prompt-' + i">{{ task.text }}</p>
              <textarea
                :id="'lab-answer-' + i"
                v-model="answers[i]"
                rows="2"
                spellcheck="false"
                :aria-describedby="'lab-prompt-' + i"
                placeholder="Paste the complete response"
                required
              ></textarea>
            </li>
          </ol>
          <p>Scoring clears the pasted responses and reveals the answer key.</p>
          <div class="lab-actions">
            <button class="button primary" type="submit">Score answers</button>
            <span>{{ ready }} of {{ prompts.length }} answered</span>
            <button class="button" type="button" @click="answers = empty()">Clear answers</button>
          </div>
        </form>

        <div v-else>
          <h2>Local Ollama measurements</h2>
          <p>
            Choose a v1 JSON report from <code>scripts/measure.ts</code>. The browser checks the
            protocol, sample counts, generation speed and percentiles before you save.
          </p>
          <p><a href="./docs/measure.html">How to run an offline measurement</a></p>
          <label class="lab-file"
            >Import speed report
            <input type="file" accept=".json,application/json" :disabled="busy" @change="importFile" />
          </label>
          <p>
            Up to 256 KiB. Review hardware details before exporting. Raw error messages and extra file
            fields are discarded.
          </p>
        </div>
      </section>

      <aside class="panel lab-notebook" aria-label="Local notebook">
        <div class="lab-row">
          <h2><NotebookPen :size="18" aria-hidden="true" /> Notebook</h2>
          <span>{{ records.length }} saved</span>
        </div>
        <p>
          Saved in this browser’s local storage. Other users of the same profile can read these records.
          Keep keys and personal information out of model and settings fields. Pasted answers are never
          saved or exported.
        </p>
        <p v-if="storageNote" role="status" class="lab-error">{{ storageNote }}</p>
        <div v-if="!records.length" class="lab-empty">Review and save your first session here.</div>
        <template v-else>
          <button class="button" @click="exportBook">
            <Download :size="15" aria-hidden="true" />Export notebook
          </button>
          <details v-for="record in records" :key="sessionKey(record)" class="lab-record">
            <summary>
              <strong>{{ record.modelId }}</strong>
              <span>{{ date(record.startedAt) }}</span>
              <span v-if="record.kind === 'exact-match'"
                >{{ record.correct }} / {{ record.total }} exact matches</span
              >
              <span v-else
                >p50 · {{ fmt(record.summary.tokensPerSecond?.p50) }} tok/s ·
                {{ fmt(record.summary.ttftMs?.p50) }} ms</span
              >
            </summary>
            <template v-if="record.kind === 'exact-match'">
              <p>v1 · {{ record.revision }} · {{ record.settings }}</p>
              <div v-for="(task, i) in prompts" :key="task.topic" class="lab-row">
                <span>{{ task.topic }}</span
                ><strong>{{ record.matches[i] ? 'Match' : 'Miss' }}</strong>
              </div>
            </template>
            <template v-else>
              <p>
                {{ record.environment.hardware }} ·
                {{ record.environment.quantization || 'Unknown quantization' }}
              </p>
              <code>{{ record.digest }}</code>
              <p>
                p95 · {{ fmt(record.summary.tokensPerSecond?.p95) }} tok/s ·
                {{ fmt(record.summary.ttftMs?.p95) }} ms
              </p>
              <p>
                {{ record.summary.sampleSize }} valid · {{ record.summary.errors }} failed ·
                {{ record.protocol.warmups }} warmups excluded
              </p>
            </template>
            <div class="lab-actions">
              <button class="button" @click="downloadJSON(record, 'model-index-session.json')">
                Download
              </button>
              <button class="button" @click="remove(record)">Remove</button>
            </div>
          </details>
        </template>
      </aside>
    </div>
  </div>
</template>
