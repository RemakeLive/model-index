<script setup lang="ts">
import { ref, reactive, computed, nextTick, onMounted } from 'vue'
import {
  FileText,
  ClipboardList,
  CheckCircle2,
  ArrowRight,
  ArrowUpRight,
  ShieldCheck,
  BookOpenCheck,
  ListChecks,
  GitPullRequest,
} from '@lucide/vue'
import type { Item } from './catalog'
import {
  categories,
  fields,
  isFlag,
  parseSubmission,
  parseTable,
  type Submission,
  type Field,
} from './submission'
import { downloadJSON } from './bench'
const props = defineProps<{ item?: Item }>()
const today = new Date().toISOString().slice(0, 10)
const source = reactive({
  source: '',
  rightsUrl: '',
  category: categories[0] as Submission['category'],
  observed: today,
  field: 'taskScore' as Field,
  protocol: '',
  evidence: '',
})
const blank = () => ({
  provider: props.item?.d.provider || '',
  modelId: props.item?.d.modelId || '',
  revision: '',
  value: '',
  locator: '',
})
const row = reactive(blank())
const bulk = ref(false)
const table = ref('')
const review = ref<Submission>()
const receipt = ref('')
const busy = ref(false)
const availability = ref<'checking' | 'online' | 'offline'>('checking')
async function checkInbox() {
  availability.value = 'checking'
  try {
    const res = await fetch(import.meta.env.BASE_URL + 'api/contributions/info', {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })
    availability.value = res.ok && (await res.json()).enabled === true ? 'online' : 'offline'
  } catch {
    availability.value = 'offline'
  }
}
onMounted(checkInbox)
const problem = ref('')
const top = ref<HTMLElement>()
const method = computed(() =>
  source.field === 'taskScore'
    ? 'Benchmark, release, task, split and scoring settings'
    : ['ttftMs', 'tokensPerSecond'].includes(source.field)
      ? 'Endpoint, workload, sample size and statistic'
      : 'Plan, region and applicable conditions',
)
function focus() {
  nextTick(() => top.value?.focus())
}
function setMode(batch: boolean) {
  bulk.value = batch
  problem.value = ''
}
function prepare() {
  problem.value = ''
  try {
    review.value = parseSubmission({ ...source, rows: bulk.value ? parseTable(table.value) : [row] })
    focus()
  } catch (e) {
    problem.value = (e as Error).message
  }
}
function edit() {
  problem.value = ''
  review.value = undefined
  focus()
}
async function send() {
  if (availability.value !== 'online' || !review.value || busy.value || receipt.value) return
  busy.value = true
  problem.value = ''
  try {
    const response = await fetch(import.meta.env.BASE_URL + 'api/contributions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Model-Index': 'evidence-v1' },
      body: JSON.stringify(review.value),
      signal: AbortSignal.timeout(15000),
    })
    const result = await response.json()
    if (response.status !== 202 || typeof result.id !== 'string') throw Error()
    receipt.value = result.id
    focus()
  } catch {
    problem.value =
      'Receipt unavailable. Your draft is still here. Retry the same submission to avoid duplicates.'
  } finally {
    busy.value = false
  }
}
function another() {
  receipt.value = ''
  Object.assign(row, blank())
  table.value = ''
  edit()
}
</script>
<template>
  <div class="contrib">
    <section ref="top" class="panel body" aria-label="Source submission" tabindex="-1">
      <div class="inbox-note" role="status" v-if="availability === 'offline'">
        <strong>Read-only mode</strong>
        <p>
          The private inbox is unavailable. You can review and download your draft. Nothing will be
          sent.
        </p>
        <button class="action-link" @click="checkInbox">Check inbox again</button>
      </div>
      <template v-if="receipt && review">
        <CheckCircle2 class="ok" :size="34" aria-hidden="true" />
        <h2 role="status">Evidence received</h2>
        <p>{{ review.rows.length }} submitted · Private review queue</p>
        <p>
          Receipt <code>{{ receipt }}</code>
        </p>
        <p>
          The catalog stays unchanged until independent review. An identical submission returns the same
          receipt.
        </p>
        <div class="actions">
          <button
            class="button"
            @click="downloadJSON({ receipt, submission: review }, 'evidence-' + receipt + '.json')"
          >
            Download receipt
          </button>
          <button class="button primary" @click="another">Reuse source</button>
        </div>
      </template>
      <template v-else-if="review">
        <h2>Review evidence</h2>
        <p>{{ review.category }} · Retrieved {{ review.observed }}</p>
        <code>{{ review.source }}</code>
        <p>{{ review.protocol }}</p>
        <p>
          Redistribution terms ·
          {{ review.rightsUrl || 'Unknown. Keep private until permission is verified.' }}
        </p>
        <p>{{ review.evidence }}</p>
        <h3>{{ fields[review.field] }} · {{ review.rows.length }} ready to send</h3>
        <ol tabindex="0" aria-label="Submitted observations">
          <li v-for="r in review.rows" :key="JSON.stringify(r)">
            <strong>{{ r.provider }} / {{ r.modelId }}</strong> · {{ r.revision }} ·
            <b>{{ r.value }}</b>
            <p>{{ r.locator }}</p>
          </li>
        </ol>
        <p v-if="availability === 'online'">
          Sending stores these details in a private inbox for review. By sending, you offer your own
          original measurements and notes under
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer"
            >CC BY 4.0</a
          >
          where you hold rights. Third-party material keeps its original terms. Submit only details you
          may share.
        </p>
        <div class="actions">
          <button class="button" :disabled="busy" @click="edit">Edit</button>
          <button
            v-if="availability !== 'online'"
            class="button primary"
            @click="downloadJSON(review, 'evidence-draft.json')"
          >
            Download draft
          </button>
          <button v-else class="button primary" :disabled="busy" @click="send">
            {{ busy ? 'Sending…' : 'Send for review' }}
          </button>
        </div>
      </template>
      <form v-else autocomplete="off" @submit.prevent="prepare">
        <h2><FileText aria-hidden="true" :size="20" />Source &amp; method</h2>
        <div class="pair">
          <label
            >Source type<select v-model="source.category">
              <option v-for="c in categories" :key="c">{{ c }}</option>
            </select></label
          >
          <label
            >Retrieved on (UTC)<input v-model="source.observed" type="date" required :max="today"
          /></label>
        </div>
        <label
          >Public source URL<input
            v-model="source.source"
            type="url"
            required
            placeholder="https://"
            maxlength="1200"
        /></label>
        <p>Link to the original report or dataset. Omit query strings and section fragments.</p>
        <label
          >Metric and unit<select v-model="source.field" @change="row.value = ''">
            <option v-for="(name, key) in fields" :key="key" :value="key">{{ name }}</option>
          </select></label
        >
        <label
          >{{ method }}<input v-model="source.protocol" required minlength="5" maxlength="500"
        /></label>
        <label
          >Supporting evidence<textarea
            v-model="source.evidence"
            required
            minlength="10"
            maxlength="1000"
            rows="2"
            placeholder="Summarize what the source establishes and any limitations."
          />
        </label>
        <label
          >License or reuse terms URL (optional)
          <input
            type="url"
            v-model="source.rightsUrl"
            maxlength="1200"
            placeholder="https://example.org/terms"
          />
        </label>
        <p class="rights-tip">
          A reviewer checks reuse rights before inclusion. If the license is unclear, share a link and
          your own summary.
          <a class="action-link" href="./docs/sources.html" target="_blank" rel="noreferrer"
            >Source permissions <ArrowUpRight :size="13" aria-hidden="true"
          /></a>
        </p>
        <h2><ClipboardList :size="20" aria-hidden="true" /> Observations</h2>
        <div class="modes" role="group" aria-label="Entry mode">
          <button type="button" :aria-pressed="!bulk" @click="setMode(false)">One model</button>
          <button type="button" :aria-pressed="bulk" @click="setMode(true)">Paste table</button>
        </div>
        <template v-if="bulk">
          <p id="columns">
            Paste up to 100 rows from a spreadsheet without headers. Use five tab-separated columns in
            this order.
          </p>
          <strong>Provider · Model ID · Revision · Value · Evidence locator</strong>
          <label
            >Table rows<textarea
              v-model="table"
              rows="5"
              required
              maxlength="150000"
              aria-describedby="columns"
            />
          </label>
        </template>
        <template v-else>
          <div class="pair">
            <label
              >Provider or publisher<input v-model="row.provider" required maxlength="200"
            /></label>
            <label>Exact model ID<input v-model="row.modelId" required maxlength="300" /></label>
            <label
              >Model revision<input
                v-model="row.revision"
                required
                maxlength="200"
                placeholder="Release or unknown"
            /></label>
            <label
              >Reported value
              <select v-if="isFlag(source.field)" v-model="row.value" required>
                <option disabled value="">Select…</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
              <input
                v-else
                v-model="row.value"
                required
                maxlength="30"
                inputmode="decimal"
                placeholder="Number only"
              />
            </label>
          </div>
          <label
            >Evidence locator<input
              v-model="row.locator"
              required
              minlength="2"
              maxlength="400"
              placeholder="Table, row and column, page or JSON path"
          /></label>
        </template>
        <p>
          If the revision is missing, enter “unknown”. Only confirmed revisions can enter comparisons.
        </p>
        <button class="button primary" type="submit">
          Review evidence <ArrowRight :size="16" aria-hidden="true" />
        </button>
      </form>
      <p v-if="problem" class="error" role="alert">{{ problem }}</p>
    </section>
    <aside class="panel body">
      <p class="inbox-availability">
        <ShieldCheck v-if="availability === 'online'" :size="18" aria-hidden="true" />
        {{
          availability === 'online'
            ? 'Private review inbox'
            : availability === 'checking'
              ? 'Checking inbox…'
              : 'Draft only'
        }}
      </p>
      <h2>How review works</h2>
      <div class="steps">
        <div>
          <BookOpenCheck :size="18" aria-hidden="true" />
          <h3>Cite a source</h3>
          <p>
            Use the original units. Group rows with the same method, date and units. Use a separate
            submission for each task or release.
          </p>
        </div>
        <div>
          <ListChecks :size="18" aria-hidden="true" />
          <h3>Verify the evidence</h3>
          <p>
            A reviewer must confirm the exact result, release and methodology. Conflicting reports stay
            separate.
          </p>
        </div>
        <div>
          <GitPullRequest :size="18" aria-hidden="true" />
          <h3>Review the change</h3>
          <p>
            A separate reviewer checks the proposed change before it can enter a snapshot. Only results
            from equivalent tests belong in a comparison.
          </p>
        </div>
      </div>
      <a class="review-link" href="./docs/contribute.html" target="_blank" rel="noreferrer"
        >Read the review criteria <ArrowUpRight :size="15" aria-hidden="true"
      /></a>
      <div v-if="!review" class="guide-example">
        <h3>What makes a useful citation?</h3>
        <template v-if="source.field === 'taskScore'">
          <p>
            Name the release and task. Include the exact model settings and the row and column
            containing the score.
          </p>
          <p>
            <strong>Example locator</strong><br />LiveBench, 16 Dec 2026<br />claude-fable-5.2 ·
            xhigh<br />Column <code>long_agentic</code>
          </p>
        </template>
        <template v-else-if="source.field === 'tokensPerSecond' || source.field === 'ttftMs'">
          <p>
            Give the route, dates, sample count and workload. Identify the statistic and explain
            exclusions.
          </p>
          <p>
            <strong>Example locator</strong><br />llm-bench-data, 22–28 Dec 2026<br />anthropic/claude-haiku-5.5<br />Field
            <code>{{ source.field === 'ttftMs' ? 'ttft_ms' : 'tokens_per_sec' }}</code>
          </p>
        </template>
        <template v-else>
          <p>
            Specify the plan, region and effective date. Link to the exact table and field that apply to
            this route.
          </p>
          <p>
            <strong>Check the units</strong><br />A zero token price alone cannot establish a free plan.
            Keep limits and account eligibility separate.
          </p>
        </template>
      </div>
      <p>
        Drafts last only while this form is open. Never include secrets, private logs or personal data.
      </p>
    </aside>
  </div>
</template>
<style scoped>
.inbox-note {
  background: var(--wash);
  padding: 16px;
  border-radius: 6px;
  display: grid;
  gap: 8px;
}
.steps {
  position: relative;
  display: grid;
  gap: 18px;
}
.steps::before {
  content: '';
  position: absolute;
  top: 10px;
  bottom: 12px;
  left: 15px;
  width: 1px;
  background: var(--line);
}
.steps > div {
  position: relative;
  padding-left: 46px;
}
.steps svg {
  position: absolute;
  top: 0;
  left: 0;
  box-sizing: content-box;
  padding: 7px;
  border-radius: 10px;
  background: var(--mist);
  color: var(--link);
}
.steps h3,
.guide-example h3 {
  margin: 4px 0 9px;
}
.steps h3 + p,
.guide-example h3 + p {
  margin-top: 0;
}
.guide-example {
  background: var(--wash);
  border-radius: 12px;
  padding: 16px;
  margin: 6px 0;
}
.guide-example p + p {
  padding-top: 10px;
  margin-top: 10px;
  border-top: 1px solid var(--line);
}
.guide-example strong,
.guide-example code {
  color: var(--ink);
}
.review-link,
.inbox-availability {
  display: flex;
  gap: 6px;
  align-items: center;
}
.review-link {
  width: fit-content;
  min-height: 32px;
}
.review-link:hover {
  text-decoration: underline;
}
.inbox-availability {
  color: var(--link);
  font-weight: 600;
}
.contrib {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  align-items: start;
  gap: 22px;
  overflow-wrap: anywhere;
}
.body {
  padding: clamp(15px, 2vw, 28px);
  display: grid;
  gap: 14px;
  font-size: 0.9rem;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
}
form,
label {
  display: grid;
  gap: 14px;
  grid-template-columns: minmax(0, 1fr);
}
label {
  gap: 6px;
  font-weight: 580;
  font-size: 0.84rem;
  align-content: end;
}
input,
textarea,
select {
  font: inherit;
  font-weight: 440;
  color: var(--ink);
  background: var(--paper);
  border: 1px solid #b7bdd0;
  padding: 10px;
  border-radius: 8px;
  width: 100%;
  min-width: 0;
  min-height: 44px;
  resize: vertical;
}
.pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
h2 {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 1.14rem;
  letter-spacing: -0.03em;
}
h2:not(:first-child),
h3 {
  margin: 8px 0 0;
}
h3 {
  font-size: 0.96rem;
}
p {
  font-size: 0.86rem;
  color: var(--muted);
  line-height: 1.55;
}
label + p,
h3 + p {
  margin-top: -7px;
}
.modes,
.actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.modes {
  background: var(--wash);
  border-radius: 10px;
  padding: 4px;
  width: fit-content;
}
.modes button {
  font-weight: 600;
  font-size: 0.83rem;
  min-height: 38px;
  padding: 4px 11px;
  border-radius: 7px;
}
.modes [aria-pressed='true'] {
  color: var(--link);
  background: var(--paper);
  box-shadow: 0 1px 3px #181a3022;
}
a,
b {
  color: var(--link);
  font-weight: 620;
}
.button {
  justify-self: start;
  min-height: 44px;
}
.error {
  color: var(--danger, #9e263b);
}
.ok {
  color: var(--teal);
}
ol {
  padding-left: 22px;
  margin: 0;
  max-height: 45vh;
  overflow: auto;
}
li {
  margin: 8px 0;
}
@media (max-width: 820px) {
  .contrib {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 560px) {
  .pair {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
