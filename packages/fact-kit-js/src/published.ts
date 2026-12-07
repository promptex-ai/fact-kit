import { canonical, loadIndexFacts } from './diff.ts'
import { InputError } from './load.ts'
import { factRows } from './select.ts'
import type { Row } from './select.ts'
import type { Fact, Since } from './types.ts'
import { compareVersions, parseVersion } from './version.ts'

/** How a published row broke: its content or stability changed, the row is gone, or the whole fact is gone. */
export type PublishedCode = 'row-changed' | 'row-removed' | 'fact-removed'

export interface PublishedViolation {
  code: PublishedCode
  id: string
  /** The `since` of the row as written. `null` for a fact without `variants` that has no `when.since`. */
  since: Since | null
  platforms?: string[]
  os?: string[]
  message: string
}

export interface PublishedResult {
  /** How many published rows of the old index were compared. */
  compared: number
  violations: PublishedViolation[]
}

/** Extra conditions for {@link isPublishedRow}. Both are optional and checked on their own. */
export interface PublishedBounds {
  /** The version the index describes. Every version of `since` must be not newer than it. */
  describes?: string
  /** The version of the train being released for the component. Every version of `since` must be older than it. */
  train?: string
}

/**
 * A row is published when it has no `pending` and its `since` is there and all versions: a row without `since`,
 * an empty array, `next`, an array that has `next`, or a text that is not a version is not published. `bounds` adds the conditions
 * of `validated-by`. `diff --published` and `validated-by` share this one rule.
 */
export function isPublishedRow(row: Pick<Row, 'since' | 'pending'>, bounds: PublishedBounds = {}): boolean {
  if (row.pending !== undefined || row.since === undefined) return false
  const list: unknown[] = Array.isArray(row.since) ? row.since : [row.since]
  if (list.length === 0) return false
  const versions = list.filter((v): v is string => typeof v === 'string' && parseVersion(v) !== undefined)
  if (versions.length !== list.length || list.includes('next')) return false
  if (bounds.describes !== undefined && versions.some((v) => compareVersions(v, bounds.describes as string) > 0)) {
    return false
  }
  if (bounds.train !== undefined && versions.some((v) => compareVersions(v, bounds.train as string) >= 0)) return false
  return true
}

const identityOf = (id: string, row: Row): string =>
  canonical({ id, since: row.since ?? null, platforms: row.platforms, os: row.os })

const bodyOf = (row: Row): string => canonical({ content: row.content, stability: row.stability })

function label(row: Row): string {
  const parts = [`since ${JSON.stringify(row.since ?? null)}`]
  if (row.platforms !== undefined) parts.push(`platforms ${JSON.stringify(row.platforms)}`)
  if (row.os !== undefined) parts.push(`os ${JSON.stringify(row.os)}`)
  return parts.join(', ')
}

/**
 * Finds the rows of the old index that a release already shipped (`since` is a version, no `pending`) and that
 * the new index rewrites or drops. A row is identified by fact id, `since`, `platforms` and `os`, and compared
 * by `content` and `stability`. Rows only the new index has never count. Other fields of a fact do not count.
 */
export function checkPublished(oldFacts: readonly Fact[], newFacts: readonly Fact[]): PublishedResult {
  const after = new Map<string, Fact>(newFacts.map((f) => [f.id, f]))
  const bodies = new Map<string, Set<string>>()
  for (const f of newFacts) {
    for (const row of factRows(f)) {
      const key = identityOf(f.id, row)
      const set = bodies.get(key) ?? new Set<string>()
      set.add(bodyOf(row))
      bodies.set(key, set)
    }
  }
  const violations: PublishedViolation[] = []
  let compared = 0
  for (const f of oldFacts) {
    const published = factRows(f).filter((r) => isPublishedRow(r))
    if (published.length === 0) continue
    compared += published.length
    const gone = !after.has(f.id)
    for (const row of published) {
      const base = {
        id: f.id,
        since: row.since ?? null,
        ...(row.platforms ? { platforms: row.platforms } : {}),
        ...(row.os ? { os: row.os } : {}),
      }
      const found = bodies.get(identityOf(f.id, row))
      if (gone) {
        violations.push({
          ...base,
          code: 'fact-removed',
          message: `${f.id}: the fact is gone from the new index, and its published row (${label(row)}) with it`,
        })
      } else if (!found) {
        violations.push({
          ...base,
          code: 'row-removed',
          message: `${f.id}: the published row (${label(row)}) is gone from the new index`,
        })
      } else if (!found.has(bodyOf(row))) {
        violations.push({
          ...base,
          code: 'row-changed',
          message: `${f.id}: the content or stability of the published row (${label(row)}) was rewritten`,
        })
      }
    }
  }
  return { compared, violations }
}

/** Reads two index.json files (or directories holding one) and runs {@link checkPublished}. A file that can not be read is an {@link InputError}. */
export async function checkPublishedFiles(oldPath: string, newPath: string): Promise<PublishedResult> {
  const load = async (path: string) => {
    try {
      return await loadIndexFacts(path)
    } catch (error) {
      throw new InputError(`can not read ${path}: ${(error as Error).message}`)
    }
  }
  return checkPublished((await load(oldPath)).facts, (await load(newPath)).facts)
}
