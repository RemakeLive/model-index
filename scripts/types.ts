export type Evidence = 'provider' | 'catalog' | 'seed' | 'probe'
export interface Facts {
  name?: string
  status?: 'deprecated' | 'alpha' | 'beta'
  modelRef?: string
  context?: number
  maxOutput?: number
  inputUsd?: number
  outputUsd?: number
  freeTier?: boolean
  tools?: boolean
  reasoning?: boolean
  structuredOutput?: boolean
  input?: string[]
  output?: string[]
  rpm?: number
  rpd?: number
  tpm?: number
  tpd?: number
  quality?: number
  tokensPerSecond?: number
  ttftMs?: number
}
export interface Row extends Facts {
  provider: string
  modelId: string
}
export interface Snapshot {
  id: string
  kind: Evidence
  url: string
  retrievedAt: string
  fields: Partial<Record<keyof Row, string>>
  rows: Row[]
}
export interface Source extends Omit<Snapshot, 'rows'> {
  rights?: { license: string; terms: string; credit: string; notice?: string }
  count: number
}
export interface Deployment extends Row {
  id: string
  model: string
  evidence: Partial<Record<keyof Row, string>>
  conflicts?: { field: keyof Facts; source: string; value: string | number | boolean | string[] }[]
}
export interface Catalog {
  version: '1.0.0'
  revision: string
  asOf: string
  sources: Source[]
  modelCount: number
  deployments: Deployment[]
}
