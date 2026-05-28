/**
 * Shapes mirrored from the IntrudR public API. Keep in sync with
 * src/app/api/v1/scans/* in the main IntrudR repo.
 */

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info'

export type ScanStatus = 'PENDING' | 'VERIFYING' | 'RUNNING' | 'DONE' | 'FAILED'

export interface CreateScanRequest {
  target: string
  type: 'WEB' | 'INFRA' | 'FULL'
  scanMode: 'quick' | 'full' | 'custom'
  contractAccepted: true
}

export interface CreateScanResponse {
  id: string
  target: string
  type: string
  status: ScanStatus
  reportUrl: string
  verificationRequired: boolean
  message: string
}

export interface Vulnerability {
  id: string
  severity: Severity | Uppercase<Severity>
  title: string
  category: string
  cvssScore: number | null
  affectedUrl: string | null
  description?: string
  remediation?: string
}

export interface ScanDetail {
  id: string
  target: string
  type: string
  status: ScanStatus
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  riskScore: number | null
  summary: string | null
  findingsCount: number
  countsBySeverity: Record<Severity, number>
  vulnerabilities: Vulnerability[]
  reportUrl: string
}

export interface ApiError {
  error: string
  upgrade?: string
  requiredPlan?: string
  [k: string]: unknown
}
