// The reader's own branches without a pull request, as the list shows them beside its issues and pull requests: those
// they pushed to in the last month, in the workspace's repositories, that have commits their default branch hasn't.
import type { Item, Person, Repo } from '@/types'

import type { GitHub } from './github'
import { compareUrl } from './refs'

/** How far back a push counts: GitHub's record of a repository's activity keeps a month. */
const MONTH = 30 * 86_400_000

/** A change to one of a repository's refs, as GitHub's record of its activity has it. */
interface Activity {
  ref: string
  timestamp: string
  activity_type: 'push' | 'force_push' | 'branch_creation' | 'branch_deletion' | 'pr_merge' | 'merge_queue_merge'
  actor: { login: string; avatar_url: string } | null
}

/** A branch the reader pushed to, with when they first and last did in the month. */
interface Pushed {
  repo: Repo
  branch: string
  first: string
  last: string
  by: Person
}

const HEADS = 'refs/heads/'
// GitHub's merge queue pushes branches of its own, as `gh-readonly-queue/main/pr-12-…`.
const QUEUE = 'gh-readonly-queue/'

/** What tells a listed branch apart. GitHub doesn't mind the case of a repository's name, but git does a branch's. */
export const branchId = (repo: string, branch: string) => `branch ${repo.toLowerCase()} ${branch}`

/** The branches `login` pushed to in a repository in the last month, the latest first, but those deleted since. */
async function pushedIn(gh: GitHub, repo: Repo, login: string): Promise<Pushed[]> {
  const params = new URLSearchParams({ actor: login, time_period: 'month', per_page: '100' })
  const activity = await gh.restKept<Activity[]>(`/repos/${repo.fullName}/activity?${params}`)
  // Null for a branch deleted after its last push.
  const found = new Map<string, Pushed | null>()
  for (const change of activity) {
    if (!change.ref.startsWith(HEADS)) continue
    const branch = change.ref.slice(HEADS.length)
    if (branch.startsWith(QUEUE)) continue
    const known = found.get(branch)
    if (known) known.first = change.timestamp
    else if (known === undefined) {
      const by = { login: change.actor?.login ?? login, avatarUrl: change.actor?.avatar_url ?? '' }
      const at = change.timestamp
      found.set(branch, change.activity_type === 'branch_deletion' ? null : { repo, branch, first: at, last: at, by })
    }
  }
  return [...found.values()].filter((pushed) => pushed !== null)
}

// Whether each branch still has commits its default branch hasn't, and whether anyone opened a pull request from it.
const STANDING = (at: number) => `
  b${at}: repository(owner: $o${at}, name: $n${at}) {
    defaultBranchRef { name compare(headRef: $h${at}) { aheadBy } }
    ref(qualifiedName: $r${at}) { associatedPullRequests(first: 1, states: [OPEN, CLOSED, MERGED]) { totalCount } }
  }`
// How many branches one query asks about.
const BATCH = 25

type Raw = any // The raw answer isn't typed field by field.

/** Of the branches pushed to, those still there, ahead of their default branch, with no pull request from them. */
async function waiting(gh: GitHub, pushed: Pushed[]): Promise<Pushed[]> {
  const kept: Pushed[] = []
  for (let start = 0; start < pushed.length; start += BATCH) {
    const batch = pushed.slice(start, start + BATCH)
    const variables: Record<string, string> = {}
    batch.forEach(({ repo, branch }, at) => {
      const [owner, name] = repo.fullName.split('/')
      Object.assign(variables, { [`o${at}`]: owner, [`n${at}`]: name, [`h${at}`]: branch, [`r${at}`]: HEADS + branch })
    })
    const declared = batch.map((_, at) => `$o${at}: String!, $n${at}: String!, $h${at}: String!, $r${at}: String!`)
    const query = `query(${declared.join(', ')}) { ${batch.map((_, at) => STANDING(at)).join(' ')} }`
    // A branch GitHub can't compare comes back as an error at its place, beside the others.
    const { data } = await gh.request<Record<string, Raw>>(query, variables)
    batch.forEach((each, at) => {
      const found = data[`b${at}`]
      const ahead = found?.defaultBranchRef?.compare?.aheadBy ?? 0
      const ownBranch = found?.defaultBranchRef?.name !== each.branch
      if (found?.ref && ownBranch && ahead > 0 && found.ref.associatedPullRequests.totalCount === 0) kept.push(each)
    })
  }
  return kept
}

function toItem({ repo, branch, first, last, by }: Pushed): Item {
  return {
    id: branchId(repo.fullName, branch),
    kind: 'branch',
    repoId: repo.id,
    number: null,
    title: branch,
    url: compareUrl({ repo: repo.fullName, base: null, head: branch }),
    state: 'open',
    notPlanned: false,
    author: by,
    assignees: [],
    labels: [],
    comments: 0,
    createdAt: first,
    updatedAt: last,
    review: null,
    checks: null,
    merge: null,
    diff: null,
  }
}

/**
 * The branches `login` pushed to in the last month in these repositories that have no pull request yet, as list
 * items. Only repositories pushed to in that month are asked: a REST request each, free when nothing changed, then a
 * query for every 25 branches found.
 */
export async function readOwnBranches(gh: GitHub, login: string, repos: Repo[], now: number): Promise<Item[]> {
  const recent = repos.filter((repo) => !repo.isArchived && repo.pushedAt && now - Date.parse(repo.pushedAt) < MONTH)
  // GitHub can keep a repository's activity from the token, as a fine-grained one without access to it: that
  // repository shows none of its branches.
  const pushed = await Promise.all(recent.map((repo) => pushedIn(gh, repo, login).catch(() => [])))
  return (await waiting(gh, pushed.flat())).map(toItem)
}
