import { afterEach, describe, expect, test } from 'vitest'
import { checkPublished, checkPublishedFiles, InputError, isPublishedRow } from '../src/index.ts'
import type { Fact, FactVariant } from '../src/index.ts'
import { cleanTmp, cli, makeTmp, writeTree } from './helpers.ts'

afterEach(cleanTmp)

const base = { tool: 'demo', topics: ['t'], title: 'x', source: { kind: 'published' } } as const

const rowed = (id: string, variants: FactVariant[], extra: Partial<Fact> = {}): Fact =>
  ({ ...base, id, content: { value: 'latest' }, variants, ...extra }) as Fact

const row = (since: FactVariant['since'], value: unknown, extra: Partial<FactVariant> = {}): FactVariant => ({
  since,
  content: { value },
  ...extra,
})

const plain = (id: string, value: unknown, when?: Fact['when']): Fact =>
  ({ ...base, id, content: { value }, ...(when ? { when } : {}) }) as Fact

describe('diff --published', () => {
  test('scenario 1: a rewritten published row is reported with the fact id and its since', async () => {
    const oldF = [rowed('demo.a', [row('1.0.0', 1), row('2.0.0', 2)])]
    const newF = [rowed('demo.a', [row('1.0.0', 1), row('2.0.0', 'rewritten')])]
    const { violations, compared } = checkPublished(oldF, newF)
    expect(compared).toBe(2)
    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatchObject({ code: 'row-changed', id: 'demo.a', since: '2.0.0' })
    expect(violations[0]?.message).toContain('demo.a')
    expect(violations[0]?.message).toContain('"2.0.0"')
    // a change of stability is a change too, key order is not
    expect(
      checkPublished(
        [rowed('d.a', [row('1.0.0', 1)])],
        [rowed('d.a', [row('1.0.0', 1, { stability: 'experimental' })])],
      ).violations,
    ).toHaveLength(1)
    const reordered = [rowed('d.a', [{ content: { value: { b: 1, a: 2 } }, since: '1.0.0' }])]
    const original = [rowed('d.a', [row('1.0.0', { a: 2, b: 1 })])]
    expect(checkPublished(original, reordered).violations).toEqual([])
  })

  test('scenario 2: new rows, and a change in a next row, are not reported', () => {
    const oldF = [rowed('demo.a', [row('1.0.0', 1), row('next', 2), row(['1.1.0', 'next'], 3)])]
    const newF = [
      rowed('demo.a', [row('1.0.0', 1), row('next', 'edited'), row(['1.1.0', 'next'], 'edited'), row('2.0.0', 4)]),
      plain('demo.new', 1),
    ]
    expect(checkPublished(oldF, newF)).toEqual({ compared: 1, violations: [] })
  })

  test('scenario 3: a version row that only the new index has (a pinned next) is not reported', () => {
    const oldF = [rowed('demo.a', [row('1.0.0', 1), row('next', 2)])]
    const newF = [rowed('demo.a', [row('1.0.0', 1), row('1.1.0', 2)])]
    expect(checkPublished(oldF, newF).violations).toEqual([])
  })

  test('scenario 4: a pending row of the old index is not compared, even when it is dropped', () => {
    const oldF = [rowed('demo.a', [row('1.0.0', 1), row('1.5.0', 2, { pending: 'later' })])]
    expect(
      checkPublished(oldF, [rowed('demo.a', [row('1.0.0', 1), row('1.5.0', 'edited', { pending: 'later' })])]),
    ).toEqual({
      compared: 1,
      violations: [],
    })
    expect(checkPublished(oldF, [rowed('demo.a', [row('1.0.0', 1)])]).violations).toEqual([])
  })

  test('scenario 5: rows with one since and other platforms or os are matched one by one', () => {
    const oldF = [
      rowed('demo.a', [
        row('1.0.0', 'mac', { platforms: ['darwin'] }),
        row('1.0.0', 'win', { platforms: ['win32'] }),
        row('1.0.0', 'lin', { os: ['linux'] }),
      ]),
    ]
    const newF = [
      rowed('demo.a', [
        row('1.0.0', 'mac', { platforms: ['darwin'] }),
        row('1.0.0', 'win edited', { platforms: ['win32'] }),
        row('1.0.0', 'lin', { os: ['linux'] }),
      ]),
    ]
    const { violations } = checkPublished(oldF, newF)
    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatchObject({ code: 'row-changed', since: '1.0.0', platforms: ['win32'] })
  })

  test('scenario 6: a dropped row and a dropped fact are reported apart from a rewrite', () => {
    const oldF = [rowed('demo.a', [row('1.0.0', 1), row('2.0.0', 2)]), plain('demo.gone', 1, { since: '1.0.0' })]
    const newF = [rowed('demo.a', [row('1.0.0', 1)])]
    const { violations } = checkPublished(oldF, newF)
    expect(violations.map((v) => [v.code, v.id])).toEqual([
      ['row-removed', 'demo.a'],
      ['fact-removed', 'demo.gone'],
    ])
    expect(new Set(violations.map((v) => v.message)).size).toBe(2)
    expect(violations[0]?.message).toContain('gone')
    expect(violations[1]?.message).toContain('the fact is gone')
    // renamed counts as removed
    expect(
      checkPublished([plain('demo.old', 1, { since: '1.0.0' })], [plain('demo.new', 1, { since: '1.0.0' })])
        .violations[0]?.code,
    ).toBe('fact-removed')
  })

  test('a fact without variants is one row at when.since; with no when.since it is not published', () => {
    expect(
      checkPublished([plain('d.a', 1, { since: '1.0.0' })], [plain('d.a', 2, { since: '1.0.0' })]).violations,
    ).toHaveLength(1)
    expect(checkPublished([plain('d.a', 1)], [plain('d.a', 2)])).toEqual({ compared: 0, violations: [] })
    expect(checkPublished([plain('d.a', 1)], []).violations).toEqual([])
    expect(
      checkPublished([plain('d.a', 1, { since: 'next' })], [plain('d.a', 2, { since: 'next' })]).violations,
    ).toEqual([])
    expect(
      checkPublished([plain('d.a', 1, { since: '1.0.0' })], [plain('d.a', 1, { since: '2.0.0' })]).violations[0]?.code,
    ).toBe('row-removed')
  })

  test('fields outside the rows are not compared', () => {
    const oldF = [plain('d.a', 1, { since: '1.0.0', deprecatedIn: '2.0.0' })]
    const newF = [
      {
        ...plain('d.a', 1, { since: '1.0.0', removeIn: '3.0.0', movedTo: 'x:y' }),
        title: 'other',
        topics: ['u'],
      } as Fact,
    ]
    expect(checkPublished(oldF, newF).violations).toEqual([])
    const withVariants = [rowed('d.b', [row('1.0.0', 1)], { content: { value: 'old top' } })]
    expect(
      checkPublished(withVariants, [rowed('d.b', [row('1.0.0', 1)], { content: { value: 'new top' } })]).violations,
    ).toEqual([])
  })

  test('the CLI exits with 1 and names the fact, 0 with ok, 2 for bad usage or a missing file', async () => {
    const dir = makeTmp('published')
    const idx = (v: unknown) => ({ facts: [rowed('demo.a', [row('1.0.0', v)])] })
    writeTree(dir, { 'a.json': idx(1), 'b.json': idx(2), 'c.json': idx(1) })
    const [a, b, c] = ['a', 'b', 'c'].map((n) => `${dir}/${n}.json`) as [string, string, string]
    const bad = await cli(['diff', '--published', a, b])
    expect(bad.code).toBe(1)
    expect(bad.stderr).toContain('demo.a')
    expect(bad.stderr).toContain('"1.0.0"')
    const ok = await cli(['diff', '--published', a, c])
    expect(ok).toMatchObject({ code: 0, stdout: 'fact-kit diff --published: ok (1 published row compared)\n' })
    const json = await cli(['diff', '--published', a, b, '--json'])
    expect(json.code).toBe(1)
    expect(JSON.parse(json.stdout)).toMatchObject({
      ok: false,
      compared: 1,
      violations: [{ code: 'row-changed', id: 'demo.a' }],
    })
    expect((await cli(['diff', '--published', a])).code).toBe(2)
    expect((await cli(['diff', '--published', '--impact', 'demo.a'])).code).toBe(2)
    expect((await cli(['diff', '--published', a, `${dir}/none.json`])).code).toBe(2)
    await expect(checkPublishedFiles(a, `${dir}/none.json`)).rejects.toBeInstanceOf(InputError)
  })
})

describe('isPublishedRow', () => {
  test('without bounds: a version since counts, next, pending, no since and a non-version do not', () => {
    expect(isPublishedRow({ since: '1.0.0' })).toBe(true)
    expect(isPublishedRow({ since: ['1.0.0', '1.2.0'] })).toBe(true)
    expect(isPublishedRow({ since: 'next' })).toBe(false)
    expect(isPublishedRow({ since: ['1.0.0', 'next'] })).toBe(false)
    expect(isPublishedRow({ since: '1.0.0', pending: 'later' })).toBe(false)
    expect(isPublishedRow({ since: undefined })).toBe(false)
    expect(isPublishedRow({ since: [] })).toBe(false)
    expect(isPublishedRow({ since: 'soon' })).toBe(false)
    expect(isPublishedRow({ since: ['1.0.0', 'soon'] })).toBe(false)
  })

  test('describes: every version must not be newer; train: every version must be older; each on its own', () => {
    expect(isPublishedRow({ since: '1.0.0' }, { describes: '1.0.0' })).toBe(true)
    expect(isPublishedRow({ since: '1.1.0' }, { describes: '1.0.0' })).toBe(false)
    expect(isPublishedRow({ since: ['1.0.0', '1.1.0'] }, { describes: '1.0.0' })).toBe(false)
    expect(isPublishedRow({ since: '1.0.0' }, { train: '1.1.0' })).toBe(true)
    expect(isPublishedRow({ since: '1.1.0' }, { train: '1.1.0' })).toBe(false)
    expect(isPublishedRow({ since: '1.0.0' }, { describes: '2.0.0', train: '1.0.0' })).toBe(false)
    expect(isPublishedRow({ since: '1.5.0' }, { describes: '1.0.0', train: '2.0.0' })).toBe(false)
    expect(isPublishedRow({ since: '1.0.0' }, { describes: '2.0.0', train: '3.0.0' })).toBe(true)
  })
})
