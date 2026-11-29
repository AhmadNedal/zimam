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
        aheadBy: 2,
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
      ahead: 2,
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
        aheadBy: 1,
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
      aheadBy: 1,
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

describe('a repository’s branches', () => {
  it('read the default branch, and each branch with its last commit’s time and author', async () => {
    const { gh, asked } = answering({
      repository: {
        defaultBranchRef: { name: 'main' },
        refs: {
          totalCount: 140,
          nodes: [
            {
              name: 'feat',
              target: {
                committedDate: '2026-11-28T10:00:00Z',
                author: { name: 'Ali', avatarUrl: 'a.png', user: { login: 'ali' } },
              },
            },
            // A branch on a tag that isn't a commit's has no time.
            { name: 'odd', target: {} },
          ],
        },
      },
    })
    const found = await readBranches(gh, 'acme/web', 'fe')
    expect(asked[0]).toMatchObject({ owner: 'acme', name: 'web', query: 'fe' })
    expect(found).toEqual({
      defaultBranch: 'main',
      total: 140,
      branches: [
        { name: 'feat', at: '2026-11-28T10:00:00Z', author: { login: 'ali', name: 'Ali', avatarUrl: 'a.png' } },
        { name: 'odd', at: '', author: { login: null, name: '', avatarUrl: '' } },
      ],
    })
  })
})
