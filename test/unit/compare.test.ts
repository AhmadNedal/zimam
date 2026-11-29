import { describe, expect, it } from 'vitest'

import { MissingBranch, readBranches, readComparison } from '@/lib/compare'
import type { GitHub } from '@/lib/github'

// GitHub answering one query with `data`, and what it was asked.
function answering(data: unknown, errors: { message: string }[] = []) {
  const asked: Record<string, unknown>[] = []
  const gh = {
    request: async (_query: string, variables: Record<string, unknown>) => {
      asked.push(variables)
      return { data, errors }
    },
  } as unknown as GitHub
  return { gh, asked }
}

const commit = (oid: string, checks: string | null = null) => ({
  oid,
  abbreviatedOid: oid.slice(0, 7),
  messageHeadline: `Commit ${oid}`,
  messageBody: '',
  committedDate: '2026-11-28T10:00:00Z',
  author: { name: 'Ali', avatarUrl: '', user: { login: 'ali' } },
  statusCheckRollup: checks && { state: checks },
  parents: { nodes: [{ oid: 'parent' }] },
})

const repository = (compare: unknown, pulls: unknown[] = []) => ({
  repository: { ref: { target: { oid: 'b1' }, compare }, pullRequests: { nodes: pulls } },
})

describe('two branches compared', () => {
  it('read where each is, how far apart, the commits on the head, and its checks', async () => {
    const { gh, asked } = answering(
      repository({
        behindBy: 5,
        status: 'DIVERGED',
        headTarget: { oid: 'h2', statusCheckRollup: { state: 'PENDING' } },
        commits: { totalCount: 2, nodes: [commit('h1'), commit('h2', 'PENDING')] },
      }),
    )
    const found = await readComparison(gh, { repo: 'acme/web', base: 'main', head: 'feat/x' })
    expect(asked[0]).toMatchObject({
      owner: 'acme',
      name: 'web',
      base: 'refs/heads/main',
      head: 'feat/x',
      headName: 'feat/x',
    })
    expect(found).toMatchObject({
      baseOid: 'b1',
      headOid: 'h2',
      behind: 5,
      standing: 'diverged',
      commitCount: 2,
      checks: 'pending',
      pull: null,
    })
    expect(found.commits.map((each) => each.oid)).toEqual(['h1', 'h2'])
  })

  it('take a fork head’s checks from its commit, which the comparison’s head leaves out', async () => {
    const { gh, asked } = answering(
      repository({
        behindBy: 0,
        status: 'AHEAD',
        headTarget: { oid: 'h1', statusCheckRollup: null },
        commits: { totalCount: 1, nodes: [commit('h1', 'FAILURE')] },
      }),
    )
    const found = await readComparison(gh, { repo: 'acme/web', base: 'main', head: 'ali:feat' })
    expect(asked[0]).toMatchObject({ head: 'ali:feat', headName: 'feat' })
    expect(found.checks).toBe('failure')
  })

  it('find the open pull request from the head, not one from another fork’s branch of the same name', async () => {
    const compare = {
      behindBy: 0,
      status: 'AHEAD',
      headTarget: { oid: 'h1' },
      commits: { totalCount: 1, nodes: [commit('h1')] },
    }
    const pulls = [
      { number: 7, headRepositoryOwner: { login: 'someone' } },
      { number: 9, headRepositoryOwner: { login: 'Acme' } },
    ]
    const own = await readComparison(answering(repository(compare, pulls)).gh, {
      repo: 'acme/web',
      base: 'main',
      head: 'feat',
    })
    expect(own.pull).toEqual({ repo: 'acme/web', number: 9 })
    const other = await readComparison(answering(repository(compare, pulls.slice(1))).gh, {
      repo: 'acme/web',
      base: 'main',
      head: 'someone:feat',
    })
    expect(other.pull).toBeNull()
  })

  it('say which branch isn’t there', async () => {
    const noBase = answering({ repository: { ref: null, pullRequests: { nodes: [] } } })
    await expect(readComparison(noBase.gh, { repo: 'acme/web', base: 'gone', head: 'feat' })).rejects.toEqual(
      new MissingBranch('gone'),
    )
    const noHead = answering(repository(null), [{ message: "Could not resolve head ref 'feat'." }])
    const error = await readComparison(noHead.gh, { repo: 'acme/web', base: 'main', head: 'feat' }).catch((e) => e)
    expect(error).toBeInstanceOf(MissingBranch)
    expect(error.branch).toBe('feat')
  })
})

// GitHub answering for the branches by name, and its record of the repository's activity, the latest first.
function branchesOf(named: { name: string; at?: string }[], activity: unknown[] | Error, total = named.length) {
  const asked: { query?: Record<string, unknown>; rest?: string } = {}
  const gh = {
    request: async (_query: string, variables: Record<string, unknown>) => {
      asked.query = variables
      const nodes = named.map(({ name, at }) => ({
        name,
        target: at ? { committedDate: at, author: { name: 'Ali', avatarUrl: 'a.png', user: { login: 'ali' } } } : {},
      }))
      return {
        data: { repository: { defaultBranchRef: { name: 'main' }, refs: { totalCount: total, nodes } } },
        errors: [],
      }
    },
    rest: async (path: string) => {
      asked.rest = path
      if (activity instanceof Error) throw activity
      return activity
    },
  } as unknown as GitHub
  return { gh, asked }
}

// A change to a branch in GitHub's record of a repository's activity.
const change = (ref: string, type: string, at: string, login = 'sara') => ({
  ref: `refs/heads/${ref}`,
  activity_type: type,
  timestamp: at,
  actor: { login, avatar_url: `${login}.png` },
})

describe('a repository’s branches', () => {
  it('come pushed last first, then by their last commit, each once', async () => {
    const { gh, asked } = branchesOf(
      [
        { name: 'a-old', at: '2026-10-01T00:00:00Z' },
        { name: 'b-newer', at: '2026-11-01T00:00:00Z' },
        { name: 'feat', at: '2026-11-20T00:00:00Z' },
        { name: 'main', at: '2026-11-28T00:00:00Z' },
      ],
      [
        change('feat', 'push', '2026-11-29T10:00:00Z'),
        change('main', 'pr_merge', '2026-11-29T09:00:00Z', 'ali'),
        change('feat', 'branch_creation', '2026-11-28T09:00:00Z'),
      ],
    )
    const found = await readBranches(gh, 'acme/web')
    expect(asked.rest).toBe('/repos/acme/web/activity?time_period=month&per_page=100')
    expect(found.defaultBranch).toBe('main')
    expect(found.branches.map((each) => each.name)).toEqual(['feat', 'main', 'b-newer', 'a-old'])
    expect(found.branches[0]).toEqual({
      name: 'feat',
      at: '2026-11-29T10:00:00Z',
      author: { login: 'sara', name: 'sara', avatarUrl: 'sara.png' },
    })
  })

  it('leave out a branch deleted since its pushes, and one gone from a list that has every branch', async () => {
    const { gh } = branchesOf(
      [{ name: 'main', at: '2026-11-28T00:00:00Z' }],
      [
        change('gone', 'branch_deletion', '2026-11-29T10:00:00Z'),
        change('gone', 'push', '2026-11-29T09:00:00Z'),
        change('also-gone', 'push', '2026-11-29T08:00:00Z'),
      ],
    )
    expect((await readBranches(gh, 'acme/web')).branches.map((each) => each.name)).toEqual(['main'])
    // Past the first 100 by name, a branch pushed to may be one the list doesn't reach.
    const many = branchesOf(
      [{ name: 'main', at: '2026-11-28T00:00:00Z' }],
      [change('feat', 'push', '2026-11-29T09:00:00Z')],
      140,
    )
    expect((await readBranches(many.gh, 'acme/web')).branches.map((each) => each.name)).toEqual(['feat', 'main'])
  })

  it('list by name and last commit alone when GitHub keeps its activity from the token', async () => {
    const { gh } = branchesOf([{ name: 'feat', at: '2026-11-20T00:00:00Z' }, { name: 'odd' }], new Error('Forbidden'))
    const found = await readBranches(gh, 'acme/web')
    expect(found.branches).toEqual([
      { name: 'feat', at: '2026-11-20T00:00:00Z', author: { login: 'ali', name: 'Ali', avatarUrl: 'a.png' } },
      // A branch on a tag that isn't a commit's has no time.
      { name: 'odd', at: '', author: { login: null, name: '', avatarUrl: '' } },
    ])
  })

  it('find those whose names hold a word, by name alone', async () => {
    const { gh, asked } = branchesOf([{ name: 'release/1.9', at: '2026-11-20T00:00:00Z' }], [], 6000)
    const found = await readBranches(gh, 'acme/web', 'release')
    expect(asked.query).toMatchObject({ owner: 'acme', name: 'web', query: 'release' })
    expect(asked.rest).toBeUndefined()
    expect(found.total).toBe(6000)
  })
})
