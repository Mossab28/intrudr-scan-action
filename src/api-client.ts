import type {
  CreateScanRequest,
  CreateScanResponse,
  ScanDetail,
  ApiError,
} from './types.js'

/**
 * Thin wrapper around the IntrudR public API. All requests use Bearer
 * auth. Retries 5xx with exponential backoff (3 attempts); 4xx are
 * terminal — we surface them to the caller verbatim so the action can
 * produce a meaningful error message.
 */
export class IntrudRClient {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
  ) {}

  async createScan(payload: CreateScanRequest): Promise<CreateScanResponse> {
    return this.request<CreateScanResponse>('POST', '/api/v1/scans', payload)
  }

  async getScan(id: string): Promise<ScanDetail> {
    return this.request<ScanDetail>('GET', `/api/v1/scans/${id}`)
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const url = `${this.baseUrl}${path}`
    const headers: Record<string, string> = {
      'Authorization': `Bearer ${this.apiKey}`,
      'User-Agent': 'intrudr-scan-action/0.1.0',
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json'

    let lastError: Error | null = null
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(url, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        })

        // Read the body up-front so we can include the API error message
        // in any thrown exception (and avoid the "body already consumed"
        // trap that bit us when retrying).
        const text = await res.text()
        const data = text ? safeJson(text) : null

        if (res.ok) return data as T

        // 5xx → retry with backoff. 4xx → terminal, throw immediately so
        // the action surfaces "Insufficient credits" / "Plan required"
        // instead of looking like a transient infra hiccup.
        if (res.status >= 500 && attempt < 3) {
          lastError = new Error(`HTTP ${res.status}: ${extractError(data)}`)
          await sleep(500 * 2 ** (attempt - 1))
          continue
        }

        const err: ApiError = (data ?? {}) as ApiError
        throw new ApiRequestError(res.status, err.error ?? `HTTP ${res.status}`, err)
      } catch (e) {
        // Network-level failure: also retry up to 3 times.
        if (e instanceof ApiRequestError) throw e
        if (attempt < 3) {
          lastError = e instanceof Error ? e : new Error(String(e))
          await sleep(500 * 2 ** (attempt - 1))
          continue
        }
        throw e
      }
    }
    throw lastError ?? new Error('Request failed after 3 attempts')
  }
}

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body: ApiError,
  ) {
    super(message)
    this.name = 'ApiRequestError'
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return { error: text }
  }
}

function extractError(data: unknown): string {
  if (data && typeof data === 'object' && 'error' in data && typeof (data as ApiError).error === 'string') {
    return (data as ApiError).error
  }
  return 'unknown error'
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
