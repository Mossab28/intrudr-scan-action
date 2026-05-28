import * as core from '@actions/core'
import { readInputs, InputError } from './inputs.js'
import { IntrudRClient, ApiRequestError } from './api-client.js'
import { pollUntilDone, PollTimeoutError } from './poller.js'
import { formatComment, type CommentContext } from './comment-formatter.js'
import { postOrUpdatePrComment } from './pr-comment.js'
import type { ScanDetail, Severity } from './types.js'

const SEVERITY_RANK: Record<string, number> = {
  critical: 0, high: 1, medium: 2, low: 3, none: 99,
}

async function run(): Promise<void> {
  let inputs: ReturnType<typeof readInputs>
  try {
    inputs = readInputs()
  } catch (e) {
    if (e instanceof InputError) {
      core.setFailed(e.message)
      return
    }
    throw e
  }

  const client = new IntrudRClient(inputs.apiUrl, inputs.apiKey)

  core.info(`📡 Creating scan: ${inputs.target} (${inputs.type}/${inputs.scanMode})`)
  let createResponse
  try {
    createResponse = await client.createScan({
      target: inputs.target,
      type: inputs.type,
      scanMode: inputs.scanMode,
      contractAccepted: true,
    })
  } catch (e) {
    handleApiError(e, 'creating scan')
    return
  }

  core.setOutput('scan-id', createResponse.id)
  core.setOutput('report-url', createResponse.reportUrl)
  core.setOutput('status', createResponse.status)

  core.info(`✓ Scan created: ${createResponse.id}`)
  core.info(`  Report URL: ${createResponse.reportUrl}`)

  if (createResponse.verificationRequired) {
    core.warning(
      `Target verification required. Open ${createResponse.reportUrl} to complete the DNS or file challenge, then re-run the workflow.`,
    )
    return
  }

  if (!inputs.waitForCompletion) {
    core.info('wait-for-completion=false — scan queued, exiting.')
    return
  }

  // ── Poll ────────────────────────────────────────────────────────────
  core.info('⏳ Waiting for scan to complete (max 15 min)…')
  let scan: ScanDetail
  try {
    scan = await pollUntilDone(client, createResponse.id, {
      onTick: (status, elapsed) => {
        core.info(`  [${formatElapsed(elapsed)}] status: ${status}`)
      },
    })
  } catch (e) {
    if (e instanceof PollTimeoutError) {
      core.warning(e.message)
      core.info(`  Open ${createResponse.reportUrl} to follow live progress.`)
      core.setFailed('Scan did not complete within the action timeout.')
      return
    }
    if (e instanceof ApiRequestError) {
      handleApiError(e, 'polling scan')
      return
    }
    throw e
  }

  // ── Outputs ────────────────────────────────────────────────────────
  core.setOutput('status', scan.status)
  core.setOutput('score', scan.riskScore?.toString() ?? '')
  core.setOutput('findings-count', String(scan.findingsCount))
  core.setOutput('critical-findings', String(scan.countsBySeverity?.critical ?? 0))
  core.setOutput('high-findings', String(scan.countsBySeverity?.high ?? 0))
  core.setOutput('report-url', scan.reportUrl)

  // ── Verdict ────────────────────────────────────────────────────────
  const verdict = computeVerdict(scan, inputs.minScore, inputs.failOn)

  // ── PR comment ─────────────────────────────────────────────────────
  if (inputs.commentOnPr && inputs.githubToken) {
    const body = formatComment({
      scan,
      minScore: inputs.minScore,
      failOn: inputs.failOn,
      passed: verdict.passed,
      failureReason: verdict.reason,
    } satisfies CommentContext)

    try {
      await postOrUpdatePrComment(inputs.githubToken, body)
    } catch (e) {
      core.warning(`Failed to post PR comment: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  // ── Summary ────────────────────────────────────────────────────────
  if (scan.status === 'FAILED') {
    core.setFailed(`Scan failed in the backend. See ${scan.reportUrl} for details.`)
    return
  }

  if (verdict.passed) {
    core.info(`✓ Scan passed${scan.riskScore !== null ? ` (score ${scan.riskScore})` : ''}.`)
  } else {
    core.setFailed(verdict.reason ?? 'Scan did not meet quality thresholds.')
  }
}

function computeVerdict(
  scan: ScanDetail,
  minScore: number | null,
  failOn: Severity | 'none',
): { passed: boolean; reason: string | null } {
  if (scan.status === 'FAILED') {
    return { passed: false, reason: 'Scan failed in the backend.' }
  }

  // Fail-on-severity check first — a single critical finding is louder
  // than a score that happens to clear the threshold.
  if (failOn !== 'none') {
    const triggerRank = SEVERITY_RANK[failOn]
    const counts = scan.countsBySeverity ?? {} as Record<Severity, number>
    for (const sev of ['critical', 'high', 'medium', 'low'] as Severity[]) {
      if (SEVERITY_RANK[sev] <= triggerRank && (counts[sev] ?? 0) > 0) {
        return {
          passed: false,
          reason: `${counts[sev]} ${sev} finding(s) detected (fail-on: ${failOn}).`,
        }
      }
    }
  }

  if (minScore !== null && scan.riskScore !== null && scan.riskScore < minScore) {
    return {
      passed: false,
      reason: `Score ${scan.riskScore} below minimum ${minScore}.`,
    }
  }

  return { passed: true, reason: null }
}

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}m${String(s).padStart(2, '0')}s`
}

function handleApiError(e: unknown, context: string): void {
  if (e instanceof ApiRequestError) {
    const hint = e.status === 402
      ? '\nUpgrade at https://intrudr.io/pricing or top up credits.'
      : e.status === 401
      ? '\nGenerate a fresh key at https://intrudr.io/settings/api-keys.'
      : e.status === 403
      ? '\nThis scan type/mode requires a higher plan.'
      : ''
    core.setFailed(`${context}: ${e.message}${hint}`)
    return
  }
  core.setFailed(`${context}: ${e instanceof Error ? e.message : String(e)}`)
}

run().catch((e) => {
  core.setFailed(`Unhandled error: ${e instanceof Error ? e.stack ?? e.message : String(e)}`)
})
