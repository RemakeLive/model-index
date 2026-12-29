<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowUpRight, Check, Copy, Link, X } from '@lucide/vue'
import { date, evidenceLabels, fieldLabels, fieldValue, type Directory, type Item } from './catalog'
import type { Bench } from './bench'
import type { Row } from '../scripts/types'

const props = defineProps<{ bench?: Bench; item?: Item; sources: Directory['sources'] }>()
const emit = defineEmits<{ close: [] }>()
const panel = ref<HTMLDialogElement>()
const model = computed(() => props.item?.d)
const evaluations = computed(() => props.bench?.results.get(model.value?.model ?? '') ?? [])
const copied = ref('')
const fallback = ref('')
const groups: { label: string; fields: (keyof Row)[] }[] = [
  { label: 'Pricing', fields: ['inputUsd', 'outputUsd', 'freeTier'] },
  { label: 'Capabilities', fields: ['input', 'output', 'tools', 'reasoning', 'structuredOutput'] },
  { label: 'Token limits', fields: ['context', 'maxOutput', 'tpm', 'tpd'] },
  { label: 'Request limits', fields: ['rpm', 'rpd'] },
  { label: 'Performance', fields: ['quality', 'tokensPerSecond', 'ttftMs'] },
  { label: 'Identity', fields: ['provider', 'modelId', 'name', 'modelRef', 'status'] },
]
const evidence = computed(() => {
  const d = model.value
  const map = new Map<string, { id: string; fields: Set<keyof Row> }>()
  if (!d) return map
  function add(id: string, field: keyof Row) {
    if (!map.has(id)) map.set(id, { id, fields: new Set() })
    map.get(id)!.fields.add(field)
  }
  for (const field of Object.keys(d.evidence) as (keyof Row)[]) {
    const id = d.evidence[field]
    if (id) add(id, field)
  }
  for (const other of d.conflicts ?? []) add(other.source, other.field)
  return map
})
function jump(id?: string) {
  if (id) document.getElementById('source-' + id)?.focus()
}

let timeout: number
async function copy(type: 'link' | 'id') {
  const value = type === 'link' ? location.href : model.value?.modelId
  if (!value) return
  window.clearTimeout(timeout)
  copied.value = fallback.value = ''
  try {
    await navigator.clipboard.writeText(value)
    copied.value = type
    timeout = window.setTimeout(() => {
      copied.value = ''
    }, 1800)
  } catch {
    fallback.value = value
  }
}
const originalTitle = document.title
onMounted(() => {
  document.title = (props.item?.title ?? 'Deployment unavailable') + ' · Model Index'
  panel.value?.showModal()
})
onBeforeUnmount(() => {
  document.title = originalTitle
  window.clearTimeout(timeout)
  panel.value?.close()
})
</script>

<template>
  <dialog
    ref="panel"
    aria-labelledby="model-name"
    @cancel.prevent="emit('close')"
    @click.self="emit('close')"
  >
    <div class="sheet">
      <div class="sheet-head flex items-center justify-between">
        <span class="kicker">Deployment details</span>
        <button class="icon" autofocus aria-label="Close" @click="emit('close')">
          <X :size="19" aria-hidden="true" />
        </button>
      </div>
      <div v-if="!item || !model" class="notice">
        <h2 id="model-name">Deployment unavailable</h2>
        <p>This ID isn’t listed in the current snapshot.</p>
        <button class="button" @click="emit('close')">Browse all models</button>
      </div>
      <div v-else class="sheet-body">
        <div class="flex items-center flex-wrap gap-3">
          <strong>{{ model.provider }}</strong>
          <span v-if="model.status" class="release" :class="model.status">{{ model.status }}</span>
          <span><span class="dot" :class="item.kind"></span>{{ evidenceLabels[item.kind] }}</span>
        </div>
        <h2 id="model-name">{{ item.title }}</h2>
        <code v-if="model.modelId !== item.title">{{ model.modelId }}</code>
        <div class="copy-row flex items-center flex-wrap gap-2" aria-live="polite">
          <button class="button" @click="copy('id')">
            <Check v-if="copied === 'id'" :size="15" aria-hidden="true" />
            <Copy v-else :size="15" aria-hidden="true" />
            {{ copied === 'id' ? 'ID copied' : 'Copy model ID' }}
          </button>
          <button class="button" @click="copy('link')">
            <Check v-if="copied === 'link'" :size="15" aria-hidden="true" />
            <Link v-else :size="15" aria-hidden="true" />
            {{ copied === 'link' ? 'Link copied' : 'Copy link' }}
          </button>
          <a class="button" :href="'#contribute/' + model.id">Contribute evidence</a>
          <label v-if="fallback"
            >Select to copy
            <input readonly :value="fallback" @focus="($event.target as HTMLInputElement).select()"
          /></label>
        </div>
        <p v-if="model.conflicts?.length" class="disagreement">
          Sources disagree on some values. Alternate reports appear below the selected values.
        </p>
        <p>Prices are in USD. Unknown means this snapshot has no reported value.</p>
        <div v-if="bench" class="bench-card">
          <h3>Benchmark evidence</h3>
          <p v-if="model.tokensPerSecond != null">
            OpenRouter probe · short-run medians · {{ model.tokensPerSecond }} tokens/s ·
            {{ model.ttftMs ?? '—' }} ms to first token
          </p>
          <p v-else>No speed probe for this route.</p>
          <p v-if="evaluations.length">
            Related model scores describe the evaluated configuration. Performance on this deployment
            may differ.
          </p>
          <p v-else>No verified match to a model evaluation.</p>
          <details v-for="{ suite, row } in evaluations" :key="suite.id + row.subject">
            <summary>{{ suite.publisher }} · {{ row.subject }}</summary>
            <div class="profile">
              <a
                v-for="m in suite.metrics.filter((t) => row.scores[t.id] != null)"
                :key="m.id"
                :href="'#quality/' + suite.id + '/' + m.id + '/' + suite.rows.indexOf(row)"
              >
                <span>{{ m.name }}</span
                ><span class="track"><i :style="{ width: row.scores[m.id] + '%' }"></i></span
                ><b>{{ row.scores[m.id] }}</b>
              </a>
            </div>
            <p>{{ row.mapping }}</p>
            <a class="action-link" :href="row.url || suite.url" target="_blank" rel="noreferrer"
              >Source · {{ date(suite.retrievedAt) }}</a
            >
          </details>
        </div>
        <section v-for="group in groups" :key="group.label">
          <h3>{{ group.label }}</h3>
          <dl>
            <div v-for="field in group.fields" :key="field" class="fact">
              <dt>{{ field === 'quality' ? 'Overall Quality' : fieldLabels[field] }}</dt>
              <dd :class="{ unknown: model[field] == null }">{{ fieldValue(field, model[field]) }}</dd>
              <dd v-if="model.evidence[field]">
                <button class="citation" @click="jump(model.evidence[field])">
                  {{ model.evidence[field] }}
                </button>
              </dd>
              <dd
                v-for="other in model.conflicts?.filter((c) => c.field === field)"
                :key="other.source"
                class="alternate"
              >
                <button class="citation" @click="jump(other.source)">{{ other.source }}</button>
                reports {{ fieldValue(field, other.value) }}
              </dd>
            </div>
          </dl>
        </section>
        <section>
          <h3>Sources</h3>
          <article
            v-for="source in Array.from(evidence.values())"
            :id="'source-' + source.id"
            :key="source.id"
            tabindex="-1"
          >
            <div class="flex items-center justify-between flex-wrap gap-2">
              <strong>{{ source.id }}</strong>
              <span v-if="sources.has(source.id)"
                >Retrieved {{ date(sources.get(source.id)!.retrievedAt) }}</span
              >
            </div>
            <a
              v-if="sources.get(source.id)?.url.startsWith('https://')"
              class="citation"
              :href="sources.get(source.id)?.url"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ evidenceLabels[sources.get(source.id)!.kind] }}
              <ArrowUpRight :size="14" aria-hidden="true" />
            </a>
            <details>
              <summary>Field references</summary>
              <a
                v-if="sources.get(source.id)?.rights"
                class="citation"
                :href="sources.get(source.id)?.rights?.terms"
                target="_blank"
                rel="noreferrer"
                >{{ sources.get(source.id)?.rights?.license }}</a
              >
              <div v-for="field in Array.from(source.fields)" :key="field" class="reference">
                <strong>{{ fieldLabels[field] }}</strong>
                <code>{{ sources.get(source.id)?.fields[field] || field }}</code>
              </div>
            </details>
          </article>
        </section>
        <section>
          <h3>Index keys</h3>
          <div class="reference">
            <strong>Model</strong><code>{{ model.model }}</code>
          </div>
          <div class="reference">
            <strong>Deployment</strong><code>{{ model.id }}</code>
          </div>
        </section>
      </div>
    </div>
  </dialog>
</template>
