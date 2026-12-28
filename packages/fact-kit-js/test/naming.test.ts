import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { cleanTmp, cli, linkPackage, makeTmp, writeTree } from './helpers.ts'

afterEach(cleanTmp)

interface Part {
  /** package.json name of the component package. */
  name: string
  /** What the component's facts describe, e.g. `fact-kit-js`. */
  describes: string
  publish?: { target: string; name: string }
  /** Where the package is, relative to the repository. Defaults to `parts/<i>`. */
  dir?: string
  /** `factsDir` of the component's own config. Defaults to `facts`. */
  factsDir?: string
  /** The sub-path the component hangs on in `aggregate`. Defaults to `.` for the first part and `sub<i>` after it. */
  subpath?: string
  /** Text of the entry module, for facts that do not load. */
  source?: string
}

interface Repo {
  policy?: Record<string, unknown>
  aggregate: string
  parts: Part[]
  /** The release-please component of the aggregate. Defaults to the aggregate name without scope. */
  unit?: string
  /** The whole release-please-config.json. `null` leaves the file out. Overrides `unit`. */
  releasePlease?: unknown
  /** Directory of the aggregate in the repository. Defaults to `facts`. */
  aggregateDir?: string
  /** The `packages` patterns of pnpm-workspace.yaml. Without them there is no such file. */
  workspace?: string[]
}

interface Run {
  code: number
  problems: { code: string; message: string; location: string | null }[]
  stderr: string
}

/**
 * A repository with an aggregate package in `facts/` and one component package per part, linked into the
 * aggregate's node_modules the way pnpm links a workspace dependency. Checks the aggregate.
 */
async function check(repo: Repo, { install = true } = {}): Promise<Run> {
  const dir = makeTmp('naming')
  const aggDir = repo.aggregateDir ?? 'facts'
  const where = (i: number) => repo.parts[i]?.dir ?? `parts/${i}`
  const files: Record<string, unknown> = {
    [`${aggDir}/package.json`]: { name: repo.aggregate, version: '1.0.0', type: 'module' },
    [`${aggDir}/fact-kit.config.json`]: {
      repoRoot: aggDir === '.' ? '.' : '..',
      aggregate: Object.fromEntries(repo.parts.map((p, i) => [p.subpath ?? (i === 0 ? '.' : `sub${i}`), p.name])),
    },
  }
  if (repo.releasePlease !== null) {
    files['release-please-config.json'] = repo.releasePlease ?? {
      packages: { [aggDir]: { component: repo.unit ?? repo.aggregate.replace(/^@[^/]+\//, '') } },
    }
  }
  if (repo.workspace)
    files['pnpm-workspace.yaml'] = `packages:\n${repo.workspace.map((w) => `  - '${w}'`).join('\n')}\n`
  if (repo.policy) files['release-policy.json'] = repo.policy
  for (const [i, p] of repo.parts.entries()) {
    const factsDir = p.factsDir ?? 'facts'
    files[`${where(i)}/package.json`] = { name: p.name, version: '0.0.0', private: true, type: 'module' }
    if (p.factsDir) files[`${where(i)}/fact-kit.config.json`] = { factsDir: p.factsDir }
    files[`${where(i)}/${factsDir}/x/index.ts`] =
      p.source ??
      `export default { describes: ${p.describes === '' ? '{}' : `{ '${p.describes}': '1.0.0' }`}, ${p.publish ? `publish: ${JSON.stringify(p.publish)}, ` : ''}facts: [] }\n`
  }
  writeTree(dir, files)
  if (install) {
    for (const [i, p] of repo.parts.entries()) linkPackage(join(dir, aggDir), p.name, join(dir, where(i)))
  }
  const r = await cli(['check', '--cwd', join(dir, aggDir), '--json'])
  let problems: Run['problems'] = []
  try {
    problems = JSON.parse(r.stdout).problems
  } catch {
    // exit code 2 prints no JSON
  }
  return { code: r.code, problems, stderr: r.stderr }
}
const codes = (r: Run) => r.problems.map((p) => p.code)

const npm = { target: 'npm', name: 'demo' }
const go = { target: 'go', name: 'demo' }
const pub = { product: { name: 'demo', members: [] }, access: 'public', units: {} }
const restricted = { ...pub, access: 'restricted', scope: '@carlos-space' }

/** Aggregate `demo-facts` and two components that publish under the aggregate's base name. */
const shared = (aggregate: string, a: string, b: string): Repo => ({
  aggregate,
  parts: [
    { name: a, describes: 'demo', publish: npm },
    { name: b, describes: 'demo-go', publish: go },
  ],
})

describe('c004 check: package names against release-policy.json (m160/d002)', () => {
  test('a public repository: the base name of the publish name, with the publish target when it is shared', async () => {
    const r = await check({ ...shared('demo-facts', 'demo-facts.npm', 'demo-facts.go'), policy: pub })
    expect([r.code, r.problems]).toEqual([0, []])
    // A component that does not share its base name has no suffix, and one without a publish target uses its describes key.
    const other = await check({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [
        { name: 'demo-facts.npm', describes: 'demo', publish: npm },
        { name: 'other-facts', describes: 'other', publish: { target: 'pypi', name: 'other' } },
        { name: 'git-facts', describes: 'git' },
      ],
    })
    expect([other.code, other.problems]).toEqual([0, []])
  })

  test('facts-name: a name without the suffix, the npm one included', async () => {
    const r = await check({ ...shared('demo-facts', 'demo-facts', 'demo-facts.go'), policy: pub })
    expect([r.code, codes(r)]).toEqual([1, ['facts-name']])
    expect(r.problems[0]?.message).toContain('demo-facts.npm')
    const both = await check({ ...shared('demo-facts', 'demo-facts', 'demo-facts-go'), policy: pub })
    expect(codes(both)).toEqual(['facts-name', 'facts-name'])
  })

  test('facts-name: a component whose base name is the aggregate name is suffixed even when alone', async () => {
    const r = await check({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [{ name: 'demo-facts', describes: 'demo', publish: npm }],
    })
    expect([r.code, codes(r)]).toEqual([1, ['facts-name']])
  })

  test('facts-name: a suffix where the base name is not shared', async () => {
    const r = await check({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [{ name: 'other-facts.npm', describes: 'other', publish: { target: 'npm', name: 'other' } }],
    })
    expect([r.code, codes(r)]).toEqual([1, ['facts-name']])
    expect(r.problems[0]?.message).toContain('other-facts')
  })

  test('a restricted aggregate: every name carries @<scope>/, and the suffix goes after the base name', async () => {
    const ok = await check({
      ...shared('@carlos-space/demo-facts', '@carlos-space/demo-facts.npm', '@carlos-space/demo-facts.go'),
      policy: restricted,
    })
    expect([ok.code, ok.problems]).toEqual([0, []])
    const bare = await check({
      ...shared('@carlos-space/demo-facts', 'demo-facts.npm', '@carlos-space/demo-facts.go'),
      policy: restricted,
    })
    expect([bare.code, codes(bare)]).toEqual([1, ['facts-name']])
    const metaBare = await check({
      ...shared('demo-facts', '@carlos-space/demo-facts.npm', '@carlos-space/demo-facts.go'),
      policy: restricted,
    })
    expect([metaBare.code, codes(metaBare)]).toEqual([1, ['facts-name']])
    expect(metaBare.problems[0]?.message).toContain('@carlos-space/demo-facts')
  })

  test('facts-name: a public aggregate with a prefix on a name', async () => {
    const r = await check({
      ...shared('demo-facts', '@carlos-space/demo-facts.npm', 'demo-facts.go'),
      policy: { ...pub, scope: '@carlos-space' },
    })
    expect([r.code, codes(r)]).toEqual([1, ['facts-name']])
  })

  test('the prefix follows the aggregate unit, not the unit a component describes: that unit is not in the policy', async () => {
    const repo = { ...shared('@carlos-space/demo-facts', 'demo-facts.npm', 'demo-facts.go'), policy: restricted }
    const bare = await check({ ...repo, parts: [{ name: 'product-web-facts', describes: 'product-web' }] })
    expect([bare.code, codes(bare)]).toEqual([1, ['facts-name']])
    const prefixed = await check({
      ...repo,
      parts: [{ name: '@carlos-space/product-web-facts', describes: 'product-web' }],
    })
    expect([prefixed.code, prefixed.problems]).toEqual([0, []])
  })

  test('the prefix follows the aggregate unit, not the unit a component describes: that unit is public in the policy', async () => {
    const policy = {
      ...restricted,
      units: {
        'demo-facts': { kind: 'package', stages: ['ga'] },
        'product-web': { kind: 'package', stages: ['ga'], access: 'public' },
      },
    }
    const repo = { aggregate: '@carlos-space/demo-facts', policy }
    const bare = await check({ ...repo, parts: [{ name: 'product-web-facts', describes: 'product-web' }] })
    expect([bare.code, codes(bare)]).toEqual([1, ['facts-name']])
    const prefixed = await check({
      ...repo,
      parts: [{ name: '@carlos-space/product-web-facts', describes: 'product-web' }],
    })
    expect([prefixed.code, prefixed.problems]).toEqual([0, []])
  })

  test('the access of the aggregate unit overrides the one of the repository, both ways', async () => {
    const unit = (access: string) => ({ 'demo-facts': { kind: 'package', stages: ['ga'], access } })
    const part = { describes: 'git' }
    const over = await check({
      aggregate: '@carlos-space/demo-facts',
      parts: [{ ...part, name: '@carlos-space/git-facts' }],
      policy: { ...pub, scope: '@carlos-space', units: unit('restricted') },
    })
    expect([over.code, over.problems]).toEqual([0, []])
    const under = await check({
      aggregate: 'demo-facts',
      parts: [{ ...part, name: 'git-facts' }],
      policy: { ...restricted, units: unit('public') },
    })
    expect([under.code, under.problems]).toEqual([0, []])
  })

  test('the aggregate unit is read from release-please-config.json, else from the aggregate name', async () => {
    const policy = {
      ...restricted,
      access: 'public',
      units: { 'my-unit': { kind: 'package', stages: ['ga'], access: 'restricted' } },
    }
    const repo = {
      aggregate: '@carlos-space/demo-facts',
      parts: [{ name: '@carlos-space/git-facts', describes: 'git' }],
      policy,
    }
    expect((await check({ ...repo, unit: 'my-unit' })).code).toBe(0)
    // The unit is not in the policy under that name, so the repository access (public) applies.
    expect(codes(await check({ ...repo, unit: 'unknown' }))).toEqual(['facts-name', 'facts-name'])
  })

  test('policy-scope: restricted with no top-level scope, in the repository or in a unit', async () => {
    const parts = [{ name: 'demo-facts.npm', describes: 'demo', publish: npm }]
    const top = await check({ aggregate: 'demo-facts', parts, policy: { ...pub, access: 'restricted' } })
    expect([top.code, codes(top)]).toEqual([1, ['policy-scope']])
    expect(top.problems[0]).toMatchObject({ location: 'release-policy.json' })
    const unit = await check({
      aggregate: 'demo-facts',
      parts,
      policy: { ...pub, units: { 'other-unit': { kind: 'package', stages: ['ga'], access: 'restricted' } } },
    })
    expect(codes(unit)).toEqual(['policy-scope'])
    // With a scope, or with nothing restricted, the rule is quiet.
    expect(codes(await check({ aggregate: 'demo-facts', parts, policy: pub }))).toEqual([])
  })

  test('no release-policy.json: the names are not checked', async () => {
    const r = await check(shared('demo-facts', 'whatever', 'anything'))
    expect([r.code, r.problems]).toEqual([0, []])
  })

  test('a component that is not in node_modules is found through the packages of pnpm-workspace.yaml', async () => {
    const parts = [
      { name: 'demo-facts.npm', describes: 'demo', publish: npm, dir: 'packages/a/npm' },
      { name: 'demo-facts', describes: 'demo-go', publish: go, dir: 'packages/a/go' },
    ]
    const repo = { aggregate: 'demo-facts', policy: pub, parts, workspace: ['packages/*/*', 'facts'] }
    // The wrong name is found without a link, so it is reported, and nothing is skipped.
    const r = await check(repo, { install: false })
    expect([r.code, codes(r)]).toEqual([1, ['facts-name']])
    expect(r.problems[0]?.message).toContain('demo-facts.go')
    expect(r.stderr).not.toContain('warning')
    const ok = await check(
      { ...repo, parts: [parts[0] as Part, { ...(parts[1] as Part), name: 'demo-facts.go' }] },
      { install: false },
    )
    expect([ok.code, ok.problems, ok.stderr]).toEqual([0, [], expect.not.stringContaining('warning')])
    // `**` reaches any depth, and a pattern with a leading `./` or a trailing `/` still matches.
    const deep = await check({ ...repo, workspace: ['./packages/**/'] }, { install: false })
    expect(codes(deep)).toEqual(['facts-name'])
  })

  test('a component that is neither in node_modules nor in the workspace is a warning, not silence', async () => {
    const repo = { ...shared('demo-facts', 'demo-facts', 'demo-facts.go'), policy: pub }
    for (const workspace of [undefined, ['elsewhere/*']]) {
      const r = await check({ ...repo, ...(workspace ? { workspace } : {}) }, { install: false })
      expect(r.code).toBe(0)
      expect(r.stderr).toContain('warning facts-name: demo-facts.go')
      expect(r.stderr).toContain('pnpm-workspace.yaml')
    }
  })

  test('a component whose facts cannot be loaded is a warning with the reason, and its name is not checked', async () => {
    const r = await check({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [{ name: 'wrong-facts', describes: 'demo', source: 'throw new Error("boom")\n' }],
    })
    expect(r.code).toBe(0)
    expect(r.stderr).toContain('warning facts-name: wrong-facts')
    expect(r.stderr).toContain('boom')
  })

  test('the facts of a component are read from the factsDir of its own config', async () => {
    const parts = [{ name: 'demo-facts.npm', describes: 'demo', publish: npm, factsDir: 'src-facts' }]
    const ok = await check({ aggregate: 'demo-facts', policy: pub, parts })
    expect([ok.code, ok.problems, ok.stderr]).toEqual([0, [], expect.not.stringContaining('warning')])
    // Read from the default directory the facts are not found, which would be a warning above. A wrong name is reported.
    const lost = await check({ aggregate: 'demo-facts', policy: pub, parts: [{ ...parts[0], name: 'wrong-facts' }] })
    expect(codes(lost)).toEqual(['facts-name'])
  })

  test('no release-please-config.json: the unit is the one named like the aggregate package', async () => {
    const policy = {
      ...pub,
      scope: '@carlos-space',
      units: { 'demo-facts': { kind: 'package', stages: ['ga'], access: 'restricted' } },
    }
    const parts = [{ name: '@carlos-space/git-facts', describes: 'git' }]
    const repo = { aggregate: '@carlos-space/demo-facts', policy, parts, releasePlease: null }
    expect((await check(repo)).code).toBe(0)
    // Another aggregate name finds no unit, so the repository access (public) applies and the prefix is extra.
    const other = await check({ ...repo, aggregate: '@carlos-space/other-facts' })
    expect(codes(other)).toEqual(['facts-name', 'facts-name'])
  })

  test('an aggregate at the repository root is the release-please path ".", and an entry with no component is named by its directory', async () => {
    const units = { 'root-unit': { kind: 'package', stages: ['ga'], access: 'restricted' } }
    const policy = { ...pub, scope: '@carlos-space', units }
    const parts = [{ name: '@carlos-space/git-facts', describes: 'git' }]
    const root = await check({
      aggregate: '@carlos-space/demo-facts',
      policy,
      parts,
      aggregateDir: '.',
      releasePlease: { packages: { '.': { component: 'root-unit' } } },
    })
    expect([root.code, root.problems]).toEqual([0, []])
    const named = await check({
      aggregate: '@carlos-space/demo-facts',
      policy: { ...policy, units: { facts: units['root-unit'] } },
      parts,
      releasePlease: { packages: { facts: {} } },
    })
    expect([named.code, named.problems]).toEqual([0, []])
  })

  test('facts-name: a base name shared with the aggregate by a component with no publish target', async () => {
    const r = await check({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [{ name: 'demo-facts-part', describes: 'demo' }],
    })
    expect([r.code, codes(r)]).toEqual([1, ['facts-name']])
    expect(r.problems[0]?.message).toContain('no publish target')
  })

  test('a component that describes no version is named by its sub-path, and the root one has no name to go by', async () => {
    const root = { name: 'demo-facts.npm', describes: 'demo', publish: npm }
    const ok = await check({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [root, { name: 'sub1-facts', describes: '' }],
    })
    expect([ok.code, ok.problems, ok.stderr]).toEqual([0, [], expect.not.stringContaining('warning')])
    const bad = await check({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [root, { name: 'other-facts', describes: '' }],
    })
    expect(codes(bad)).toEqual(['facts-name'])
    expect(bad.problems[0]?.message).toContain('sub1-facts')
    const lone = await check({ aggregate: 'demo-facts', policy: pub, parts: [{ name: 'whatever', describes: '' }] })
    expect([lone.code, lone.stderr]).toEqual([0, expect.stringContaining('warning facts-name: whatever')])
  })
})

describe('facts-name: a unit name that already ends in -facts gets no second suffix', () => {
  const unit = (describes: string, publish?: { target: string; name: string }, name = 'x') =>
    ({ name, describes, publish }) as Part

  test('with the same base as the aggregate, it is the aggregate base plus the publish target', async () => {
    const part = (name: string) => ({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [unit('demo-facts', { target: 'npm', name: 'demo-facts' }, name)],
    })
    const ok = await check(part('demo-facts.npm'))
    expect([ok.code, ok.problems]).toEqual([0, []])
    const doubled = await check(part('demo-facts-facts'))
    expect([doubled.code, codes(doubled)]).toEqual([1, ['facts-name']])
    expect(doubled.problems[0]?.message).toContain('must be named demo-facts.npm')
    const plain = await check(part('demo-facts'))
    expect([plain.code, codes(plain)]).toEqual([1, ['facts-name']])
    expect(plain.problems[0]?.message).toContain('must be named demo-facts.npm')
  })

  test('the unit is read from a scoped publish name, the one describes key, or the sub-path', async () => {
    const scoped = await check({
      aggregate: '@carlos-space/demo-facts',
      policy: restricted,
      parts: [unit('whatever', { target: 'npm', name: '@carlos-space/demo-facts' }, '@carlos-space/demo-facts.npm')],
    })
    expect([scoped.code, scoped.problems]).toEqual([0, []])
    const key = await check({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [{ name: 'git-facts', describes: 'git-facts' }],
    })
    expect([key.code, key.problems]).toEqual([0, []])
    const subpath = await check({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [
        { name: 'demo-facts.npm', describes: 'demo', publish: npm },
        { name: 'other-facts', describes: '', subpath: 'other-facts' },
      ],
    })
    expect([subpath.code, subpath.problems]).toEqual([0, []])
  })

  test('with a base of its own, it keeps its name without a suffix', async () => {
    const ok = await check({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [
        { name: 'demo-facts.npm', describes: 'demo', publish: npm },
        { name: 'other-facts', describes: 'other', publish: { target: 'pypi', name: 'other-facts' } },
      ],
    })
    expect([ok.code, ok.problems]).toEqual([0, []])
    const doubled = await check({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [
        { name: 'demo-facts.npm', describes: 'demo', publish: npm },
        { name: 'other-facts-facts', describes: 'other', publish: { target: 'pypi', name: 'other-facts' } },
      ],
    })
    expect([doubled.code, codes(doubled)]).toEqual([1, ['facts-name']])
    expect(doubled.problems[0]?.message).toContain('must be named other-facts:')
  })

  test('a unit name without the suffix still gets one, as before', async () => {
    const ok = await check({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [{ name: 'demo-facts.npm', describes: 'demo', publish: npm }],
    })
    expect([ok.code, ok.problems]).toEqual([0, []])
    const wrong = await check({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [{ name: 'demo-facts', describes: 'demo', publish: npm }],
    })
    expect([wrong.code, codes(wrong)]).toEqual([1, ['facts-name']])
    expect(wrong.problems[0]?.message).toContain('must be named demo-facts.npm')
  })

  test('a unit that ends in -facts, shares the base and has no publish target is asked to be renamed', async () => {
    const r = await check({
      aggregate: 'demo-facts',
      policy: pub,
      parts: [{ name: 'demo-facts', describes: 'demo-facts' }],
    })
    expect([r.code, codes(r)]).toEqual([1, ['facts-name']])
    expect(r.problems[0]?.message).toContain('no publish target')
    expect(r.problems[0]?.message).toContain('Rename its unit')
  })
})

describe('facts-name: the unit of the aggregate writes hosts', () => {
  const product = { name: 'org', members: [] }
  const hosts = { github: 'public' }
  const unit = (extra: Record<string, unknown> = {}) => ({ kind: 'package', stages: ['ga'], ...extra })
  /** A public repository whose aggregate unit `x-facts` writes hosts. */
  const policy = (units: Record<string, unknown> = {}, agg: Record<string, unknown> = {}) => ({
    product,
    access: 'public',
    scope: '@org',
    units: { 'x-facts': unit({ hosts, ...agg }), ...units },
  })
  const git: Part = { name: '@org/git-facts', describes: 'git' }
  const repo = (aggregate: string, p: Record<string, unknown>, parts: Part[] = [git]): Repo => ({
    aggregate,
    unit: 'x-facts',
    policy: p,
    parts,
  })

  test('the aggregate carries @<scope>/, public or restricted hosts alike', async () => {
    for (const host of ['public', 'restricted']) {
      const r = await check(repo('@org/x-facts', policy({}, { hosts: { github: host } })))
      expect([r.code, r.problems]).toEqual([0, []])
    }
  })

  test('an aggregate without the scope and without publishName is reported with the expected name', async () => {
    const r = await check(repo('x-facts', policy()))
    expect([r.code, codes(r)]).toEqual([1, ['facts-name']])
    expect(r.problems[0]?.message).toContain('so the name is @org/x-facts')
  })

  test('publishName is the name of the aggregate, and every component still carries @<scope>/', async () => {
    const p = policy({}, { publishName: 'x-shared-facts' })
    const ok = await check(repo('x-shared-facts', p))
    expect([ok.code, ok.problems]).toEqual([0, []])
    const other = await check(repo('@org/x-facts', p))
    expect([other.code, codes(other)]).toEqual([1, ['facts-name']])
    expect(other.problems[0]?.message).toContain('publishName x-shared-facts')
    expect(other.problems[0]?.message).toContain('so the name is x-shared-facts')
    const bare = await check(repo('x-shared-facts', p, [{ name: 'git-facts', describes: 'git' }]))
    expect(codes(bare)).toEqual(['facts-name'])
    expect(bare.problems[0]?.message).toContain('must be named @org/git-facts')
  })

  test('the aggregate name ends in -facts, with a publishName too', async () => {
    const r = await check(repo('x-shared', policy({}, { publishName: 'x-shared' })))
    expect([r.code, codes(r)]).toEqual([1, ['facts-name']])
    expect(r.problems[0]?.message).toContain('must be named <name>-facts')
    const named = await check(repo('x-shared-facts', policy({}, { publishName: 'x-shared' })))
    expect(codes(named)).toEqual(['facts-name'])
    expect(named.problems[0]?.message).toContain('publishName x-shared of the unit x-facts must end in -facts')
  })

  /** A component of the unit `core`, published as `@org/<part>`, checked under the name `name`. */
  const core = (
    name: string,
    { part = 'core', coreUnit = { hosts } as Record<string, unknown>, scope = '@org' } = {},
  ) =>
    check(
      repo(`${scope}/x-facts`, { ...policy({ core: unit(coreUnit) }), scope }, [
        { name, describes: 'core', publish: { target: 'npm', name: `${scope}/${part}` } },
      ]),
    )

  test('the product prefix left out because the scope equals the product name is put back', async () => {
    const ok = await core('@org/org-core-facts')
    expect([ok.code, ok.problems]).toEqual([0, []])
    const short = await core('@org/core-facts')
    expect([short.code, codes(short)]).toEqual([1, ['facts-name']])
    expect(short.problems[0]?.message).toContain('must be named @org/org-core-facts')
    // A publish name that already ends in -facts gets no second suffix.
    const suffixed = await core('@org/org-core-facts', { part: 'core-facts' })
    expect([suffixed.code, suffixed.problems]).toEqual([0, []])
  })

  test('no prefix when the scope is not the product name', async () => {
    const r = await core('@else/core-facts', { scope: '@else' })
    expect([r.code, r.problems]).toEqual([0, []])
  })

  test('no prefix for a unit with naming own', async () => {
    const r = await core('@org/core-facts', { coreUnit: { hosts, naming: 'own' } })
    expect([r.code, r.problems]).toEqual([0, []])
  })

  test('no prefix for the part that is the product name', async () => {
    const r = await core('@org/org-facts', { part: 'org' })
    expect([r.code, r.problems]).toEqual([0, []])
  })

  test('no prefix for a part that already has it', async () => {
    const r = await core('@org/org-core-facts', { part: 'org-core' })
    expect([r.code, r.problems]).toEqual([0, []])
  })

  test('no prefix for a component whose unit writes no hosts, or is not in the policy', async () => {
    const without = await core('@org/core-facts', { coreUnit: {} })
    expect([without.code, without.problems]).toEqual([0, []])
    const unlisted = await check(
      repo('@org/x-facts', policy(), [
        { name: '@org/core-facts', describes: 'core', publish: { target: 'npm', name: '@org/core' } },
      ]),
    )
    expect([unlisted.code, unlisted.problems]).toEqual([0, []])
  })

  test('a base that is shared with the aggregate is suffixed with the publish target', async () => {
    const part = (name: string): Part => ({
      name,
      describes: 'x',
      publish: { target: 'npm', name: '@org/x' },
    })
    const ok = await check(repo('@org/x-facts', policy(), [part('@org/x-facts.npm')]))
    expect([ok.code, ok.problems]).toEqual([0, []])
    const bare = await check(repo('@org/x-facts', policy(), [part('@org/x-facts')]))
    expect(codes(bare)).toEqual(['facts-name'])
    expect(bare.problems[0]?.message).toContain('must be named @org/x-facts.npm')
  })

  test('no prefix when the publish name carries another scope', async () => {
    const r = await check(
      repo('@org/x-facts', policy({ core: unit({ hosts }) }), [
        { name: '@org/core-facts', describes: 'core', publish: { target: 'npm', name: '@else/core' } },
      ]),
    )
    expect([r.code, r.problems]).toEqual([0, []])
  })

  test('a unit named unlike the package is found by its publishName when release-please does not list the package', async () => {
    const units = { shared: unit({ hosts, publishName: 'x-shared-facts' }) }
    const p = { product, access: 'public', scope: '@org', units }
    const ok = await check({ ...repo('x-shared-facts', p), releasePlease: null })
    expect([ok.code, ok.problems]).toEqual([0, []])
    // Without hosts the unit is not found that way, as before.
    const plain = { ...p, units: { shared: unit({ publishName: 'x-shared-facts' }) } }
    const before = await check({ ...repo('x-shared-facts', plain), releasePlease: null })
    expect(before.problems[0]?.message).toContain('the access of the repository of x-shared-facts is public')
  })

  test('a component that describes several units takes the first one the policy has', async () => {
    const source = (keys: string[]) =>
      `export default { describes: { ${keys.map((k) => `'${k}': '1.0.0'`).join(', ')} }, publish: { target: 'npm', name: '@org/core' }, facts: [] }\n`
    const several = (name: string, keys: string[]) =>
      check(
        repo('@org/x-facts', policy({ core: unit({ hosts }), tool: unit({ hosts, naming: 'own' }) }), [
          { name, describes: 'core', source: source(keys) },
        ]),
      )
    const product = await several('@org/org-core-facts', ['unlisted', 'core', 'tool'])
    expect([product.code, product.problems]).toEqual([0, []])
    const own = await several('@org/core-facts', ['unlisted', 'tool', 'core'])
    expect([own.code, own.problems]).toEqual([0, []])
  })

  test('hosts without a top-level scope: policy-scope only, no name is checked', async () => {
    const { scope: _, ...noScope } = policy()
    const r = await check(repo('x-facts', noScope, [{ name: 'wrong', describes: 'git' }]))
    expect([r.code, codes(r)]).toEqual([1, ['policy-scope']])
    expect(r.problems[0]?.message).toContain('hosts')
  })

  test('hosts on another unit only: the names are the ones without hosts', async () => {
    const p = {
      product,
      access: 'public',
      scope: '@org',
      units: { core: unit({ hosts, publishName: 'ignored' }) },
    }
    const parts: Part[] = [{ name: 'core-facts', describes: 'core', publish: { target: 'npm', name: '@org/core' } }]
    const ok = await check(repo('x-facts', p, parts))
    expect([ok.code, ok.problems]).toEqual([0, []])
    const wrong = await check(repo('@org/x-facts', p, parts))
    expect(wrong.problems.map((x) => x.message)).toEqual([
      'the aggregate package is named @org/x-facts, but the access of the repository is public, so the name is x-facts',
    ])
    // The one new report for such a repository: hosts needs the scope.
    const { scope: _, ...noScope } = p
    const missing = await check(repo('x-facts', noScope, parts))
    expect(codes(missing)).toEqual(['policy-scope'])
  })

  test('publishName is not read when the aggregate unit writes no hosts', async () => {
    const r = await check(
      repo('x-facts', { product, access: 'public', units: { 'x-facts': unit({ publishName: 'other-facts' }) } }, [
        { name: 'git-facts', describes: 'git' },
      ]),
    )
    expect([r.code, r.problems]).toEqual([0, []])
  })
})
