// A commit as a list of commits shows it: a pull request's, or the head's of two branches compared.
import type { Checks } from '@/types'

import { toChecks } from './queries'

/** A commit as the conversation shows it among the pushes. */
export const COMMIT =
  'oid abbreviatedOid messageHeadline committedDate author { name avatarUrl(size: 64) user { login } } statusCheckRollup { state }'
/** A commit as a list of commits reads it, with its whole message and the commit it follows. */
export const LISTED_COMMIT = `${COMMIT} messageBody parents(first: 1) { nodes { oid } }`

export interface Commit {
  oid: string
  short: string
  headline: string
  /** The message after its first line. Read for the pull request's own list of commits, not its timeline's. */
  body: string
  /** The commit it follows: its first parent, as a diff of the commit alone starts from. */
  parent: string | null
  at: string
  author: { name: string; login: string | null; avatarUrl: string }
  checks: Checks | null
}

type Raw = any // The raw answer isn't typed field by field.

// GitHub cuts a long first line short with `…`, and starts the rest of the message with the rest of it after a `…`.
function splitMessage(headline: string, body: string): { headline: string; body: string } {
  if (!headline.endsWith('…') || !body.startsWith('…')) return { headline, body }
  const [rest, ...more] = body.slice(1).split('\n')
  return { headline: headline.slice(0, -1) + rest, body: more.join('\n').trim() }
}

export function toCommit(raw: Raw): Commit {
  const message = splitMessage(raw.messageHeadline, raw.messageBody?.trim() ?? '')
  return {
    oid: raw.oid,
    short: raw.abbreviatedOid,
    headline: message.headline,
    body: message.body,
    parent: raw.parents?.nodes[0]?.oid ?? null,
    at: raw.committedDate,
    author: {
      name: raw.author?.name ?? '',
      login: raw.author?.user?.login ?? null,
      avatarUrl: raw.author?.avatarUrl ?? '',
    },
    checks: toChecks(raw.statusCheckRollup?.state),
  }
}
