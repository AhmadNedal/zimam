// The reader's own branches without a pull request, as the list shows them beside its issues and pull requests: those
// they pushed to in the last month, in the workspace's repositories, that have commits their default branch hasn't.
import type { BranchItem, Repo } from '@/types'

import { readPushes, type Pushed } from './activity'
import { GitHubError, type GitHub } from './github'
import { compareUrl } from './refs'

/** How far back a push counts: GitHub's record of a repository's activity keeps a month. */
const MONTH = 30 * 86_400_000

/** A branch the reader pushed to, in its repository. */
type Own = Pushed & { repo: Repo }

// Whether each branch still has commits its default branch hasn't, which the default branch itself hasn't, and whether
// anyone opened a pull request from it.
const STANDING = (at: number) => `
  b${at}: repository(owner: $o${at}, name: $n${at}) {
    defaultBranchRef { compare(headRef: $h${at}) { aheadBy } }
    ref(qualifiedName: $r${at}) { associatedPullRequests(first: 1, states: [OPEN, CLOSED, MERGED]) { totalCount } }
  }`
const BATCH = 25

type Raw = any // The raw answer isn't typed field by field.

/** Of the branches pushed to, those still there, ahead of their default branch, with no pull request from them. */
async function waiting(gh: GitHub, pushed: Own[]): Promise<Own[]> {
  const kept: Own[] = []
  for (let start = 0; start < pushed.length; start += BATCH) {
    const batch = pushed.slice(start, start + BATCH)
    const variables: Record<string, string> = {}
    batch.forEach(({ repo, branch }, at) => {
      const [owner, name] = repo.fullName.split('/')
      Object.assign(variables, {
        [`o${at}`]: owner,
        [`n${at}`]: name,
        [`h${at}`]: branch,
        [`r${at}`]: `refs/heads/${branch}`,
      })
    })
    const declared = batch.map((_, at) => `$o${at}: String!, $n${at}: String!, $h${at}: String!, $r${at}: String!`)
    const query = `query(${declared.join(', ')}) { ${batch.map((_, at) => STANDING(at)).join(' ')} }`
    // A branch that's gone comes back as GitHub's NOT_FOUND at its place, beside the others. Anything else isn't an
    // answer about the branch, so the branches stay as they were.
    const { data, errors } = await gh.request<Record<string, Raw>>(query, variables)
    const failed = errors.find((error) => error.type !== 'NOT_FOUND')
    if (failed) throw new Error(failed.message)
    batch.forEach((each, at) => {
      const found = data[`b${at}`]
      const ahead = found?.defaultBranchRef?.compare?.aheadBy ?? 0
      if (found?.ref && ahead > 0 && found.ref.associatedPullRequests.totalCount === 0) kept.push(each)
    })
  }
  return kept
}

function toItem({ repo, branch, first, last, by }: Own): BranchItem {
  return {
    id: `branch ${repo.fullName.toLowerCase()} ${branch}`,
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

/** Whether GitHub refused a repository's record to the token, as one without access to it: it has no branches to show. */
const refused = (error: unknown) => error instanceof GitHubError && (error.kind === 'auth' || error.kind === 'query')

/**
 * The branches `login` pushed to in the last month in these repositories that have no pull request yet, as list
 * items. Only repositories pushed to in that month are asked: a REST request each, free when nothing changed, then a
 * query for every 25 branches found. Fails, as a network that's down makes it, but for a repository that refuses.
 */
export async function readOwnBranches(gh: GitHub, login: string, repos: Repo[], now: number): Promise<BranchItem[]> {
  const recent = repos.filter((repo) => !repo.isArchived && repo.pushedAt && now - Date.parse(repo.pushedAt) < MONTH)
  const pushed = await Promise.all(
    recent.map((repo) =>
      readPushes(gh, repo.fullName, login).then(
        (found) => found.map((each) => ({ ...each, repo })),
        (error: unknown) => {
          if (refused(error)) return []
          throw error
        },
      ),
    ),
  )
  return (await waiting(gh, pushed.flat())).map(toItem)
}
