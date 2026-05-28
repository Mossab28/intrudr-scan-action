import type { ScanDetail, Severity } from './types.js'

/**
 * Marker tag that identifies our PR comments. We search for this on
 * subsequent runs and UPDATE the existing comment instead of posting a
 * new one — same UX as Snyk/Codecov, no spam.
 */
export const COMMENT_MARKER = '<!-- intrudr-scan-action -->'

const SEVERITY_EMOJI: Record<Severity, string> = {
  critical: '🔴',
  high: '🟠',
  medium: '🟡',
  low: '🔵',
  info: '⚪',
}

const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium', 'low', 'info']

export interface CommentContext {
  scan: ScanDetail
  minScore: number | null
  failOn: Severity | 'none'
  passed: boolean
  failureReason: string | null
}

/**
 * Build the PR comment body. Compact by default — Markdown table for
 * severity counts, top-5 findings in a collapsible details block.
 */
export function formatComment(ctx: CommentContext): string {
  const { scan, minScore, failOn, passed, failureReason } = ctx
  const statusIcon = passed ? '✅' : '❌'
  const scoreLine = scan.riskScore !== null
    ? `**Score:** ${scan.riskScore}/100${minScore !== null ? ` (threshold ${minScore})` : ''}`
    : `**Status:** ${scan.status}`

  const counts = SEVERITY_ORDER.map(sev => {
    const n = scan.countsBySeverity[sev] ?? 0
    return { sev, n }
  })

  const totalFindings = scan.findingsCount

  const lines: string[] = []
  lines.push(COMMENT_MARKER)
  lines.push(`### ${statusIcon} IntrudR Security Scan`)
  lines.push('')
  lines.push(scoreLine)
  lines.push('')

  if (failureReason) {
    lines.push(`> ⚠️ **${failureReason}**`)
    lines.push('')
  }

  if (totalFindings === 0) {
    lines.push('No findings — scan ran clean. 🎉')
  } else {
    lines.push('| Severity | Count |')
    lines.push('|---|---|')
    for (const { sev, n } of counts) {
      if (n === 0) continue
      lines.push(`| ${SEVERITY_EMOJI[sev]} ${capitalize(sev)} | ${n} |`)
    }
    lines.push('')

    const topFindings = scan.vulnerabilities
      .slice()
      .sort(bySeverityDesc)
      .slice(0, 5)

    if (topFindings.length > 0) {
      lines.push('<details>')
      lines.push(`<summary>Top ${topFindings.length} findings</summary>`)
      lines.push('')
      for (const v of topFindings) {
        const sev = String(v.severity).toLowerCase() as Severity
        const emoji = SEVERITY_EMOJI[sev] ?? '⚪'
        const url = v.affectedUrl ? ` — \`${v.affectedUrl}\`` : ''
        lines.push(`- ${emoji} **${v.title}**${url}`)
      }
      lines.push('')
      lines.push('</details>')
      lines.push('')
    }
  }

  lines.push(`[**View full report →**](${scan.reportUrl})`)
  lines.push('')
  lines.push(`<sub>Target: \`${scan.target}\` · Type: ${scan.type} · Fail-on: ${failOn}</sub>`)

  return lines.join('\n')
}

function bySeverityDesc(a: { severity: Severity | Uppercase<Severity> }, b: { severity: Severity | Uppercase<Severity> }): number {
  const rank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 }
  const av = rank[String(a.severity).toLowerCase()] ?? 99
  const bv = rank[String(b.severity).toLowerCase()] ?? 99
  return av - bv
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
