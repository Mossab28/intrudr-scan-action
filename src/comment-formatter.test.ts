import { describe, expect, it } from 'vitest'
import { formatComment, COMMENT_MARKER, type CommentContext } from './comment-formatter.js'
import type { ScanDetail } from './types.js'

function makeScan(overrides: Partial<ScanDetail> = {}): ScanDetail {
  return {
    id: 'scan-1',
    target: 'https://example.com',
    type: 'WEB',
    status: 'DONE',
    createdAt: '2026-05-27T10:00:00Z',
    startedAt: '2026-05-27T10:00:05Z',
    finishedAt: '2026-05-27T10:08:00Z',
    riskScore: 75,
    summary: 'Found a few things',
    findingsCount: 3,
    countsBySeverity: { critical: 1, high: 2, medium: 0, low: 0, info: 0 },
    vulnerabilities: [],
    reportUrl: 'https://intrudr.io/scans/scan-1',
    ...overrides,
  }
}

describe('formatComment', () => {
  it('always includes the marker for find-and-update', () => {
    const body = formatComment({
      scan: makeScan(), minScore: 70, failOn: 'critical', passed: false, failureReason: null,
    } satisfies CommentContext)
    expect(body).toContain(COMMENT_MARKER)
  })

  it('uses a check icon when the scan passes', () => {
    const body = formatComment({
      scan: makeScan({ riskScore: 95, countsBySeverity: { critical: 0, high: 0, medium: 0, low: 0, info: 0 }, findingsCount: 0 }),
      minScore: 70, failOn: 'critical', passed: true, failureReason: null,
    } satisfies CommentContext)
    expect(body).toContain('✅')
  })

  it('uses a cross icon and shows failure reason when failed', () => {
    const body = formatComment({
      scan: makeScan({ riskScore: 30 }),
      minScore: 70, failOn: 'critical',
      passed: false, failureReason: 'Score 30 below minimum 70.',
    } satisfies CommentContext)
    expect(body).toContain('❌')
    expect(body).toContain('Score 30 below minimum 70.')
  })

  it('shows "no findings" celebration when totalFindings is 0', () => {
    const body = formatComment({
      scan: makeScan({ findingsCount: 0, countsBySeverity: { critical: 0, high: 0, medium: 0, low: 0, info: 0 } }),
      minScore: null, failOn: 'none', passed: true, failureReason: null,
    } satisfies CommentContext)
    expect(body).toContain('No findings')
  })

  it('renders a severity table when findings exist', () => {
    const body = formatComment({
      scan: makeScan(), minScore: 70, failOn: 'critical', passed: false, failureReason: 'has critical',
    } satisfies CommentContext)
    expect(body).toContain('| Severity | Count |')
    expect(body).toContain('🔴 Critical')
    expect(body).toContain('🟠 High')
    expect(body).not.toContain('🟡 Medium') // 0 count → omitted
  })

  it('always renders the report URL', () => {
    const body = formatComment({
      scan: makeScan(), minScore: 70, failOn: 'critical', passed: true, failureReason: null,
    } satisfies CommentContext)
    expect(body).toContain('https://intrudr.io/scans/scan-1')
    expect(body).toContain('View full report')
  })

  it('sorts top findings critical first', () => {
    const body = formatComment({
      scan: makeScan({
        vulnerabilities: [
          { id: 'a', severity: 'low', title: 'Cookie missing SameSite', category: 'misc', cvssScore: 3.1, affectedUrl: null },
          { id: 'b', severity: 'critical', title: 'SQL injection in /search', category: 'sqli', cvssScore: 9.8, affectedUrl: 'https://example.com/search' },
          { id: 'c', severity: 'high', title: 'XSS in /comment', category: 'xss', cvssScore: 7.4, affectedUrl: null },
        ],
      }),
      minScore: 70, failOn: 'critical', passed: false, failureReason: 'has critical',
    } satisfies CommentContext)
    const critIdx = body.indexOf('SQL injection')
    const highIdx = body.indexOf('XSS in /comment')
    const lowIdx = body.indexOf('Cookie missing')
    expect(critIdx).toBeGreaterThan(0)
    expect(critIdx).toBeLessThan(highIdx)
    expect(highIdx).toBeLessThan(lowIdx)
  })
})
