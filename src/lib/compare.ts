// Two branches compared, as a pull request from one into the other would show them before there's one: where each is,
// how far apart, the commits on the head, and an open pull request between them, once there's one.
import type { Checks } from '@/types'

import { LISTED_COMMIT, toCommit, type Commit } from './commits'
import type { GitHub } from './github'
import { toChecks } from './queries'
import { splitHead, type CompareRef, type IssueRef } from './refs'

/** How the head stands to the base: ahead of it, behind it, both, or at the same commit. */
export type Standing = 'ahead' | 'behind' | 'diverged' | 'identical'

export interface Comparison {
  ref: CompareRef
  baseOid: string
  headOid: string
  /** The commits on the head and not on the base, and those on the base and not on the head. */
  ahead: number
  behind: number
  standing: Standing
  /** The first 100 commits on the head, oldest first, as a pull request lists its own. */
  commits: Commit[]
  commitCount: number
  /** The checks on the head's last commit. */
  checks: Checks | null
  /** The open pull request from the head into the base, once someone opened one. */
  pull: IssueRef | null
}

/** Whether the head has commits the base hasn't: only then do the two have a diff, as a pull request's would. */
export const hasCommits = (comparison: Comparison) => comparison.ahead > 0

/** Why two branches can't be compared: one of them isn't there. */
export class MissingBranch extends Error {
  constructor(readonly branch: string) {
    super(`No branch ${branch}`)
  }
}

const COMPARISON = `
  query($owner: String!, $name: String!, $base: String!, $baseName: String!, $head: String!, $headName: String!) {
    repository(owner: $owner, name: $name) {
      ref(qualifiedName: $base) {
        target { oid }
        compare(headRef: $head) {
          aheadBy behindBy status
          headTarget { oid ... on Commit { statusCheckRollup { state } } }
          commits(first: 100) { totalCount nodes { ${LISTED_COMMIT} } }
        }
      }
      pullRequests(baseRefName: $baseName, headRefName: $headName, states: OPEN, first: 20) {
        nodes { number headRepositoryOwner { login } }
      }
    }
  }`

type Raw = any // The raw answer isn't typed field by field.

/** Compares two branches. About a point. Throws MissingBranch when either isn't there. */
export async function readComparison(gh: GitHub, ref: CompareRef): Promise<Comparison> {
  const [owner, name] = ref.repo.split('/')
  const head = splitHead(ref.repo, ref.head)
  const { data, errors } = await gh.request<Raw>(COMPARISON, {
    owner,
    name,
    base: `refs/heads/${ref.base}`,
    baseName: ref.base,
    head: ref.head,
    headName: head.branch,
  })
  const repository = data.repository
  if (!repository) throw new Error(errors[0]?.message ?? 'No repository in the answer')
  if (!repository.ref) throw new MissingBranch(ref.base)
  const compared = repository.ref.compare
  if (!compared) throw new MissingBranch(ref.head)
  const pull = (repository.pullRequests.nodes as Raw[]).find(
    (node) => node?.headRepositoryOwner?.login.toLowerCase() === head.owner.toLowerCase(),
  )
  const commits = (compared.commits.nodes as Raw[]).filter(Boolean).map(toCommit)
  const headOid = compared.headTarget.oid
  // A fork's head as the comparison reads it has no checks; the same commit in its list has them.
  const last = commits.at(-1)
  return {
    ref,
    baseOid: repository.ref.target.oid,
    headOid,
    ahead: compared.aheadBy,
    behind: compared.behindBy,
    standing: compared.status.toLowerCase(),
    commits,
    commitCount: compared.commits.totalCount,
    checks: last && last.oid === headOid ? last.checks : toChecks(compared.headTarget.statusCheckRollup?.state),
    pull: pull ? { repo: ref.repo, number: pull.number } : null,
  }
}

/** A branch, with when its last commit was made and who made it. */
export interface Branch {
  name: string
  at: string
  author: { login: string | null; name: string; avatarUrl: string }
}

const BRANCHES = `
  query($owner: String!, $name: String!, $query: String) {
    repository(owner: $owner, name: $name) {
      defaultBranchRef { name }
      refs(refPrefix: "refs/heads/", query: $query, first: 100, orderBy: { field: TAG_COMMIT_DATE, direction: DESC }) {
        totalCount
        nodes { name target { ... on Commit { committedDate author { name avatarUrl(size: 64) user { login } } } } }
      }
    }
  }`

/** A repository's branches, the latest first: the first 100, or those whose names hold `query`. One point. */
export async function readBranches(
  gh: GitHub,
  repo: string,
  query?: string,
): Promise<{ defaultBranch: string | null; branches: Branch[]; total: number }> {
  const [owner, name] = repo.split('/')
  const { data, errors } = await gh.request<Raw>(BRANCHES, { owner, name, query: query || null })
  const repository = data.repository
  if (!repository) throw new Error(errors[0]?.message ?? 'No repository in the answer')
  return {
    defaultBranch: repository.defaultBranchRef?.name ?? null,
    branches: (repository.refs.nodes as Raw[]).filter(Boolean).map((node) => ({
      name: node.name,
      at: node.target?.committedDate ?? '',
      author: {
        login: node.target?.author?.user?.login ?? null,
        name: node.target?.author?.name ?? '',
        avatarUrl: node.target?.author?.avatarUrl ?? '',
      },
    })),
    total: repository.refs.totalCount,
  }
}
