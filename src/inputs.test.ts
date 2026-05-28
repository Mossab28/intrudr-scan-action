import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { readInputs, InputError } from './inputs.js'

const ORIGINAL_ENV = { ...process.env }

// @actions/core reads inputs from `INPUT_<NAME>` env vars: spaces are
// replaced with underscores, dashes are KEPT (and the whole thing is
// uppercased). So input "api-key" becomes env var INPUT_API-KEY.
function setInput(name: string, value: string): void {
  process.env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`] = value
}

describe('readInputs', () => {
  beforeEach(() => {
    for (const k of Object.keys(process.env)) {
      if (k.startsWith('INPUT_')) delete process.env[k]
    }
  })

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV }
  })

  it('throws when api-key is missing', () => {
    setInput('target', 'https://example.com')
    expect(() => readInputs()).toThrow()
  })

  it('throws when target is missing', () => {
    setInput('api-key', 'intrudr_sk_abc')
    expect(() => readInputs()).toThrow()
  })

  it('throws when target is neither URL nor hostname', () => {
    setInput('api-key', 'intrudr_sk_abc')
    setInput('target', 'not a url')
    expect(() => readInputs()).toThrow(InputError)
  })

  it('accepts a hostname target', () => {
    setInput('api-key', 'intrudr_sk_abc')
    setInput('target', 'example.com')
    const inputs = readInputs()
    expect(inputs.target).toBe('example.com')
  })

  it('accepts an https URL target', () => {
    setInput('api-key', 'intrudr_sk_abc')
    setInput('target', 'https://example.com/path')
    const inputs = readInputs()
    expect(inputs.target).toBe('https://example.com/path')
  })

  it('defaults to WEB / quick / min-score=70 (when empty) / fail-on=critical', () => {
    setInput('api-key', 'intrudr_sk_abc')
    setInput('target', 'https://example.com')
    const inputs = readInputs()
    expect(inputs.type).toBe('WEB')
    expect(inputs.scanMode).toBe('quick')
    expect(inputs.failOn).toBe('critical')
    expect(inputs.waitForCompletion).toBe(true)
  })

  it('rejects invalid type', () => {
    setInput('api-key', 'intrudr_sk_abc')
    setInput('target', 'https://example.com')
    setInput('type', 'NUCLEAR')
    expect(() => readInputs()).toThrow(InputError)
  })

  it('rejects min-score outside 0-100', () => {
    setInput('api-key', 'intrudr_sk_abc')
    setInput('target', 'https://example.com')
    setInput('min-score', '150')
    expect(() => readInputs()).toThrow(InputError)
  })

  it('strips trailing slashes from api-url', () => {
    setInput('api-key', 'intrudr_sk_abc')
    setInput('target', 'https://example.com')
    setInput('api-url', 'https://intrudr.io//')
    const inputs = readInputs()
    expect(inputs.apiUrl).toBe('https://intrudr.io')
  })

  it('parses wait-for-completion=false correctly', () => {
    setInput('api-key', 'intrudr_sk_abc')
    setInput('target', 'https://example.com')
    setInput('wait-for-completion', 'false')
    const inputs = readInputs()
    expect(inputs.waitForCompletion).toBe(false)
  })

  it('accepts min-score=null (empty string)', () => {
    setInput('api-key', 'intrudr_sk_abc')
    setInput('target', 'https://example.com')
    setInput('min-score', '')
    const inputs = readInputs()
    expect(inputs.minScore).toBeNull()
  })
})
