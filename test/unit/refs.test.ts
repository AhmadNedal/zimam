import { describe, expect, it } from 'vitest'

import {
  blobUrl,
  changedFileUrl,
  compareKey,
  comparePath,
  compareQuery,
  compareUrl,
  formatRef,
  newPullUrl,
  parseCompareLink,
  parseComparePath,
  parseCompareQuery,
  parsePullPath,
  parseRef,
  pullPath,
  sameRef,
  splitHead,
} from '@/lib/refs'

describe('issue references', () => {
  it('reads and writes them the way GitHub writes them', () => {
    expect(parseRef('nuxt/nuxt#33041')).toEqual({ repo: 'nuxt/nuxt', number: 33041 })
    expect(parseRef('a-b/c.d_e#1')).toEqual({ repo: 'a-b/c.d_e', number: 1 })
    expect(formatRef({ repo: 'nuxt/nuxt', number: 33041 })).toBe('nuxt/nuxt#33041')
  })

  it('refuses anything else', () => {
    for (const text of ['', 'nuxt#1', 'nuxt/nuxt', 'nuxt/nuxt#', 'nuxt/nuxt#0', 'nuxt/nuxt#01', 'a/b/c#1', 'a b/c#1']) {
      expect(parseRef(text)).toBeNull()
    }
    expect(parseRef('nuxt/nuxt#1234567890')).toBeNull()
    expect(parseRef(null)).toBeNull()
  })

  it("ignores the case of a repository's name, as GitHub does", () => {
    expect(sameRef({ repo: 'Nuxt/Nuxt', number: 1 }, { repo: 'nuxt/nuxt', number: 1 })).toBe(true)
    expect(sameRef({ repo: 'nuxt/nuxt', number: 1 }, { repo: 'nuxt/nuxt', number: 2 })).toBe(false)
    expect(sameRef(null, { repo: 'nuxt/nuxt', number: 1 })).toBe(false)
  })
})

describe('pull request pages', () => {
  const ref = { repo: 'nuxt/nuxt', number: 36177 }
  const sha = '174dbb0a51ced4987800dc9a5ac39fd07396a951'

  it('read GitHub’s addresses: the part, and the commits the diff shows', () => {
    expect(parsePullPath('/nuxt/nuxt/pull/36177')).toEqual({ ref, part: 'conversation', run: null })
    expect(parsePullPath('/nuxt/nuxt/pull/36177/checks/')).toEqual({ ref, part: 'checks', run: null })
    expect(parsePullPath('/nuxt/nuxt/pull/36177/stack')).toEqual({ ref, part: 'stack', run: null })
    expect(parsePullPath(`/nuxt/nuxt/pull/36177/commits/${sha}`)?.run).toEqual({ before: null, last: sha })
    expect(parsePullPath('/nuxt/nuxt/pull/36177/files/41e4c13..174dbb0')?.run).toEqual({
      before: '41e4c13',
      last: '174dbb0',
    })
  })

  it('refuse other paths, and drop commits beside a part that has none', () => {
    for (const path of ['/nuxt/nuxt', '/nuxt/nuxt/pull/0', '/nuxt/nuxt/pull/1/talk', '/nuxt/nuxt/issues/1'])
      expect(parsePullPath(path)).toBeNull()
    expect(parsePullPath(`/nuxt/nuxt/pull/1/checks/${sha}`)?.run).toBeNull()
  })

  it('write back what they read', () => {
    for (const path of [
      '/nuxt/nuxt/pull/36177',
      '/nuxt/nuxt/pull/36177/files',
      '/nuxt/nuxt/pull/36177/stack',
      `/nuxt/nuxt/pull/36177/commits/${sha}`,
      '/nuxt/nuxt/pull/36177/files/41e4c13..174dbb0',
    ])
      expect(pullPath(parsePullPath(path)!)).toBe(path)
  })

  it('leave the commits out beside a part that doesn’t name them', () => {
    expect(pullPath({ ref, part: 'conversation', run: { before: null, last: sha } })).toBe('/nuxt/nuxt/pull/36177')
  })
})

describe('files on GitHub', () => {
  it('keeps every part of a path a name, whatever it holds', () => {
    const url = new URL(blobUrl('acme/web', 'abc', 'src/a#b.ts'))
    expect(url.hash).toBe('')
    expect(decodeURIComponent(url.pathname)).toBe('/acme/web/blob/abc/src/a#b.ts')
    expect(new URL(blobUrl('acme/web', 'abc', 'docs/why?.md')).search).toBe('')
    expect(blobUrl('acme/web', 'abc', 'docs/100%25 done.md')).toBe(
      'https://github.com/acme/web/blob/abc/docs/100%2525%20done.md',
    )
    expect(blobUrl('acme/web', 'abc', 'src/app.ts')).toBe('https://github.com/acme/web/blob/abc/src/app.ts')
  })

  it('shows a removed file where it still is, before the change', () => {
    const file = { path: 'old.ts', oldPath: null, at: 'head', base: 'base' }
    expect(changedFileUrl('acme/web', { ...file, status: 'removed' })).toBe(
      'https://github.com/acme/web/blob/base/old.ts',
    )
    expect(changedFileUrl('acme/web', { ...file, status: 'modified' })).toBe(
      'https://github.com/acme/web/blob/head/old.ts',
    )
    expect(changedFileUrl('acme/web', { ...file, path: 'new.ts', oldPath: 'old.ts', status: 'renamed' })).toBe(
      'https://github.com/acme/web/blob/head/new.ts',
    )
  })
})

describe('compare pages', () => {
  it('name their part and their commits after the path, as a pull request’s path does, the files by default', () => {
    const one = { before: null, last: 'abc1234' }
    const run = { before: 'abc1234', last: 'def5678' }
    expect(compareQuery('commits', one)).toBe('part=commits&commits=abc1234')
    expect(compareQuery('files', run)).toBe('commits=abc1234..def5678')
    expect(compareQuery('files', null)).toBe('')
    // Beside a part that doesn't name them, the commits stay out.
    expect(compareQuery('checks', run)).toBe('part=checks')
    for (const [part, shown] of [
      ['commits', one],
      ['files', run],
      ['files', null],
      ['areas', null],
    ] as const)
      expect(parseCompareQuery(`?w=ws1&${compareQuery(part, shown)}`)).toEqual({ part, run: shown })
  })

  it('read a part they don’t know as the files, and commits not named right as all the changes', () => {
    expect(parseCompareQuery('?part=wiki&commits=abc1234')).toEqual({
      part: 'files',
      run: { before: null, last: 'abc1234' },
    })
    expect(parseCompareQuery('?part=commits&commits=main')).toEqual({ part: 'commits', run: null })
    expect(parseCompareQuery('?part=checks&commits=abc1234')).toEqual({ part: 'checks', run: null })
  })

  it('read GitHub’s addresses: the base, then the head, which can have slashes and be a fork’s', () => {
    expect(parseComparePath('/nuxt/nuxt/compare')).toEqual({ repo: 'nuxt/nuxt', base: null, head: null })
    expect(parseComparePath('/nuxt/nuxt/compare/feat/router')).toEqual({
      repo: 'nuxt/nuxt',
      base: null,
      head: 'feat/router',
    })
    expect(parseComparePath('/nuxt/nuxt/compare/main...feat/router/')).toEqual({
      repo: 'nuxt/nuxt',
      base: 'main',
      head: 'feat/router',
    })
    expect(parseComparePath('/nuxt/nuxt/compare/main...onmax:docs/glossary')?.head).toBe('onmax:docs/glossary')
    expect(parseComparePath('/acme/web/compare/main...fix%23hash%20me')?.head).toBe('fix#hash me')
  })

  it('refuse two-dot comparisons, empty names, and names an address can’t hold', () => {
    for (const path of [
      '/a/b/compare/main..feat',
      '/a/b/compare/...feat',
      '/a/b/compare/main...',
      '/a/b/compare/%E0%A4',
    ])
      expect(parseComparePath(path)).toBeNull()
  })

  it('write back what they read, escaping only what an address can’t hold', () => {
    for (const path of [
      '/nuxt/nuxt/compare',
      '/nuxt/nuxt/compare/feat/router',
      '/nuxt/nuxt/compare/main...onmax:docs/glossary',
    ])
      expect(comparePath(parseComparePath(path)!)).toBe(path)
    expect(comparePath({ repo: 'acme/web', base: 'main', head: 'fix#hash me' })).toBe(
      '/acme/web/compare/main...fix%23hash%20me',
    )
    // A base alone isn't GitHub's to write: the head comes first.
    expect(comparePath({ repo: 'acme/web', base: 'main', head: null })).toBe('/acme/web/compare')
  })

  it('come from a pasted link, GitHub’s or Zimam’s, and from no other site', () => {
    const named = { repo: 'nuxt/nuxt', base: 'main', head: 'feat/router' }
    expect(parseCompareLink(' https://github.com/nuxt/nuxt/compare/main...feat/router?expand=1 ')).toEqual(named)
    expect(parseCompareLink(`${location.origin}/nuxt/nuxt/compare/main...feat/router?w=ws1`)).toEqual(named)
    expect(parseCompareLink('https://gitlab.com/nuxt/nuxt/compare/main...feat/router')).toBeNull()
    expect(parseCompareLink('https://github.com/nuxt/nuxt/pull/1')).toBeNull()
    expect(parseCompareLink('main...feat')).toBeNull()
  })

  it('link to GitHub’s compare page, and its form for a new pull request', () => {
    const ref = { repo: 'nuxt/nuxt', base: 'main', head: 'onmax:docs/glossary' }
    expect(compareUrl(ref)).toBe('https://github.com/nuxt/nuxt/compare/main...onmax:docs/glossary')
    expect(newPullUrl(ref)).toBe('https://github.com/nuxt/nuxt/compare/main...onmax:docs/glossary?expand=1')
  })

  it('name a head with the repository’s own owner as its own branch', () => {
    expect(parseComparePath('/nuxt/nuxt/compare/main...NUXT:feat')?.head).toBe('feat')
    expect(parseCompareLink('https://github.com/nuxt/nuxt/compare/main...nuxt:feat')?.head).toBe('feat')
  })

  it('tell comparisons apart by their branches’ case, not their names’ or owners’', () => {
    const key = compareKey({ repo: 'Nuxt/Nuxt', base: 'main', head: 'Feat' })
    expect(compareKey({ repo: 'nuxt/nuxt', base: 'main', head: 'Feat' })).toBe(key)
    expect(compareKey({ repo: 'nuxt/nuxt', base: 'main', head: 'feat' })).not.toBe(key)
    expect(compareKey({ repo: 'nuxt/nuxt', base: 'main', head: 'OnMax:Feat' })).toBe(
      'nuxt/nuxt/compare/main...onmax:Feat',
    )
    expect(splitHead('nuxt/nuxt', 'onmax:docs/glossary')).toEqual({ owner: 'onmax', branch: 'docs/glossary' })
  })
})
