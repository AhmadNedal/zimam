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
  standing: Standing
  /** The first 100 commits on the head and not on the base, oldest first, as a pull request lists its own. */
  commits: Commit[]
  /** How many there are: how far the head is ahead. */
  commitCount: number
  /** The commits on the base and not on the head. */
  behind: number
  /** The checks on the head's last commit, and who made it: whose commits the list needn't name. */
  checks: Checks | null
  author: string | null
  /** The open pull request from the head into the base, once someone opened one. */
  pull: IssueRef | null
}

/** Whether the head has commits the base hasn't: only then do the two have a diff, as a pull request's would. */
export const hasCommits = (comparison: Comparison) => comparison.commitCount > 0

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
          behindBy status
          headTarget { oid }
          commits(first: 100) { totalCount nodes { ${LISTED_COMMIT} } }
          last: commits(last: 1) { nodes { statusCheckRollup { state } author { user { login } } } }
        }
      }
      pullRequests(baseRefName: $baseName, headRefName: $headName, states: OPEN, first: 20) {
        nodes { number headRepositoryOwner { login } }
      }
    }
  }`

type Raw = any // The raw answer isn't typed field by field.

/** Compares two branches. About a point. Throws MissingBranch when either isn't there, as GitHub says. */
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
  // GitHub can't compare some branches it has, as ones with no history in common.
  if (!compared && errors.some((error) => error.type === 'NOT_FOUND')) throw new MissingBranch(ref.head)
  if (!compared) throw new Error(errors[0]?.message ?? 'No comparison in the answer')
  const pull = (repository.pullRequests.nodes as Raw[]).find(
    (node) => node?.headRepositoryOwner?.login.toLowerCase() === head.owner.toLowerCase(),
  )
  // The head's last commit, as the list reads it: a fork's head read on its own has no checks.
  const last = compared.last.nodes[0]
  return {
    ref,
    baseOid: repository.ref.target.oid,
    headOid: compared.headTarget.oid,
    standing: compared.status.toLowerCase(),
    commits: (compared.commits.nodes as Raw[]).filter(Boolean).map(toCommit),
    commitCount: compared.commits.totalCount,
    behind: compared.behindBy,
    checks: toChecks(last?.statusCheckRollup?.state),
    author: last?.author?.user?.login ?? null,
    pull: pull ? { repo: ref.repo, number: pull.number } : null,
  }
}

/** A branch, with when it last changed and who changed it: its last push, or its last commit. */
export interface Branch {
  name: string
  at: string
  author: { login: string | null; name: string; avatarUrl: string }
}

// GitHub lists refs by name: the order it offers by date is for tags alone.
const BRANCHES = `
  query($owner: String!, $name: String!, $query: String) {
    repository(owner: $owner, name: $name) {
      defaultBranchRef { name }
      refs(refPrefix: "refs/heads/", query: $query, first: 100) {
        totalCount
        nodes { name target { ... on Commit { committedDate author { name avatarUrl(size: 64) user { login } } } } }
      }
    }
  }`

/** The first 100 branches by name, or those whose names hold `query`, with the default branch. A point. */
async function readNamed(gh: GitHub, repo: string, query: string | null) {
  const [owner, name] = repo.split('/')
  const { data, errors } = await gh.request<Raw>(BRANCHES, { owner, name, query })
  const repository = data.repository
  if (!repository) throw new Error(errors[0]?.message ?? 'No repository in the answer')
  const branches: Branch[] = (repository.refs.nodes as Raw[]).filter(Boolean).map((node) => ({
    name: node.name,
    at: node.target?.committedDate ?? '',
    author: {
      login: node.target?.author?.user?.login ?? null,
      name: node.target?.author?.name ?? '',
      avatarUrl: node.target?.author?.avatarUrl ?? '',
    },
  }))
  return {
    defaultBranch: (repository.defaultBranchRef?.name as string | undefined) ?? null,
    branches,
    total: repository.refs.totalCount as number,
  }
}

/** What GitHub's record of a repository's activity says of a change to one of its refs. */
interface Activity {
  ref: string
  timestamp: string
  activity_type: 'push' | 'force_push' | 'branch_creation' | 'branch_deletion' | 'pr_merge' | 'merge_queue_merge'
  actor: { login: string; avatar_url: string } | null
}

const HEADS = 'refs/heads/'

/**
 * The branches pushed to in the last month, the latest first, with who pushed last, as GitHub's record of the
 * repository's activity has them, a branch deleted since left out. One REST request.
 */
async function readPushes(gh: GitHub, repo: string): Promise<Branch[]> {
  const activity = await gh.rest<Activity[]>(`/repos/${repo}/activity?time_period=month&per_page=100`)
  const done = new Set<string>()
  const pushed: Branch[] = []
  for (const change of activity) {
    if (!change.ref.startsWith(HEADS)) continue
    const name = change.ref.slice(HEADS.length)
    if (done.has(name)) continue
    done.add(name)
    if (change.activity_type === 'branch_deletion') continue
    const login = change.actor?.login ?? null
    pushed.push({
      name,
      at: change.timestamp,
      author: { login, name: login ?? '', avatarUrl: change.actor?.avatar_url ?? '' },
    })
  }
  return pushed
}

/**
 * A repository's branches, the latest first: those pushed to in the last month, then the first 100 by name, by their
 * last commit. `complete`: whether that's all of them; past it, searchBranches finds the rest.
 */
export async function readBranches(
  gh: GitHub,
  repo: string,
): Promise<{ defaultBranch: string | null; branches: Branch[]; complete: boolean }> {
  // GitHub can keep its activity from a token that reads the branches, as one without access to it: they're still
  // listed, by their last commit.
  const [named, pushed] = await Promise.all([readNamed(gh, repo, null), readPushes(gh, repo).catch(() => [])])
  const listed = new Set(named.branches.map((branch) => branch.name))
  const complete = named.total <= named.branches.length
  // With every branch listed, one pushed to and not listed was deleted since.
  const fresh = pushed.filter((branch) => !complete || listed.has(branch.name))
  const freshNames = new Set(fresh.map((branch) => branch.name))
  const rest = named.branches
    .filter((branch) => !freshNames.has(branch.name))
    .toSorted((a, b) => b.at.localeCompare(a.at))
  return { defaultBranch: named.defaultBranch, branches: [...fresh, ...rest], complete }
}

/** The branches whose names hold `text`, which GitHub finds among all of them: the first 100. A point. */
export const searchBranches = async (gh: GitHub, repo: string, text: string) =>
  (await readNamed(gh, repo, text)).branches
