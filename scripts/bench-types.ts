export interface QualitySuite {
  id: string // unique kebab-case
  name: string // human-readable suite name
  publisher: string
  url: string // public results (pin to exact revision where possible)
  license: string // attribution & scope
  notice?: string
  licenseUrl: string
  retrievedAt: string // ISO UTC
  protocol: string // version, scope, limitations, exclusions and source precision
  metrics: { id: string; name: string; description: string }[] // 0–100, higher better
  rows: {
    subject: string // exact evaluated model ID/version (unique within suite)
    refs: string[] // reviewed catalog deployment.model values (empty OK)
    mapping?: string // required when refs present. evidence for exact link
    url?: string // optional per-row source
    scores: Record<string, number> // percent 0..100. unknown omitted
  }[]
}
export interface BenchmarkFile {
  version: '1.0.0'
  catalogRevision: string
  suites: QualitySuite[]
  advertised: {
    url: string | null
    publisher: string
    retrievedAt: string
    protocol: string
    rows: { provider: string; modelId: string; tokensPerSecond: number; plan: string }[]
  }
}
