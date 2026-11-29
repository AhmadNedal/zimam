import { afterEach, describe, expect, it, vi } from 'vitest'

import { readOwnBranches } from '@/lib/branches'
import { createGitHub, GitHubError, type GitHub, type QueryError } from '@/lib/github'
import type { Repo } from '@/types'

const NOW = Date.parse('2026-11-29T12:00:00Z')
const DAY = 86_400_000

const repo = (fullName: string, extra: Partial<Repo> = {}) =>
  ({ id: `R-${fullName}`, fullName, isArchived: false, pushedAt: '2026-11-29T10:00:00Z', ...extra }) as Repo

// A change to a branch in GitHub's record of a repository's activity, the latest first.
const change = (branch: string, type: string, at: string) => ({
  ref: `refs/heads/${branch}`,
  activity_type: type,
  timestamp: at,
  actor: { login: 'ali', avatar_url: 'ali.png' },
})

/**
 * Where each branch stands, by `repo branch`: how far ahead of its default branch, or that GitHub couldn't compare it,
 * how many pull requests it has, and its last commit's checks. One not named is gone. Each is at `c:` and its name.
 */
type Standing = { ahead: number | 'unknown'; pulls: number; checks?: string }

// GitHub with each repository's activity, by its name, and where each branch stands; what it was asked.
function gitHub(activity: Record<string, unknown[] | Error>, standing: Record<string, Standing>, fails?: QueryError) {
  const asked = { rest: [] as string[], pages: [] as (number | undefined)[], checked: [] as string[], queries: 0 }
  const gh = {
    restKept: async (path: string, pages?: number) => {
      asked.rest.push(path)
      asked.pages.push(pages)
      const name = /\/repos\/(.+)\/activity/.exec(path)![1]
      const found = activity[name]
      if (found instanceof Error) throw found
      return found ?? []
    },
    request: async (_query: string, variables: Record<string, string>) => {
      asked.queries++
      const data: Record<string, unknown> = {}
      const errors: QueryError[] = fails ? [fails] : []
      for (let at = 0; variables[`o${at}`]; at++) {
        const key = `${variables[`o${at}`]}/${variables[`n${at}`]} ${variables[`h${at}`]}`
        asked.checked.push(key)
        const found = standing[key]
        const compared = found && found.ahead !== 'unknown'
        if (found?.ahead === 'unknown') errors.push({ type: 'TIMEOUT', path: [`b${at}`, 'compare'], message: 'slow' })
        if (!found) errors.push({ type: 'NOT_FOUND', path: [`b${at}`, 'compare'], message: 'gone' })
        data[`b${at}`] = {
          defaultBranchRef: { compare: compared ? { aheadBy: found.ahead } : null },
          ref: found && {
            associatedPullRequests: { totalCount: found.pulls },
            target: {
              oid: `c:${variables[`h${at}`]}`,
              statusCheckRollup: found.checks ? { state: found.checks } : null,
            },
          },
        }
      }
      return { data, errors }
    },
  } as unknown as GitHub
  return { gh, asked }
}

afterEach(() => void vi.unstubAllGlobals())

const read = (gh: GitHub, repos = [repo('acme/web')], opened = new Set<string>()) =>
  readOwnBranches(gh, 'ali', repos, NOW, opened)

describe("the reader's own branches", () => {
  it('are those they pushed to that have commits of their own and no pull request, as list items', async () => {
    const { gh, asked } = gitHub(
      {
        'acme/web': [
          change('feat', 'push', '2026-11-29T09:00:00Z'),
          change('merged-away', 'push', '2026-11-29T08:00:00Z'),
          change('gone', 'push', '2026-11-28T09:00:00Z'),
          change('feat', 'branch_creation', '2026-11-27T08:00:00Z'),
          // Kept from an earlier read: the month has left it behind since.
          change('stale', 'push', '2026-10-29T11:00:00Z'),
        ],
      },
      { 'acme/web feat': { ahead: 2, pulls: 0, checks: 'FAILURE' }, 'acme/web merged-away': { ahead: 0, pulls: 0 } },
    )
    const found = await read(gh)
    // The whole month of the reader's changes, however many pages.
    expect(asked.rest).toEqual(['/repos/acme/web/activity?time_period=month&per_page=100&actor=ali'])
    expect(asked.pages).toEqual([Infinity])
    expect(asked.checked).toEqual(['acme/web feat', 'acme/web merged-away', 'acme/web gone'])
    expect(found.branches).toEqual([
      expect.objectContaining({
        kind: 'branch',
        branch: 'feat',
        head: 'c:feat',
        checks: 'failure',
        repoId: 'R-acme/web',
        title: 'feat',
        url: 'https://github.com/acme/web/compare/feat',
        state: 'open',
        author: { login: 'ali', avatarUrl: 'ali.png' },
        createdAt: '2026-11-27T08:00:00Z',
        updatedAt: '2026-11-29T09:00:00Z',
      }),
    ])
  })

  it('say which have a pull request, any, and leave those known to out of the next read', async () => {
    const { gh, asked } = gitHub(
      {
        'acme/web': [change('opened', 'push', '2026-11-29T09:00:00Z'), change('feat', 'push', '2026-11-29T08:00:00Z')],
      },
      { 'acme/web opened': { ahead: 3, pulls: 1 }, 'acme/web feat': { ahead: 1, pulls: 0 } },
    )
    const first = await read(gh)
    expect(first.branches.map((each) => each.title)).toEqual(['feat'])
    expect(first.opened).toHaveLength(1)
    asked.checked.length = 0
    const next = await read(gh, undefined, new Set(first.opened))
    expect(asked.checked).toEqual(['acme/web feat'])
    expect(next.branches.map((each) => each.title)).toEqual(['feat'])
  })

  it('keep a branch GitHub couldn’t compare, and fail at an error no branch’s', async () => {
    const pushed = { 'acme/web': [change('long', 'push', '2026-11-29T09:00:00Z')] }
    const { gh } = gitHub(pushed, { 'acme/web long': { ahead: 'unknown', pulls: 0 } })
    expect((await read(gh)).branches.map((each) => each.title)).toEqual(['long'])
    const failing = gitHub(pushed, { 'acme/web long': { ahead: 1, pulls: 0 } }, { message: 'Something went wrong' })
    await expect(read(failing.gh)).rejects.toThrow('Something went wrong')
  })

  it('leave out the merge queue’s branches, one deleted since its last push, and one the reader only merged into', async () => {
    const { gh, asked } = gitHub(
      {
        'acme/web': [
          change('staging', 'pr_merge', '2026-11-29T08:45:00Z'),
          change('gh-readonly-queue/main/pr-12-abc', 'push', '2026-11-29T08:30:00Z'),
          change('done', 'branch_deletion', '2026-11-29T08:00:00Z'),
          change('done', 'push', '2026-11-28T08:00:00Z'),
          change('again', 'push', '2026-11-29T07:00:00Z'),
          change('again', 'branch_deletion', '2026-11-28T07:00:00Z'),
          change('again', 'push', '2026-11-27T07:00:00Z'),
        ],
      },
      { 'acme/web again': { ahead: 1, pulls: 0 } },
    )
    const found = await read(gh)
    expect(asked.checked).toEqual(['acme/web again'])
    // Made again after a deletion, it starts where it was made again, not where the deleted one did.
    expect(found.branches).toEqual([
      expect.objectContaining({ title: 'again', createdAt: '2026-11-29T07:00:00Z', updatedAt: '2026-11-29T07:00:00Z' }),
    ])
  })

  it('ask about 25 branches a query', async () => {
    const names = Array.from({ length: 30 }, (_, n) => `b${n}`)
    const { gh, asked } = gitHub(
      { 'acme/web': names.map((name) => change(name, 'push', '2026-11-29T09:00:00Z')) },
      Object.fromEntries(names.map((name) => [`acme/web ${name}`, { ahead: 1, pulls: 0 }])),
    )
    expect((await read(gh)).branches).toHaveLength(30)
    expect(asked.queries).toBe(2)
  })

  it('fail when a repository can’t be read now, rather than leave its branches out', async () => {
    const { gh } = gitHub({ 'acme/web': new GitHubError('network', 'network') }, {})
    await expect(read(gh)).rejects.toThrow('network')
  })

  it('ask a few repositories at a time, and no more once GitHub asks to wait', async () => {
    const names = Array.from({ length: 8 }, (_, n) => `acme/r${n}`)
    const { gh, asked } = gitHub({ 'acme/r0': new GitHubError('Rate limited', 'rate', NOW + 300_000) }, {})
    await expect(
      read(
        gh,
        names.map((name) => repo(name)),
      ),
    ).rejects.toMatchObject({ kind: 'rate' })
    await new Promise((resolve) => setTimeout(resolve))
    expect(asked.rest.map((path) => path.split('?')[0])).toEqual(
      names.slice(0, 4).map((name) => `/repos/${name}/activity`),
    )
  })

  it('ask no next page of a repository still being read once GitHub asks to wait', async () => {
    let answerB!: (response: Response) => void
    const fetch = vi.fn<typeof globalThis.fetch>(async (url) => {
      if ((url as string).includes('/repos/acme/a/'))
        return new Response('', { status: 429, headers: { 'retry-after': '300' } })
      if ((url as string).includes('/repos/acme/b/')) return new Promise<Response>((resolve) => (answerB = resolve))
      return new Response('[]', { status: 200 })
    })
    vi.stubGlobal('fetch', fetch)
    await expect(read(createGitHub('t'), [repo('acme/a'), repo('acme/b')])).rejects.toMatchObject({ kind: 'rate' })
    const pushed = [change('feat', 'push', '2026-11-29T09:00:00Z')]
    answerB(
      new Response(JSON.stringify(pushed), {
        status: 200,
        headers: { link: '<https://api.github.com/repositories/2/activity?after=x>; rel="next"' },
      }),
    )
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('ask only repositories pushed to in the last month, not archived, and do without one that refuses', async () => {
    const { gh, asked } = gitHub(
      {
        'acme/web': new GitHubError('Forbidden', 'auth'),
        'acme/api': [change('feat', 'push', '2026-11-29T09:00:00Z')],
      },
      { 'acme/api feat': { ahead: 1, pulls: 0 } },
    )
    const repos = [
      repo('acme/web'),
      repo('acme/api'),
      repo('acme/old', { pushedAt: new Date(NOW - 40 * DAY).toISOString() }),
      repo('acme/shelf', { isArchived: true }),
      repo('acme/empty', { pushedAt: null }),
    ]
    const found = await read(gh, repos)
    expect(asked.rest.map((path) => path.split('?')[0])).toEqual([
      '/repos/acme/web/activity',
      '/repos/acme/api/activity',
    ])
    expect(found.branches.map((each) => each.repoId)).toEqual(['R-acme/api'])
  })
})
