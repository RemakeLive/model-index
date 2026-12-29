import Ajv from 'ajv'
import formats from 'ajv-formats'
import type { Row } from './types'

const text = {
  type: 'string',
  minLength: 1,
  maxLength: 512,
  pattern: '^\\S(?:[^\\u0000-\\u001F]*\\S)?$',
}
const key = { type: 'string', pattern: '^[a-z0-9][a-z0-9_.-]{0,100}$' }
const digest = { type: 'string', pattern: '^[a-f0-9]{64}$' }
const timestamp = { type: 'string', format: 'date-time', pattern: 'Z$' }
const positive = { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER }
const nonnegative = { type: 'number', minimum: 0 }
const bool = { type: 'boolean' }
const list = (items: object) => ({ type: 'array', items, minItems: 1 })
const object = (properties: object, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})
const modes = { ...list(text), uniqueItems: true }
const facts = {
  name: text,
  modelRef: text,
  status: { enum: ['alpha', 'beta', 'deprecated'] },
  context: positive,
  maxOutput: positive,
  inputUsd: nonnegative,
  outputUsd: nonnegative,
  tools: bool,
  reasoning: bool,
  structuredOutput: bool,
  freeTier: bool,
  input: modes,
  output: modes,
  rpm: positive,
  rpd: positive,
  tpm: positive,
  tpd: positive,
  tokensPerSecond: nonnegative,
  ttftMs: nonnegative,
  // No comparable benchmark protocol in this major version.
  quality: false,
}
const row = { provider: key, modelId: text, ...facts } satisfies Record<keyof Row, unknown>
const identity = ['provider', 'modelId']
function fieldMap(value: object) {
  return object(Object.fromEntries(Object.keys(row).map((k) => [k, value])), identity)
}
const source = {
  id: key,
  kind: { enum: ['provider', 'catalog', 'seed', 'probe'] },
  retrievedAt: timestamp,
  url: { type: 'string', format: 'uri', pattern: '^https://' },
  fields: fieldMap(text),
}
const conflict = {
  oneOf: Object.entries(facts)
    .filter(([k]) => k !== 'quality')
    .map(([field, value]) => object({ field: { const: field }, source: key, value })),
}
const schema = { $schema: 'http://json-schema.org/draft-07/schema#' }
export const snapshotSchema = { ...schema, ...object({ ...source, rows: list(object(row, identity)) }) }
export const apiSchema = {
  ...schema,
  ...object({
    version: { const: '1.0.0' },
    revision: digest,
    asOf: timestamp,
    sources: list(
      object(
        {
          ...source,
          count: positive,
          rights: object(
            { license: text, terms: text, credit: text, notice: { type: 'string', minLength: 1 } },
            ['license', 'terms', 'credit'],
          ),
        },
        [...Object.keys(source), 'count'],
      ),
    ),
    modelCount: positive,
    deployments: list(
      object(
        {
          id: digest,
          model: text,
          ...row,
          evidence: fieldMap(key),
          conflicts: list(conflict),
        },
        ['id', 'model', ...identity, 'evidence'],
      ),
    ),
  }),
}
const ajv = formats(new Ajv({ strict: true }))
export const validateSnapshot = ajv.compile(snapshotSchema)
export const validateApi = ajv.compile(apiSchema)
