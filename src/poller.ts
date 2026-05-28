import type { IntrudRClient } from './api-client.js'
import type { ScanDetail, ScanStatus } from './types.js'

const POLL_INTERVAL_MS = 10_000
const MAX_POLLS = 90 // 15 min ceiling

export interface PollOptions {
  onTick?: (status: ScanStatus, elapsedSec: number) => void
}

/**
 * Poll a scan until it reaches a terminal state (DONE or FAILED) or we
 * hit the 15-minute ceiling. The ceiling exists to keep CI bills under
 * control; long scans should be flipped to wait-for-completion=false.
 */
export async function pollUntilDone(
  client: IntrudRClient,
  scanId: string,
  options: PollOptions = {},
): Promise<ScanDetail> {
  const startedAt = Date.now()
  let lastStatus: ScanStatus | null = null

  for (let i = 0; i < MAX_POLLS; i++) {
    const scan = await client.getScan(scanId)

    if (scan.status !== lastStatus) {
      options.onTick?.(scan.status, Math.floor((Date.now() - startedAt) / 1000))
      lastStatus = scan.status
    }

    if (scan.status === 'DONE' || scan.status === 'FAILED') {
      return scan
    }

    await sleep(POLL_INTERVAL_MS)
  }

  throw new PollTimeoutError(scanId, lastStatus ?? 'PENDING')
}

export class PollTimeoutError extends Error {
  constructor(public readonly scanId: string, public readonly lastStatus: ScanStatus) {
    super(`Timed out after ${(MAX_POLLS * POLL_INTERVAL_MS) / 60_000} minutes waiting for scan ${scanId} (last status: ${lastStatus})`)
    this.name = 'PollTimeoutError'
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
