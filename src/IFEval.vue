<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { Download, ArrowUpRight, Check, X, CircleAlert } from '@lucide/vue'
import { byInstruction, type Pilot, type Reply, modelLabel, outcome, ratio } from './ifeval'
import pins from '../ifeval/pins.json'
const base = import.meta.env.BASE_URL
const url = base + 'api/v1/ifeval.json'
const data = shallowRef<Pilot>()
const failure = ref(false)
const model = ref(0)
const chosen = ref(2785)
const filter = ref('All')
const filters = ['All', 'Pass', 'Miss', 'Capped', 'Error']
const run = computed(() => data.value?.runs[model.value])
const groups = computed(() =>
  data.value && run.value ? byInstruction(data.value.items, run.value) : [],
)
const visible = computed(
  () =>
    run.value?.rows.filter((row) => {
      if (filter.value === 'Capped') return row.error === undefined && row.stop === 'limit'
      return filter.value === 'All' || outcome(row) === filter.value
    }) ?? [],
)
const row = computed(() => visible.value.find((v) => v.key === chosen.value) ?? visible.value[0])
const prompt = computed(() => data.value?.items.find((p) => p.key === row.value?.key))
const nRules = computed(() =>
  data.value?.items.reduce((sum, x) => sum + x.instruction_id_list.length, 0),
)
const capped = (r: Reply) => r.error === undefined && r.stop === 'limit'
const passedAtCap = computed(
  () => run.value?.rows.filter((r) => r.error === undefined && r.stop === 'limit' && r.strict).length,
)
const legend = (r: Reply) => 'Key ' + r.key + ' · ' + outcome(r) + (capped(r) ? ' · Capped' : '')
function selectModel(i: number) {
  const previous = row.value?.key
  model.value = i
  if (previous) {
    if (!visible.value.some((v) => v.key === previous)) filter.value = 'All'
    chosen.value = previous
  }
}
async function load() {
  failure.value = false
  try {
    const res = await fetch(url)
    if (!res.ok) throw Error()
    const r: Pilot = await res.json()
    if (
      r.suite !== 'IFEval' ||
      r.version !== 1 ||
      r.items.length !== 24 ||
      r.runs.length !== 4 ||
      r.runs.some(
        (run) =>
          run.rows.length !== r.items.length || run.rows.some((v, i) => v.key !== r.items[i].key),
      )
    )
      throw Error()
    data.value = r
  } catch {
    failure.value = true
  }
}
onMounted(load)
</script>
<template>
  <section v-if="failure" class="panel" role="alert">
    IFEval results unavailable. <button class="button" @click="load">Retry IFEval</button>
  </section>
  <p v-else-if="!data || !run" role="status">Loading IFEval…</p>
  <div v-else class="pilot">
    <section class="panel">
      <div class="ip-head">
        <div>
          <h2>IFEval · Strict instruction following</h2>
          <p>
            {{ data.items.length }} of 541 prompts · {{ nRules }} instructions per model ·
            {{ data.startedAt.slice(0, 10) }}
          </p>
        </div>
        <div class="ip-tools">
          <a class="button" :href="base + 'docs/ifeval.html'">Method <ArrowUpRight :size="15" /></a>
          <a class="button primary" :href="url" download="ifeval.json"
            ><Download :size="15" /> Raw JSON</a
          >
        </div>
      </div>
      <span hidden id="ip-metric-order"
        >Prompt passes, instruction passes, cap hits, then runner errors. Select to inspect
        responses.</span
      >
      <div class="ip-columns" aria-hidden="true">
        <span>Model · Q4_K_M</span><span>All rules per prompt</span><span>Individual instructions</span
        ><span>Cap hits</span><span>Errors</span>
      </div>
      <button
        v-for="(r, i) in data.runs"
        :key="r.weights.repo"
        class="ip-model"
        aria-describedby="ip-metric-order"
        :aria-pressed="model === i"
        @click="selectModel(i)"
      >
        <span class="ip-name">{{ modelLabel(r) }}</span>
        <span class="ip-measure"
          ><span class="ip-mobile">Prompts </span
          ><strong>{{ ratio(r.summary.promptPass, r.summary.prompts) }}</strong>
          <span>{{ r.summary.promptPass }} / {{ r.summary.prompts }}</span>
          <span class="track"
            ><i :style="{ width: ratio(r.summary.promptPass, r.summary.prompts) }"></i
          ></span>
        </span>
        <span class="ip-measure ip-green"
          ><span class="ip-mobile">Instructions </span
          ><strong>{{ ratio(r.summary.instructionPass, r.summary.instructions) }}</strong>
          <span>{{ r.summary.instructionPass }} / {{ r.summary.instructions }}</span>
          <span class="track"
            ><i :style="{ width: ratio(r.summary.instructionPass, r.summary.instructions) }"></i
          ></span>
        </span>
        <span class="ip-count"
          ><b>{{ r.summary.capHits }}</b
          ><span class="ip-mobile"> cap hits</span></span
        >
        <span class="ip-count"
          ><b>{{ r.summary.errors }}</b
          ><span class="ip-mobile"> errors</span></span
        >
      </button>
      <p class="ip-note">
        Each prompt passes only if all its checks pass. A cap hit means generation stopped at
        {{ data.protocol.outputTokens }} tokens. We score the text received and exclude runner errors.
        This short sample cannot establish a general quality ranking.
      </p>
    </section>
    <div class="ip-body">
      <section class="panel ip-browser">
        <h2>{{ modelLabel(run) }}</h2>
        <p>Select a model above to inspect the same prompt.</p>
        <div class="ip-breakdown" aria-live="polite">
          <span
            ><b>{{ passedAtCap }} / {{ run.summary.capHits }}</b> capped prompts passed</span
          >
          <span
            ><b
              >{{ run.summary.promptPass - (passedAtCap ?? 0) }} /
              {{ run.summary.prompts - run.summary.capHits }}</b
            >
            uncapped prompts passed</span
          >
          <span v-if="run.summary.empty">{{ run.summary.empty }} empty replies counted as misses</span>
        </div>
        <div class="ip-head">
          <label
            >Show
            <select v-model="filter" class="mini-select" aria-label="Filter prompt outcomes">
              <option v-for="v in filters" :key="v">{{ v }}</option>
            </select></label
          >
          <span role="status">{{ visible.length }} of {{ run.rows.length }}</span>
        </div>
        <div class="ip-grid">
          <button
            v-for="v in visible"
            :key="v.key"
            :class="['ip-key', outcome(v), { capped: capped(v) }]"
            :aria-pressed="row?.key === v.key"
            :aria-label="legend(v)"
            :title="legend(v)"
            @click="chosen = v.key"
          >
            <Check v-if="outcome(v) === 'Pass'" :size="14" /><X
              v-else-if="outcome(v) === 'Miss'"
              :size="14"
            /><CircleAlert v-else :size="14" />
            {{ v.key }}
          </button>
        </div>
        <div class="ip-legend">
          <span><Check :size="15" /> Pass</span><span><X :size="15" /> Miss</span
          ><span><i></i> Capped</span>
        </div>
        <details>
          <summary>Model &amp; generation settings</summary>
          <p>{{ run.weights.file }} · {{ run.weights.license }}</p>
          <a
            :href="'https://huggingface.co/' + run.weights.repo + '/tree/' + run.weights.revision"
            target="_blank"
            rel="noreferrer"
            >Weights · {{ run.weights.revision.slice(0, 12) }}
            <ArrowUpRight :size="14" aria-hidden="true"
          /></a>
          <p>SHA-256 · {{ run.weights.sha256 }}</p>
          <p>{{ data.machine.cpu }} · {{ run.build }}</p>
          <p>
            {{ data.protocol.contextPerSlot }} context · Temperature {{ data.protocol.temperature }} ·
            Seed {{ data.protocol.seed }} · ChatML · No system message
          </p>
        </details>
      </section>
      <section class="panel ip-inspect" aria-label="Prompt inspector">
        <template v-if="row && prompt">
          <div class="ip-head" aria-live="polite">
            <h2>Key {{ row.key }} · {{ modelLabel(run) }}</h2>
            <b :class="['ip-badge', outcome(row)]">{{ outcome(row) }}</b>
          </div>
          <p class="ip-prompt">{{ prompt.prompt }}</p>
          <template v-if="row.error === undefined">
            <h3>Strict checks</h3>
            <div class="ip-condition" v-for="(rule, i) in prompt.instruction_id_list" :key="i">
              <b :class="['ip-badge', row.flags[i] ? 'Pass' : 'Miss']">{{
                row.flags[i] ? 'Pass' : 'Miss'
              }}</b>
              <div>
                {{ rule.replaceAll('_', ' ').replace(':', ' · ') }}
                <p v-if="Object.keys(prompt.kwargs[i]).length">
                  {{ JSON.stringify(prompt.kwargs[i]) }}
                </p>
              </div>
            </div>
            <h3>Raw response</h3>
            <p>
              {{ row.inputTokens }} tokens in · {{ row.outputTokens }} out ·
              <strong>{{
                capped(row)
                  ? 'Capped at ' + data.protocol.outputTokens
                  : row.stop === 'eos'
                    ? 'End of sequence'
                    : 'Stop word'
              }}</strong>
            </p>
            <pre
              :key="model + '-' + row.key"
              tabindex="0"
              role="region"
              aria-label="Raw reply"
              dir="auto"
              >{{ row.answer || '(empty response)' }}</pre
            >
          </template>
          <p v-else>Excluded from both scores. {{ row.error }}</p>
        </template>
        <template v-else
          ><h2>No matching prompts</h2>
          <button class="button" @click="filter = 'All'">Show all prompts</button></template
        >
      </section>
    </div>
    <section class="panel ip-by-rule">
      <h2>Instruction breakdown · {{ modelLabel(run) }}</h2>
      <p>
        Counts reflect the rules in this sample. Some rules appear only once. One reply may contribute
        to multiple rows.
      </p>
      <details>
        <summary>View {{ groups.length }} instruction types</summary>
        <div class="scrollbox" tabindex="0" role="region" aria-label="Instruction types">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Check</th>
                <th scope="col">Passed / scored</th>
                <th scope="col">Strict</th>
                <th scope="col">Capped</th>
                <th scope="col">Excluded</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="g in groups" :key="g.rule">
                <th scope="row">{{ g.rule.replaceAll('_', ' ').replace(':', ' · ') }}</th>
                <td>{{ g.passed }} / {{ g.total }}</td>
                <td>{{ ratio(g.passed, g.total) }}</td>
                <td>{{ g.capped }}</td>
                <td>{{ g.errors }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </section>
    <section class="panel ip-audit">
      <h2>Scorer controls · Key 2785</h2>
      <p>
        The original mirror asked for one placeholder. The official correction requires three
        placeholders and three highlighted sections. We verified both checks before generation.
      </p>
      <details>
        <summary>Inspect three control responses</summary>
        <div class="ip-control" v-for="trial in data.controls" :key="trial.answer">
          <code>{{ trial.answer }}</code>
          <span>Highlights · {{ trial.flags[0] ? 'Pass' : 'Miss' }}</span
          ><span>Placeholders · {{ trial.flags[1] ? 'Pass' : 'Miss' }}</span>
        </div>
      </details>
      <div class="ip-tools">
        <a :href="pins.sources.doc.url" target="_blank" rel="noreferrer"
          >DeepMind protocol <ArrowUpRight :size="14" aria-hidden="true"
        /></a>
        <a
          href="https://github.com/google-research/google-research/commit/26d8ccdab6fec61b5c83ad6327ea8bda9e580288"
          target="_blank"
          rel="noreferrer"
          >Upstream fix <ArrowUpRight :size="14" aria-hidden="true"
        /></a>
        <a
          :href="pins.sources['instruction_following_eval/evaluation_lib.py'].url"
          target="_blank"
          rel="noreferrer"
          >Official scorer <ArrowUpRight :size="14" aria-hidden="true"
        /></a>
      </div>
    </section>
  </div>
</template>

<style scoped>
.pilot {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
  font-size: 0.86rem;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.pilot p,
.ip-browser .ip-head {
  color: var(--muted);
  line-height: 1.56;
  margin: 6px 0;
}
.pilot h3 {
  font-size: 0.94rem;
  margin: 20px 0 8px;
  letter-spacing: -0.02em;
}
.ip-head,
.ip-tools,
.ip-legend,
.ip-legend span,
.ip-condition,
.ip-control {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.ip-head {
  justify-content: space-between;
}
.ip-columns,
.ip-model {
  display: grid;
  align-items: center;
  grid-template-columns: 1.1fr 1.35fr 1.35fr 0.45fr 0.4fr;
  column-gap: 24px;
  width: 100%;
  text-align: left;
  padding: 14px 16px;
  border: 1px solid transparent;
}
.ip-columns {
  margin-top: 12px;
  color: var(--muted);
  font-size: 0.8rem;
  font-weight: 520;
  padding-bottom: 7px;
}
.ip-columns span:nth-last-child(-n + 2),
.ip-count {
  text-align: center;
}
.ip-model {
  border-radius: 10px;
  font-size: 0.87rem;
}
.ip-model:hover {
  background: var(--wash);
}
.ip-model[aria-pressed='true'] {
  background: var(--wash);
  border-color: #ccc7ff;
}
.ip-name {
  font-weight: 650;
}
.ip-measure {
  display: grid;
  grid-template-columns: 1fr auto;
  row-gap: 6px;
  align-items: baseline;
}
.ip-measure > span {
  font-size: 0.8rem;
  color: var(--muted);
}
.ip-measure .track {
  grid-column: 1/-1;
  background: var(--wash);
  height: 8px;
}
.ip-measure .track i {
  background: var(--blue);
}
.ip-green .track i {
  background: #118674;
}
.ip-mobile {
  display: none;
}
.pilot .ip-note {
  font-size: 0.81rem;
  margin: 14px 0 0;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}
.ip-body {
  display: grid;
  grid-template-columns: minmax(300px, 0.87fr) minmax(0, 1.6fr);
  align-items: start;
  gap: 18px;
}
.ip-breakdown {
  display: grid;
  gap: 6px;
  font-size: 0.81rem;
  margin: 14px 0;
  padding: 12px;
  background: var(--wash);
  border-radius: 10px;
}
.ip-breakdown b {
  display: inline-block;
  min-width: 4.4em;
}
.ip-browser .ip-head {
  margin: 18px 0 12px;
  font-size: 0.81rem;
}
.mini-select {
  margin-left: 5px;
}
.ip-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.ip-key {
  display: flex;
  justify-content: center;
  gap: 4px;
  align-items: center;
  min-height: 42px;
  font-size: 0.81rem;
  font-weight: 580;
  border-radius: 8px;
  position: relative;
}
.ip-key[aria-pressed='true'] {
  box-shadow: 0 0 0 2px var(--blue);
}
.ip-key:hover {
  box-shadow: 0 0 0 1px var(--ink);
}
.ip-badge {
  font-size: 0.76rem;
  border-radius: 7px;
  padding: 4px 9px;
}
.Pass {
  background: #e0f5ee;
  color: #076353;
}
.Miss {
  background: var(--wash);
  color: var(--muted);
}
.Error {
  background: #fdebea;
  color: #9a3429;
}
.capped:after,
.ip-legend i {
  content: '';
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #ab5b0c;
}
.capped:after {
  position: absolute;
  right: 4px;
  top: 4px;
}
.ip-legend {
  gap: 16px;
  color: var(--muted);
  font-size: 0.8rem;
  margin: 16px 0;
}
.ip-legend span {
  gap: 4px;
}
.pilot details {
  border-top: 1px solid var(--line);
  padding-top: 10px;
}
.pilot summary {
  font-size: 0.85rem;
  font-weight: 600;
}
.ip-audit details {
  margin: 14px 0;
}
.ip-audit a,
.ip-browser a {
  color: var(--link);
  font-weight: 540;
}
.ip-audit .ip-tools {
  gap: 18px;
  font-size: 0.82rem;
}
.ip-control {
  justify-content: space-between;
  padding: 10px 0;
  font-size: 0.81rem;
}
.ip-control code {
  flex: 1;
}
.pilot .ip-prompt {
  color: var(--ink);
  margin: 16px 0;
  white-space: pre-wrap;
}
.ip-condition {
  font-size: 0.84rem;
  align-items: start;
  padding: 8px 0;
  border-bottom: 1px solid var(--line);
}
.ip-condition > div {
  flex: 1;
  padding-top: 2px;
}
.ip-condition p {
  font-family: monospace;
  margin: 3px 0 0;
}
.ip-inspect pre {
  max-height: 19rem;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  background: var(--wash);
  border-radius: 10px;
  font-size: 0.83rem;
  padding: 16px;
  margin: 12px 0 0;
  line-height: 1.6;
}
@media (max-width: 950px) {
  .ip-columns,
  .ip-model {
    column-gap: 12px;
    padding-inline: 10px;
  }
  .ip-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .ip-control code {
    flex-basis: 100%;
  }
}
@media (max-width: 780px) {
  .ip-body {
    grid-template-columns: minmax(0, 1fr);
  }
  .ip-columns {
    display: none;
  }
  .ip-model {
    grid-template-columns: 1fr 1fr;
    gap: 10px 14px;
    margin-top: 10px;
    border-color: var(--line);
  }
  .ip-mobile {
    display: inline;
  }
  .ip-name,
  .ip-measure .ip-mobile {
    grid-column: 1/-1;
  }
  .ip-count {
    text-align: left;
    font-size: 0.79rem;
  }
  .ip-measure {
    row-gap: 3px;
  }
  .ip-grid {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
}
@media (max-width: 540px) {
  .ip-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .ip-tools .button {
    font-size: 0.78rem;
    padding: 9px;
  }
  .ip-model {
    font-size: 0.83rem;
    gap: 8px 12px;
  }
  .ip-measure > span {
    font-size: 0.76rem;
  }
}
@media (max-width: 390px) {
  .ip-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .ip-measure {
    grid-template-columns: 1fr;
  }
  .ip-head h2 {
    font-size: 1rem;
  }
  .ip-control {
    gap: 6px;
  }
}
</style>
