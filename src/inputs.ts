import * as core from '@actions/core'
import type { Severity } from './types.js'

export interface ActionInputs {
  apiKey: string
  target: string
  type: 'WEB' | 'INFRA' | 'FULL'
  scanMode: 'quick' | 'full' | 'custom'
  minScore: number | null
  failOn: Severity | 'none'
  waitForCompletion: boolean
  commentOnPr: boolean
  apiUrl: string
  githubToken: string
}

const VALID_TYPES = ['WEB', 'INFRA', 'FULL'] as const
const VALID_MODES = ['quick', 'full', 'custom'] as const
const VALID_FAIL_ON = ['critical', 'high', 'medium', 'low', 'none'] as const

/**
 * Read + validate every input. Throws on misconfiguration so we fail
 * fast with a readable message instead of getting a cryptic 400 from
 * the API later. Strips trailing slashes from api-url so we don't
 * end up with `//api/v1/scans` URLs.
 */
export function readInputs(): ActionInputs {
  const apiKey = required('api-key')
  // Mask the key in every subsequent log line — including command echoes
  // and crash dumps. Belt-and-braces because GitHub already masks
  // values pulled from secrets, but this catches misuse where someone
  // pastes it as a literal `with:` value.
  core.setSecret(apiKey)

  const target = required('target')
  if (!/^https?:\/\//.test(target) && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(target)) {
    throw new InputError(`target must be a URL or hostname, got: ${target}`)
  }

  const type = oneOf('type', VALID_TYPES, 'WEB')
  const scanMode = oneOf('scan-mode', VALID_MODES, 'quick')

  const minScoreRaw = core.getInput('min-score')
  let minScore: number | null = null
  if (minScoreRaw.trim() !== '') {
    const n = Number(minScoreRaw)
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      throw new InputError(`min-score must be a number between 0 and 100, got: ${minScoreRaw}`)
    }
    minScore = n
  }

  const failOn = oneOf('fail-on', VALID_FAIL_ON, 'critical')

  const waitForCompletion = (core.getInput('wait-for-completion') || 'true').toLowerCase() === 'true'
  const commentOnPr = (core.getInput('comment-on-pr') || 'true').toLowerCase() === 'true'

  const apiUrl = (core.getInput('api-url') || 'https://intrudr.io').replace(/\/+$/, '')
  const githubToken = core.getInput('github-token') || ''

  return {
    apiKey, target, type, scanMode,
    minScore, failOn,
    waitForCompletion, commentOnPr,
    apiUrl, githubToken,
  }
}

export class InputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InputError'
  }
}

function required(name: string): string {
  const v = core.getInput(name, { required: true }).trim()
  if (!v) throw new InputError(`${name} is required`)
  return v
}

function oneOf<T extends readonly string[]>(
  name: string,
  allowed: T,
  fallback: T[number],
): T[number] {
  const raw = (core.getInput(name) || '').trim() || fallback
  if (!allowed.includes(raw as T[number])) {
    throw new InputError(`${name} must be one of [${allowed.join(', ')}], got: ${raw}`)
  }
  return raw as T[number]
}
