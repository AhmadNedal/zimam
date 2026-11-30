import { flushPromises } from '@vue/test-utils'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Changes, Listing } from '@/lib/changes'
import type { GitHub } from '@/lib/github'
import type { Pull } from '@/lib/pull'
import { countAs, leftOut, ranked, showOnly } from '@/stores/areas'
import { client, items, repos } from '@/stores/data'
import { areasState, listedFiles, onlyAreas, refreshPull, shownFiles, widenFor } from '@/stores/pull'
import { settings } from '@/stores/settings'
import { openPull, pullScope } from '@/stores/view'
import type { Repo } from '@/types'

// GitHub as the page reads it: the pull request, what it changed, and the folders around its files.
const github = vi.hoisted(() => ({
  heads: ['h1'] as string[],
  pullReads: 0,
  changes: new Map<string, Changes>(),
  // Folders by `commit:folder/`, manifests by `commit:path`, and every listing asked for.
  listings: new Map<string, Listing>(),
  manifests: new Map<string, string>(),
  listed: [] as string[],
  listingsFail: false,
  // A read of listings held until let go.
  hold: null as Promise<void> | null,
}))
vi.mock('@/lib/pull', async (original) => ({
  ...(await original<typeof import('@/lib/pull')>()),
  readPull: async (_gh: unknown, _ref: unknown, onHeads?: (heads: Pull) => void) => {
    const next = pullAt(github.heads[Math.min(github.pullReads++, github.heads.length - 1)])
    onHeads?.(next)
    return next
  },
}))
vi.mock('@/lib/changes', async (original) => ({
  ...(await original<typeof import('@/lib/changes')>()),
  readChanges: async (_gh: unknown, heads: { headOid: string }) => ({
    changes: github.changes.get(heads.headOid)!,
    attributes: null,
  }),
  readTexts: async (_gh: unknown, _repo: string, at: string[]) =>
    at.map((each) => ({ content: { text: github.manifests.get(each) ?? 'a\n' }, version: 'v' })),
  readVersions: async () => [],
  readListings: async (_gh: unknown, _repo: string, at: string[]) => {
    github.listed.push(...at)
    await github.hold
    if (github.listingsFail) throw new Error('network')
    return new Map(at.map((each) => [each, github.listings.get(each) ?? null]))
  },
}))
vi.mock('@/lib/checks', async (original) => ({
  ...(await original<typeof import('@/lib/checks')>()),
  readCheckRuns: async () => ({ total: 0, runs: [] }),
}))

const REF = { repo: 'acme/web', number: 1 }

function pullAt(head: string): Pull {
  return {
    id: 'P1',
    ref: REF,
    url: '',
    title: 'A thing',
    state: 'open',
    post: { id: 'post', url: '', author: null, role: null, createdAt: '', edited: false, html: '', hidden: null },
    mergedBy: null,
    mergedAt: null,
    updatedAt: '2026-11-30T10:00:00Z',
    base: 'main',
    head: 'thing',
    headOwner: 'acme',
    cross: false,
    baseOid: 'base',
    headOid: head,
    additions: 1,
    deletions: 0,
    changedFiles: 1,
    review: 'optional',
    merge: 'clean',
    behind: false,
    checks: null,
    labels: [],
    assignees: [],
    requested: [],
    verdicts: [],
    commits: [],
    commitCount: 1,
    files: [],
    entries: [],
    threads: [],
    cut: false,
    stack: null,
  }
}

const file = (path: string, additions = 1) => ({
  path,
  oldPath: null,
  status: 'added' as const,
  additions,
  deletions: 0,
  blob: path,
})

// A Nuxt app: its server's files are the backend, its pages the frontend.
const FILES = [
  file('server/api/books.ts', 10),
  file('server/api/authors.ts', 5),
  file('app/pages/index.vue', 30),
  file('test/books.test.ts', 4),
  file('pnpm-lock.yaml', 900),
]

async function opened() {
  github.pullReads = 0
  github.listed = []
  openPull.value = { ...REF }
  await flushPromises()
}

// A promise and the way to settle it, for a read held until a test lets it go.
function held() {
  const gate: { open?: () => void } = {}
  const promise = new Promise<void>((resolve) => (gate.open = resolve))
  return { promise, open: () => gate.open?.() }
}

const areasOf = () => listedFiles.value.map((each) => `${each.path}:${each.place?.area ?? '-'}`)

beforeEach(() => {
  repos.value = new Map([['R1', { id: 'R1', fullName: REF.repo } as Repo]])
  items.value = new Map()
  settings.areas = []
  settings.generated = []
  openPull.value = null
  pullScope.value = null
  client.value = {} as GitHub
  github.heads = ['h1']
  github.listingsFail = false
  github.hold = null
  github.changes = new Map([['h1', { mergeBase: 'base', files: FILES, capped: false }]])
  github.listings = new Map([
    ['h1:', { files: ['nuxt.config.ts', 'package.json'], folders: ['app', 'server', 'test'] }],
    ['h1:server/', { files: [], folders: ['api'] }],
  ])
  github.manifests = new Map([['h1:package.json', JSON.stringify({ dependencies: { nuxt: '4' } })]])
})
afterAll(() => {
  openPull.value = null
})

describe('the areas of a pull request’s files', () => {
  it('come once the folders around them are read, by the project there', async () => {
    await opened()
    expect(areasState.value).toBe('ready')
    expect(areasOf()).toEqual([
      'app/pages/index.vue:frontend',
      'server/api/authors.ts:backend',
      'server/api/books.ts:backend',
      'test/books.test.ts:tests',
      'pnpm-lock.yaml:-',
    ])
    // Each folder is read once, at the head.
    expect(github.listed.toSorted()).toEqual([
      'h1:',
      'h1:app/',
      'h1:app/pages/',
      'h1:server/',
      'h1:server/api/',
      'h1:test/',
    ])
    // Largest first, without the generated lockfile.
    expect(ranked.value.map((share) => [share.area, share.lines, share.files.length])).toEqual([
      ['frontend', 30, 1],
      ['backend', 15, 2],
      ['tests', 4, 1],
    ])
    expect(leftOut.value.map((each) => each.path)).toEqual(['pnpm-lock.yaml'])
  })

  it('go by the paths alone when the folders can’t be read, and a refresh reads them again', async () => {
    github.listingsFail = true
    await opened()
    expect(areasState.value).toBe('paths')
    // Without the project, a Vue file is still the frontend's, and the server's folder says it's the backend.
    expect(areasOf().slice(0, 3)).toEqual([
      'app/pages/index.vue:frontend',
      'server/api/authors.ts:backend',
      'server/api/books.ts:backend',
    ])
    github.listingsFail = false
    github.listed = []
    await refreshPull()
    await flushPromises()
    expect(areasState.value).toBe('ready')
    expect(github.listed).toContain('h1:')
  })

  it('are read again at a push’s head, keeping the areas they had till then, and not on a refresh without one', async () => {
    github.heads = ['h1', 'h1', 'h2']
    github.changes.set('h2', { mergeBase: 'base', files: [...FILES, file('docs/guide.md')], capped: false })
    github.listings.set('h2:', github.listings.get('h1:')!)
    github.manifests.set('h2:package.json', github.manifests.get('h1:package.json')!)
    await opened()
    github.listed = []
    await refreshPull()
    await flushPromises()
    expect(github.listed).toEqual([])
    const gate = held()
    github.hold = gate.promise
    await refreshPull()
    await flushPromises()
    expect(areasOf()).toContain('server/api/books.ts:backend')
    // A file the push brings goes by the folders read till then.
    expect(areasOf()).toContain('docs/guide.md:docs')
    gate.open()
    await flushPromises()
    expect(github.listed.toSorted()).toEqual([
      'h2:',
      'h2:app/',
      'h2:app/pages/',
      'h2:docs/',
      'h2:server/',
      'h2:server/api/',
      'h2:test/',
    ])
    expect(areasOf()).toContain('docs/guide.md:docs')
  })
})

describe('narrowing the files to an area', () => {
  it('shows only its files, and all of them again when it’s picked again', async () => {
    await opened()
    showOnly('backend')
    expect(shownFiles.value.map((each) => each.path)).toEqual(['server/api/authors.ts', 'server/api/books.ts'])
    showOnly('backend')
    expect(onlyAreas.value).toBeNull()
    expect(shownFiles.value).toHaveLength(4)
  })

  it('shows every area again for a file asked for outside it', async () => {
    await opened()
    showOnly('backend')
    widenFor('server/api/books.ts')
    expect(onlyAreas.value).not.toBeNull()
    widenFor('app/pages/index.vue')
    expect(onlyAreas.value).toBeNull()
  })

  it('starts afresh with each pull request', async () => {
    await opened()
    showOnly('tests')
    openPull.value = null
    await flushPromises()
    await opened()
    expect(onlyAreas.value).toBeNull()
  })
})

describe('counting files as another area', () => {
  it('sets a rule for the file’s folder in its repository, which Undo takes back', async () => {
    await opened()
    const undo = countAs('server/api/books.ts', 'frontend')
    expect(settings.areas).toEqual([{ repo: 'acme/web', pattern: 'server/api/**', area: 'frontend' }])
    await flushPromises()
    expect(areasOf().slice(0, 3)).toEqual([
      'app/pages/index.vue:frontend',
      'server/api/authors.ts:frontend',
      'server/api/books.ts:frontend',
    ])
    expect(listedFiles.value[1].place?.why).toEqual({ by: 'rule', pattern: 'server/api/**' })
    undo()
    await flushPromises()
    expect(areasOf()[1]).toBe('server/api/authors.ts:backend')
  })

  it('replaces a rule for the same files, and keeps a file at the root to itself', async () => {
    await opened()
    countAs('server/api/books.ts', 'frontend')
    countAs('server/api/books.ts', 'code')
    countAs('README.md', 'config')
    expect(settings.areas.map((rule) => [rule.pattern, rule.area])).toEqual([
      ['server/api/**', 'code'],
      ['/README.md', 'config'],
    ])
  })

  it('shows every area again once the area narrowed to has no files left', async () => {
    await opened()
    showOnly('tests')
    countAs('test/books.test.ts', 'backend')
    await flushPromises()
    expect(onlyAreas.value).toBeNull()
  })
})
