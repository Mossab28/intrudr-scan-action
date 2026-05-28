import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { IntrudRClient, ApiRequestError } from './api-client.js'

describe('IntrudRClient', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    global.fetch = vi.fn() as unknown as typeof fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('sets Authorization Bearer header on every request', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true, status: 200,
      text: async () => JSON.stringify({ id: 's1' }),
    })
    const client = new IntrudRClient('https://intrudr.io', 'intrudr_sk_secret')
    await client.getScan('s1')

    const call = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(call[1].headers['Authorization']).toBe('Bearer intrudr_sk_secret')
  })

  it('throws ApiRequestError on 4xx with the server error message', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false, status: 402,
      text: async () => JSON.stringify({ error: 'Insufficient credits.' }),
    })
    const client = new IntrudRClient('https://intrudr.io', 'k')
    let caught: unknown = null
    try {
      await client.getScan('s1')
    } catch (e) {
      caught = e
    }
    expect(caught).toBeInstanceOf(ApiRequestError)
    expect((caught as ApiRequestError).status).toBe(402)
    expect((caught as ApiRequestError).message).toContain('Insufficient credits')
  })

  it('does NOT retry on 4xx (terminal errors)', async () => {
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>
    fetchMock.mockResolvedValueOnce({
      ok: false, status: 403,
      text: async () => JSON.stringify({ error: 'Forbidden' }),
    })
    const client = new IntrudRClient('https://intrudr.io', 'k')
    await expect(client.getScan('s1')).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retries 5xx with exponential backoff (3 total attempts)', async () => {
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>
    fetchMock.mockResolvedValue({
      ok: false, status: 503,
      text: async () => 'Service unavailable',
    })
    const client = new IntrudRClient('https://intrudr.io', 'k')
    await expect(client.getScan('s1')).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledTimes(3)
  }, 10_000)

  it('passes JSON body on POST', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true, status: 201,
      text: async () => JSON.stringify({ id: 's1', target: 'example.com', type: 'WEB', status: 'PENDING', reportUrl: 'x', verificationRequired: false, message: 'ok' }),
    })
    const client = new IntrudRClient('https://intrudr.io', 'k')
    await client.createScan({ target: 'example.com', type: 'WEB', scanMode: 'quick', contractAccepted: true })

    const call = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(call[1].method).toBe('POST')
    expect(JSON.parse(call[1].body)).toEqual({ target: 'example.com', type: 'WEB', scanMode: 'quick', contractAccepted: true })
  })

  it('handles non-JSON error responses gracefully', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false, status: 401,
      text: async () => 'Unauthorized',
    })
    const client = new IntrudRClient('https://intrudr.io', 'k')
    await expect(client.getScan('s1')).rejects.toThrow()
  })
})
