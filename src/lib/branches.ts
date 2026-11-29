// The reader's own branches without a pull request, as the list shows them beside its issues and pull requests: those
// they pushed to in the last month, in the workspace's repositories, that have commits their default branch hasn't.
import type { BranchItem, Checks, Repo } from '@/types'

import { KEPT_MS, readPushes, type Pushed } from './activity'
import { GitHubError, type GitHub } from './github'
import { toChecks } from './queries'
import { compareUrl } from './refs'

/** A branch the reader pushed to, in its repository. */
type Own = Pushed & { repo: Repo }
/** One still waiting for its pull request: the commit it's at, and that commit's checks. */
type Waiting = Own & { head: string; checks: Checks | null }

// Whether each branch still has commits its default branch hasn't, which the default branch itself hasn't, whether
// anyone opened a pull request from it, and the commit it's at, with its checks.
const STANDING = (at: number) => `
  b${at}: repository(owner: $o${at}, name: $n${at}) {
    defaultBranchRef { compare(headRef: $h${at}) { aheadBy } }
    ref(qualifiedName: $r${at}) {
      associatedPullRequests(first: 1, states: [OPEN, CLOSED, MERGED]) { totalCount }
      target { oid ... on Commit { statusCheckRollup { state } } }
    }
  }`
const BATCH = 25

type Raw = any // The raw answer isn't typed field by field.

/**
 * Of the branches pushed to, those still there, ahead of their default branch, with no pull request from them, and
 * those found with one, which keep it: a closed or merged one counts.
 */
async function standing(gh: GitHub, pushed: Own[]): Promise<{ waiting: Waiting[]; opened: Own[] }> {
  const waiting: Waiting[] = []
  const opened: Own[] = []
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
    // A branch that's gone comes back as GitHub's NOT_FOUND at its place, beside the others. A comparison GitHub can't
    // make, as of a long branch, errs at its place too: the branch is there and its own still, with commits likely.
    // An error at no branch's place isn't an answer, so the branches stay as they were.
    const { data, errors } = await gh.request<Record<string, Raw>>(query, variables)
    const unsure = new Set<unknown>()
    for (const error of errors) {
      if (error.type === 'NOT_FOUND') continue
      if (!error.path) throw new Error(error.message)
      unsure.add(error.path[0])
    }
    batch.forEach((each, at) => {
      const found = data[`b${at}`]
      if (!found?.ref) return
      const ahead = found.defaultBranchRef?.compare?.aheadBy
      if (found.ref.associatedPullRequests.totalCount > 0) opened.push(each)
      else if (ahead === undefined ? unsure.has(`b${at}`) : ahead > 0)
        waiting.push({
          ...each,
          head: found.ref.target.oid,
          checks: toChecks(found.ref.target.statusCheckRollup?.state),
        })
    })
  }
  return { waiting, opened }
}

/** What tells a listed branch apart. GitHub doesn't mind the case of a repository's name, but git does a branch's. */
export const branchIdOf = (repo: string, branch: string) => `branch ${repo.toLowerCase()} ${branch}`
const idOf = ({ repo, branch }: Own) => branchIdOf(repo.fullName, branch)

function toItem(own: Waiting): BranchItem {
  const { repo, branch, first, last, by, head, checks } = own
  return {
    id: idOf(own),
    kind: 'branch',
    branch,
    head,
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
    checks,
    merge: null,
    diff: null,
  }
}

/** Whether GitHub refused a repository's record to the token, as one without access to it: it has no branches to show. */
const refused = (error: unknown) => error instanceof GitHubError && (error.kind === 'auth' || error.kind === 'query')

// As many repositories' records are asked at once as the client asks GitHub at once.
const AT_ONCE = 4

/**
 * The branches `login` pushed to in each repository, a few repositories at a time. Once one fails, as when GitHub asks
 * to wait, nothing more is asked: no other repository, nor the next page of one still being read. A repository that
 * refuses has none.
 */
async function readAllPushes(gh: GitHub, login: string, repos: Repo[]): Promise<Own[]> {
  const found: Own[][] = []
  const stop = new AbortController()
  let next = 0
  async function reader() {
    while (!stop.signal.aborted && next < repos.length) {
      const at = next++
      const repo = repos[at]
      try {
        found[at] = (await readPushes(gh, repo.fullName, login, stop.signal)).map((each) => ({ ...each, repo }))
      } catch (error) {
        if (!refused(error)) {
          stop.abort(error)
          throw error
        }
        found[at] = []
      }
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, reader))
  return found.flat()
}

/**
 * The branches `login` pushed to in the last month in these repositories that have no pull request yet, as list
 * items, and the ids of those found with one, which a later read can leave out: `opened`, those known so. Only
 * repositories pushed to in that month are asked: a REST request for every 100 of the reader's changes in each, free
 * when nothing changed, then a query for every 25 branches found. Fails, as a network that's down or GitHub asking to
 * wait makes it, but for a repository that refuses.
 */
export async function readOwnBranches(
  gh: GitHub,
  login: string,
  repos: Repo[],
  now: number,
  opened: ReadonlySet<string>,
): Promise<{ branches: BranchItem[]; opened: string[] }> {
  const recent = repos.filter((repo) => !repo.isArchived && repo.pushedAt && now - Date.parse(repo.pushedAt) < KEPT_MS)
  const pushed = await readAllPushes(gh, login, recent)
  // A record kept from an earlier read can still have a push the month since left behind.
  const found = await standing(
    gh,
    pushed.filter((own) => !opened.has(idOf(own)) && now - Date.parse(own.last) < KEPT_MS),
  )
  return { branches: found.waiting.map(toItem), opened: found.opened.map(idOf) }
}
