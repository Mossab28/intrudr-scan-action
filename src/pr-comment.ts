import * as core from '@actions/core'
import * as github from '@actions/github'
import { COMMENT_MARKER } from './comment-formatter.js'

/**
 * Post or update a PR comment. Identified by COMMENT_MARKER — if a prior
 * comment from this action exists on the same PR, we UPDATE it instead
 * of stacking new ones. Same UX as Snyk/Codecov.
 *
 * Silently no-ops if not running on a pull_request event, or if the
 * github_token lacks pull-requests: write. Logs a warning so the user
 * knows to add the permission in their workflow.
 */
export async function postOrUpdatePrComment(
  githubToken: string,
  body: string,
): Promise<void> {
  const { context } = github
  const prNumber = context.payload.pull_request?.number

  if (!prNumber) {
    core.info('Not running on a pull_request event — skipping PR comment.')
    return
  }

  const octokit = github.getOctokit(githubToken)
  const owner = context.repo.owner
  const repo = context.repo.repo

  try {
    const existing = await findExistingComment(octokit, owner, repo, prNumber)
    if (existing) {
      await octokit.rest.issues.updateComment({
        owner, repo, comment_id: existing.id, body,
      })
      core.info(`Updated existing PR comment (#${existing.id}).`)
    } else {
      const result = await octokit.rest.issues.createComment({
        owner, repo, issue_number: prNumber, body,
      })
      core.info(`Posted new PR comment (#${result.data.id}).`)
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (msg.includes('Resource not accessible')) {
      core.warning(
        'Could not post PR comment: missing `pull-requests: write` permission. ' +
        'Add it to your workflow:\n  permissions:\n    pull-requests: write',
      )
      return
    }
    throw e
  }
}

type Octokit = ReturnType<typeof github.getOctokit>

async function findExistingComment(
  octokit: Octokit,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<{ id: number } | null> {
  // Paginate just in case — most PRs have <30 comments but we don't want
  // to silently double-post on chatty PRs.
  const iterator = octokit.paginate.iterator(
    octokit.rest.issues.listComments,
    { owner, repo, issue_number: prNumber, per_page: 100 },
  )
  for await (const { data } of iterator) {
    for (const c of data) {
      if (typeof c.body === 'string' && c.body.includes(COMMENT_MARKER)) {
        return { id: c.id }
      }
    }
  }
  return null
}
