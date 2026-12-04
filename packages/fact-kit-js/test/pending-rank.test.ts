import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, test } from 'vitest'
import { ambiguousRows } from '../src/select.ts'
import { HistoryError, buildFacts, checkProject, history, keyed, selectFacts } from '../src/index.ts'
import type { Fact, FactIndex, FactVariant } from '../src/index.ts'
import { cleanTmp, makeTmp, writeTree } from './helpers.ts'

afterEach(cleanTmp)

const fact = (variants: FactVariant[]): Fact => ({
  id: 'demo.a',
  tool: 'demo',
  topics: [],
  title: 'demo.a',
  content: variants[0]?.content ?? { value: null },
  variants,
  source: { kind: 'published' },
})
const row = (since: FactVariant['since'], value: unknown, extra: Partial<FactVariant> = {}): FactVariant => ({
  since,
  content: { value },
  ...extra,
})
const index = (variants: FactVariant[]): FactIndex => ({
  indexFormat: '2.1',
  package: 'demo-facts',
  entry: 'cli',
  describes: { demo: '1.0.0' },
  facts: [fact(variants)],
})
const pick = (variants: FactVariant[], options: Parameters<typeof selectFacts>[1]): unknown =>
  (selectFacts(index(variants), options)[0]?.content as { value: unknown } | undefined)?.value

/** A package with one entry whose single fact has the given rows, written as `history(...)` rows or as variants. */
const src = pathToFileURL(join(import.meta.dirname, '../src/index.ts')).href
const pkg = { name: 'demo-facts', version: '1.0.0', type: 'module', exports: {} }
const project = (variants: string): Record<string, unknown> => ({
  'package.json': pkg,
  'facts/cli/index.ts': [
    `import { history, keyed } from '${src}'`,
    'export default {',
    "  describes: { demo: '1.0.0' },",
    '  facts: [{',
    "    id: 'demo.a', tool: 'demo', topics: ['t'], title: 'A', source: { kind: 'published' },",
    `    variants: ${variants},`,
    '  }],',
    '}',
    '',
  ].join('\n'),
})
/** The problems of build and then check. `pending-untested` is left out: these packages have no tests. */
const problemCodes = async (dir: string): Promise<string[]> =>
  [
    ...(await buildFacts({ cwd: dir })).problems.map((p) => p.code),
    ...(await checkProject({ cwd: dir })).problems.map((p) => p.code),
  ].filter((code) => code !== 'pending-untested')
const codes = async (variants: string): Promise<string[]> => {
  const dir = makeTmp('pending-rank')
  writeTree(dir, project(variants))
  return problemCodes(dir)
}

const nextAndPending = [row('1.0.0', 'released'), row('next', 'merged'), row('next', 'planned', { pending: 'p' })]

describe('a reader that includes the pending label of one of two tied rows', () => {
  test('gets the pending row, and check and build accept the rows', async () => {
    expect(pick(nextAndPending, { version: 'head', include: ['p'] })).toBe('planned')
    // The order of the rows does not matter.
    expect(pick([...nextAndPending].reverse(), { version: 'head', include: ['p'] })).toBe('planned')
    expect(ambiguousRows(fact(nextAndPending))).toBeUndefined()
    expect(
      await codes(
        "[{ since: '1.0.0', content: { value: 1 } }, { since: 'next', content: { value: 2 } }, { since: 'next', content: { value: 3 }, pending: 'p' }]",
      ),
    ).toEqual([])
  })

  test('gets the other row when that row has a larger bound or more conditions', () => {
    // A larger bound still wins over the pending row.
    const older = [row('next', 'merged'), row('1.0.0', 'planned', { pending: 'p' })]
    expect(pick(older, { version: 'head', include: ['p'] })).toBe('merged')
    // A row with a platform condition the reader names still wins over the pending row without one.
    const narrower = [row('next', 'codex', { platforms: ['codex'] }), row('next', 'planned', { pending: 'p' })]
    expect(pick(narrower, { version: 'head', include: ['p'], platform: 'codex' })).toBe('codex')
    expect(ambiguousRows(fact(narrower))).toBeUndefined()
  })
})

describe('a reader that does not include the pending label', () => {
  test('gets what it got before: the row without pending', () => {
    expect(pick(nextAndPending, { version: 'head' })).toBe('merged')
    expect(pick(nextAndPending, { version: 'head', include: ['other'] })).toBe('merged')
    expect(pick(nextAndPending, {})).toBe('released')
    expect(pick(nextAndPending, { version: '1.0.0', include: ['p'] })).toBe('released')
  })

  test('never gets the pending row', () => {
    for (const options of [{ version: 'head' }, { version: 'head', include: ['other'] }, {}, { include: ['p'] }]) {
      expect(pick(nextAndPending, options)).not.toBe('planned')
    }
  })
})

describe('two pending rows with the same label, which the reader includes', () => {
  const oneLabel = [row('next', 'merged'), row('next', 'x1', { pending: 'x' }), row('next', 'x2', { pending: 'x' })]

  test('are still reported as ambiguous-rows', async () => {
    expect(ambiguousRows(fact(oneLabel))).toEqual([1, 2])
    expect(
      await codes(
        "[{ since: 'next', content: { value: 1 } }, { since: 'next', content: { value: 2 }, pending: 'x' }, { since: 'next', content: { value: 3 }, pending: 'x' }]",
      ),
    ).toEqual(['ambiguous-rows', 'ambiguous-rows'])
  })

  test('are not ambiguous when one of them ranks above, or when the labels differ', async () => {
    const ranked = [
      row('next', 'merged'),
      row('next', 'x1', { pending: 'x', platforms: ['codex'] }),
      row('next', 'x2', { pending: 'x' }),
    ]
    expect(ambiguousRows(fact(ranked))).toBeUndefined()
    expect(pick(ranked, { version: 'head', include: ['x'], platform: 'codex' })).toBe('x1')
    // Two different labels are alternatives: a reader includes one of them.
    const twoLabels = [row('next', 'merged'), row('next', 'x', { pending: 'x' }), row('next', 'y', { pending: 'y' })]
    expect(ambiguousRows(fact(twoLabels))).toBeUndefined()
    expect(pick(twoLabels, { version: 'head', include: ['x'] })).toBe('x')
    expect(pick(twoLabels, { version: 'head', include: ['y'] })).toBe('y')
    expect(
      await codes(
        "[{ since: 'next', content: { value: 1 } }, { since: 'next', content: { value: 2 }, pending: 'x' }, { since: 'next', content: { value: 3 }, pending: 'y' }]",
      ),
    ).toEqual([])
  })
})

describe('history rows that change the next row under a pending label', () => {
  const rows = [
    "{ since: '1.0.0', value: { items: keyed(['a', 'b']) } }",
    "{ since: 'next', add: { '/items': ['c'] } }",
    "{ since: 'next', pending: 'p', remove: { '/items': ['a'] }, replace: { '/items': ['c'] }, add: { '/items': ['d'] }, set: { '/note': 'planned' } }",
  ]

  test('build applies the diff to the next row, and the reader with the label gets it', async () => {
    const dir = makeTmp('pending-history')
    writeTree(dir, project(`history(${rows.join(', ')})`))
    expect(await problemCodes(dir)).toEqual([])
    const built = JSON.parse(readFileSync(join(dir, 'dist/cli/index.json'), 'utf8')) as FactIndex
    expect(built.facts[0]?.variants?.map((v) => [v.since, v.pending, (v.content as { value: unknown }).value])).toEqual(
      [
        ['1.0.0', undefined, { items: ['a', 'b'] }],
        ['next', undefined, { items: ['a', 'b', 'c'] }],
        ['next', 'p', { items: ['b', 'c', 'd'], note: 'planned' }],
      ],
    )
    const value = (options: Parameters<typeof selectFacts>[1]) =>
      (selectFacts(built, options)[0]?.content as { value: unknown }).value
    expect(value({ version: 'head', include: ['p'] })).toEqual({ items: ['b', 'c', 'd'], note: 'planned' })
    expect(value({ version: 'head' })).toEqual({ items: ['a', 'b', 'c'] })
  })

  test('a diff that only fits the released row fails, because it applies to the next row', () => {
    const failure = (() => {
      try {
        history(
          { since: '1.0.0', value: { items: keyed(['a', 'b']) } },
          { since: 'next', remove: { '/items': ['a'] } },
          { since: 'next', pending: 'p', remove: { '/items': ['a'] } },
        )
      } catch (error) {
        expect(error).toBeInstanceOf(HistoryError)
        return (error as Error).message
      }
      throw new Error('expected history to throw')
    })()
    expect(failure).toContain('no item has the key "a"')
  })
})
