<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { ArrowUpRight, Download, Cpu } from '@lucide/vue'
import { fmt } from './bench'
import type snapshot from '../public/api/v1/cpu.json'

type Report = typeof snapshot
type Row = Report['runs'][number]
const data = shallowRef<Report>()
const failed = ref(false)
const selected = ref(0)
const current = computed(() => data.value?.runs[selected.value])
const base = import.meta.env.BASE_URL
const url = base + 'api/v1/cpu.json'
const charts = [
  { key: 'tokensPerSecond', title: 'Output speed', unit: 'tok/s', hint: 'Higher is faster' },
  { key: 'ttftMs', title: 'Time to first token', unit: 'ms', hint: 'Lower is faster' },
] as const
const name = (r: Row) => r.weights.repo.split('/')[1].replace('-Instruct-GGUF', '')
const scale = (key: (typeof charts)[number]['key'], value: number) =>
  (100 * value) / Math.max(...data.value!.runs.map((row) => row.summary[key].p95)) + '%'

async function load() {
  failed.value = false
  try {
    const res = await fetch(url)
    if (!res.ok) throw Error()
    const report: Report = await res.json()
    if (report.version !== 1 || !report.runs?.length) throw Error()
    data.value = report
  } catch {
    failed.value = true
  }
}
onMounted(load)
</script>

<template>
  <div v-if="failed" class="panel" role="alert">
    CPU measurements unavailable. <button class="button" @click="load">Retry CPU data</button>
  </div>
  <p v-else-if="!data || !current" role="status">Loading CPU measurements…</p>
  <div v-else class="cpu-results">
    <section class="panel cpu-intro">
      <div>
        <h2><Cpu :size="19" /> Cloud CPU · {{ data.startedAt.slice(0, 10) }}</h2>
        <p>Measured here on one virtual machine. Provider performance can differ.</p>
      </div>
      <div class="cpu-links">
        <a class="button" :href="base + 'docs/cpu.html'">Protocol <ArrowUpRight :size="15" /></a>
        <a class="button primary" :href="url" download="cpu.json"><Download :size="15" /> Raw JSON</a>
      </div>
      <div class="cpu-tags">
        <span>{{ data.machine.cpu.split(' 80-Core')[0] }}</span>
        <span>llama.cpp b{{ data.engine.version.split(' ')[0] }}</span>
        <span>Q4_K_M · {{ data.protocol.threads }} thread</span>
        <span
          >{{ data.protocol.warmups }} warmups + {{ data.protocol.repetitions }} runs per model</span
        >
        <span>{{ data.protocol.outputTokens }} output tokens</span>
      </div>
    </section>
    <div class="two-up">
      <section v-for="chart in charts" :key="chart.key" class="panel cpu-chart" :class="chart.key">
        <h2>{{ chart.title }}</h2>
        <p>{{ chart.hint }} · Median with a 5th–95th percentile range</p>
        <button
          v-for="(row, i) in data.runs"
          :key="row.weights.repo"
          :aria-pressed="selected === i"
          @click="selected = i"
        >
          <span>{{ name(row) }}</span>
          <strong>{{ fmt(row.summary[chart.key].median) }} {{ chart.unit }}</strong>
          <span class="range" aria-hidden="true">
            <i
              :style="{
                left: scale(chart.key, row.summary[chart.key].p05),
                right: 'calc(100% - ' + scale(chart.key, row.summary[chart.key].p95) + ')',
              }"
            ></i>
            <b :style="{ left: scale(chart.key, row.summary[chart.key].median) }"></b>
          </span>
          <small
            >p05 {{ fmt(row.summary[chart.key].p05) }} · p95
            {{ fmt(row.summary[chart.key].p95) }}</small
          >
        </button>
      </section>
    </div>
    <section class="panel cpu-detail" aria-live="polite">
      <div class="cpu-top">
        <h2>{{ name(current) }} · Run details</h2>
        <a
          :href="'https://huggingface.co/' + current.weights.repo + '/tree/' + current.weights.revision"
          target="_blank"
          rel="noreferrer"
        >
          Weights · {{ current.weights.license }} <ArrowUpRight :size="14" aria-hidden="true" />
        </a>
      </div>
      <p>
        {{ current.samples[0].inputTokens }} input tokens · {{ fmt(data.protocol.context) }} context ·
        No prompt cache · Greedy decoding
      </p>
      <div class="cpu-facts">
        <div v-for="chart in charts" :key="chart.key">
          <span>{{ chart.title }} · median</span>
          <strong>{{ fmt(current.summary[chart.key].median) }} {{ chart.unit }}</strong>
          <small
            >Median absolute deviation {{ fmt(current.summary[chart.key].mad) }} {{ chart.unit }}</small
          >
        </div>
        <div>
          <span>Prompt check · exact match</span>
          <strong>{{ current.checks.filter((r) => r.match).length }} / {{ data.checks.length }}</strong>
          <small>Six short tasks with a 32-token cap</small>
        </div>
      </div>
      <details>
        <summary>Inspect the six answers</summary>
        <p>
          This checks exact formatting on a tiny public task set. It cannot establish general quality. A
          length stop may cut an answer short.
        </p>
        <div class="cpu-answer" v-for="(check, i) in current.checks" :key="i">
          <b>{{ data.checks[i].topic }} · {{ check.match ? 'Match' : 'Miss' }}</b>
          <p>{{ data.checks[i].text }}</p>
          <p>
            Expected <code>{{ data.checks[i].answer }}</code>
          </p>
          <p>
            Received <code>{{ check.answer || '(empty)' }}</code> ·
            {{ check.stop === 'limit' ? 'Length stop' : check.stop }}
          </p>
        </div>
      </details>
      <details>
        <summary>Inspect all {{ current.samples.length }} measured runs</summary>
        <div class="scrollbox" role="region" tabindex="0" aria-label="Measured CPU runs">
          <table class="data-table">
            <thead>
              <tr>
                <th>Run</th>
                <th>UTC</th>
                <th>In / out</th>
                <th>First token</th>
                <th>Decode</th>
                <th>Tokens / s</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, i) in current.samples" :key="i">
                <th>{{ i + 1 }}</th>
                <td>{{ row.startedAt.slice(11, 23) }}</td>
                <td>{{ row.inputTokens }} / {{ row.outputTokens }}</td>
                <td>{{ fmt(row.ttftMs) }} ms</td>
                <td>{{ fmt(row.decodeMs) }} ms</td>
                <td>{{ fmt(row.tokensPerSecond) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
      <details>
        <summary>Hardware, prompt &amp; provenance</summary>
        <p>
          {{ data.machine.cpu }} · {{ data.machine.logicalCPUs }} visible CPUs · CPU quota
          {{ data.machine.cpuMax }} · memory limit {{ data.machine.memoryMax }} bytes
        </p>
        <p>{{ current.build }} · {{ current.backend }}</p>
        <p>Speed prompt · {{ data.protocol.prompt }}</p>
        <p>Weight file · {{ current.weights.file }}</p>
        <p>
          Revision · <code>{{ current.weights.revision }}</code>
        </p>
        <p>
          Weights SHA-256 · <code>{{ current.weights.sha256 }}</code>
        </p>
        <p>
          Runner SHA-256 · <code>{{ data.runnerSha256 }}</code>
        </p>
      </details>
    </section>
  </div>
</template>

<style scoped>
.cpu-results {
  display: grid;
  gap: 18px;
  grid-template-columns: minmax(0, 1fr);
  font-size: 0.86rem;
  font-variant-numeric: tabular-nums;
}
.cpu-results p,
.cpu-results small,
.cpu-facts span {
  color: var(--muted);
  line-height: 1.5;
  margin: 5px 0;
  overflow-wrap: anywhere;
}
.cpu-intro,
.cpu-links,
.cpu-top,
.cpu-tags,
h2 {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.cpu-intro,
.cpu-top {
  justify-content: space-between;
}
.cpu-tags {
  width: 100%;
  gap: 6px;
  margin-top: 3px;
}
.cpu-tags span {
  padding: 5px 9px;
  font-size: 0.77rem;
  border-radius: 6px;
  color: var(--muted);
  background: var(--wash);
}
.cpu-chart {
  --hue: var(--blue);
  --tint: var(--wash);
}
.cpu-chart.ttftMs {
  --hue: #068574;
  --tint: #ebf9f7;
}
.cpu-chart p {
  margin-bottom: 16px;
}
.cpu-chart button {
  width: 100%;
  margin-top: 4px;
  display: grid;
  grid-template-columns: 1fr auto;
  text-align: left;
  border: 1px solid transparent;
  border-radius: 10px;
  padding: 10px 12px 6px;
  background: transparent;
  font-size: 0.88rem;
  font-weight: 560;
  color: var(--ink);
}
.cpu-chart button[aria-pressed='true'],
.cpu-chart button:hover {
  background: color-mix(in srgb, var(--hue) 9%, var(--paper));
  border-color: color-mix(in srgb, var(--hue) 28%, white);
}
.range,
.cpu-chart small {
  grid-column: 1/-1;
}
.cpu-chart small {
  font-weight: 450;
  font-size: 0.76rem;
}
.range {
  height: 8px;
  margin: 12px 5px 3px;
  position: relative;
  border-radius: 8px;
  background: var(--wash);
}
.range i {
  height: 100%;
  position: absolute;
  background: var(--hue);
  opacity: 0.46;
  border-radius: 8px;
}
.range b {
  position: absolute;
  top: 50%;
  transform: translate(-50%, -50%);
  background: var(--hue);
  border-radius: 50%;
  width: 15px;
  height: 15px;
  box-shadow: 0 0 0 2px white;
}
.cpu-facts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 18px 0;
  gap: 10px;
}
.cpu-facts > div {
  display: grid;
  gap: 4px;
  background: var(--wash);
  padding: 12px 16px;
  border-radius: 10px;
}
.cpu-facts strong {
  font-size: 1.25rem;
  letter-spacing: -0.04em;
}
.cpu-detail details,
.cpu-answer {
  border-top: 1px solid var(--line);
  padding: 10px 0;
}
.cpu-detail summary {
  font-weight: 600;
  font-size: 0.88rem;
}
.cpu-detail a {
  color: var(--link);
}
.cpu-detail code {
  color: var(--ink);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.cpu-answer {
  margin-top: 10px;
}
@media (max-width: 800px) {
  .cpu-facts {
    grid-template-columns: 1fr;
  }
  .cpu-facts > div {
    gap: 0;
  }
}
@media (max-width: 480px) {
  .cpu-chart button {
    grid-template-columns: 1fr;
    gap: 3px;
  }
  .cpu-links .button {
    padding: 8px 10px;
  }
}
</style>
