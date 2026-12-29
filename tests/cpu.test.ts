import { expect, test } from 'bun:test'
import { cpuManifest, summarize, validateCpu } from '../scripts/cpu'
import report from '../public/api/v1/cpu.json'
import manifest from '../public/api/v1/manifest.json'

test('first-party samples and prompt outcomes match their pins, runner and independent summaries', async () => {
  expect(await cpuManifest()).toEqual(manifest.cpu)
  expect(manifest.cpu.samples).toBe(72)
  expect(manifest.known.tokensPerSecond).toBe(manifest.measurements.measuredRoutes)
  expect(manifest.known.tokensPerSecond).toBe(10)
  expect(summarize([8, 1, 4, 9])).toEqual({ median: 6, mad: 2.5, p05: 1, p95: 9 })
})
test('rejects changed provenance, warmup contamination, invalid rates and altered outcomes', async () => {
  const changes: ((r: typeof report) => void)[] = [
    (r) => (r.runs[0].weights.revision = 'unknown'),
    (r) => r.runs[1].samples.push(r.runs[1].warmups[0]),
    (r) => (r.runs[2].samples[0].decodeMs *= 2),
    (r) => (r.runs[2].summary.ttftMs.p95 += 1),
    (r) => (r.runs[1].checks[1].match = !r.runs[1].checks[1].match),
  ]
  for (const change of changes) {
    const candidate = structuredClone(report)
    change(candidate)
    await expect(validateCpu(candidate)).rejects.toThrow()
  }
})
