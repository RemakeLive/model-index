import type { Catalog, Deployment } from './types'

export function diff(before: Catalog, after: Catalog) {
  const old = new Map(before.deployments.map((d) => [d.id, d]))
  const fields: Record<string, number> = {}
  let added = 0,
    updated = 0
  for (const d of after.deployments) {
    const previous = old.get(d.id)
    if (!previous) {
      added++
      continue
    }
    old.delete(d.id)
    let changed = false
    for (const key of new Set([...Object.keys(previous), ...Object.keys(d)]) as Set<keyof Deployment>) {
      if (JSON.stringify(previous[key]) === JSON.stringify(d[key])) continue
      changed = true
      fields[key] = (fields[key] ?? 0) + 1
    }
    if (changed) updated++
  }
  const conflicts = (index: Catalog) =>
    index.deployments.reduce((n, d) => n + (d.conflicts?.length ?? 0), 0)
  return {
    added,
    removed: old.size,
    updated,
    fields,
    conflictsBefore: conflicts(before),
    conflictsAfter: conflicts(after),
  }
}
if (import.meta.main) {
  const [base, current] = await Promise.all(
    [process.argv[2], 'public/api/v1/index.json'].map((p) => Bun.file(p).json()),
  )
  console.log(JSON.stringify(diff(base, current), null, 2))
}
