import { describe, expect, it } from 'vitest'

import { readOwnBranches } from '@/lib/branches'
import { GitHubError, type GitHub } from '@/lib/github'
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
 * Where each branch stands, by `repo branch`: how far ahead of its default branch, and how many pull requests it has.
 * One not named is gone.
 */
type Standing = { ahead: number; pulls: number }

// GitHub with each repository's activity, by its name, and where each branch stands; what it was asked.
function gitHub(activity: Record<string, unknown[] | Error>, standing: Record<string, Standing>, main = 'main') {
  const asked = { rest: [] as string[], checked: [] as string[], queries: 0 }
  const gh = {
    restKept: async (path: string) => {
      asked.rest.push(path)
      const name = /\/repos\/(.+)\/activity/.exec(path)![1]
      const found = activity[name]
      if (found instanceof Error) throw found
      return found ?? []
    },
    request: async (_query: string, variables: Record<string, string>) => {
      asked.queries++
      const data: Record<string, unknown> = {}
      for (let at = 0; variables[`o${at}`]; at++) {
        const key = `${variables[`o${at}`]}/${variables[`n${at}`]} ${variables[`h${at}`]}`
        asked.checked.push(key)
        const found = standing[key]
        data[`b${at}`] = {
          defaultBranchRef: { name: main, compare: found ? { aheadBy: found.ahead } : null },
          ref: found ? { associatedPullRequests: { totalCount: found.pulls } } : null,
        }
      }
      return { data, errors: [] }
    },
  } as unknown as GitHub
  return { gh, asked }
}

describe("the reader's own branches", () => {
  it('are those they pushed to that have commits of their own and no pull request, as list items', async () => {
    const { gh, asked } = gitHub(
      {
        'acme/web': [
          change('feat', 'push', '2026-11-29T09:00:00Z'),
          change('merged-away', 'push', '2026-11-29T08:00:00Z'),
          change('opened', 'push', '2026-11-28T08:00:00Z'),
          change('feat', 'branch_creation', '2026-11-27T08:00:00Z'),
        ],
      },
      {
        'acme/web feat': { ahead: 2, pulls: 0 },
        'acme/web merged-away': { ahead: 0, pulls: 0 },
        'acme/web opened': { ahead: 3, pulls: 1 },
      },
    )
    const found = await readOwnBranches(gh, 'ali', [repo('acme/web')], NOW)
    expect(asked.rest).toEqual(['/repos/acme/web/activity?time_period=month&per_page=100&actor=ali'])
    expect(found).toEqual([
      expect.objectContaining({
        kind: 'branch',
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

  it('leave out the default branch, the merge queue’s, and one deleted since its last push', async () => {
    const { gh, asked } = gitHub(
      {
        'acme/web': [
          change('main', 'pr_merge', '2026-11-29T09:00:00Z'),
          change('gh-readonly-queue/main/pr-12-abc', 'push', '2026-11-29T08:30:00Z'),
          change('done', 'branch_deletion', '2026-11-29T08:00:00Z'),
          change('done', 'push', '2026-11-28T08:00:00Z'),
          change('again', 'push', '2026-11-29T07:00:00Z'),
          change('again', 'branch_deletion', '2026-11-28T07:00:00Z'),
        ],
      },
      { 'acme/web main': { ahead: 0, pulls: 0 }, 'acme/web again': { ahead: 1, pulls: 0 } },
    )
    const found = await readOwnBranches(gh, 'ali', [repo('acme/web')], NOW)
    expect(asked.checked).toEqual(['acme/web main', 'acme/web again'])
    // Made again after a deletion, it starts where it was made again, not where the deleted one did.
    expect(found).toEqual([
      expect.objectContaining({ title: 'again', createdAt: '2026-11-29T07:00:00Z', updatedAt: '2026-11-29T07:00:00Z' }),
    ])
  })

  it('ask about 25 branches a query', async () => {
    const names = Array.from({ length: 30 }, (_, n) => `b${n}`)
    const { gh, asked } = gitHub(
      { 'acme/web': names.map((name) => change(name, 'push', '2026-11-29T09:00:00Z')) },
      Object.fromEntries(names.map((name) => [`acme/web ${name}`, { ahead: 1, pulls: 0 }])),
    )
    const found = await readOwnBranches(gh, 'ali', [repo('acme/web')], NOW)
    expect(found).toHaveLength(30)
    expect(asked.queries).toBe(2)
  })

  it('fail when a repository can’t be read now, rather than leave its branches out', async () => {
    const { gh } = gitHub({ 'acme/web': new GitHubError('network', 'network') }, {})
    await expect(readOwnBranches(gh, 'ali', [repo('acme/web')], NOW)).rejects.toThrow('network')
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
    const found = await readOwnBranches(gh, 'ali', repos, NOW)
    expect(asked.rest.map((path) => path.split('?')[0])).toEqual([
      '/repos/acme/web/activity',
      '/repos/acme/api/activity',
    ])
    expect(found.map((each) => each.repoId)).toEqual(['R-acme/api'])
  })
})
