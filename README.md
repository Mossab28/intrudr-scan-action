# IntrudR Security Scan — GitHub Action

[![CI](https://github.com/Mossab28/intrudr-scan-action/actions/workflows/test.yml/badge.svg)](https://github.com/Mossab28/intrudr-scan-action/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

Run an [IntrudR](https://intrudr.io) AI-powered security scan on every pull request. Find secrets, SQL injection, XSS, RLS gaps and chain-of-exploits **before they merge**.

The action calls the IntrudR public API, waits for the scan to finish, and posts the results back as a PR comment with a link to the full report.

> ⚠️ **API access is a Hunter feature.** Sign up at [intrudr.io](https://intrudr.io) and upgrade to Hunter ($49/mo) or Arsenal ($99/mo) to generate an API key.

---

## Quick start

**1.** Create an API key at [intrudr.io/settings/api-keys](https://intrudr.io/settings/api-keys).

**2.** Add it as a repo secret in GitHub: *Settings → Secrets and variables → Actions → New repository secret* → name `INTRUDR_API_KEY`.

**3.** Create `.github/workflows/security.yml`:

```yaml
name: IntrudR Security Scan
on:
  pull_request:
    branches: [main]

jobs:
  scan:
    runs-on: ubuntu-latest
    permissions:
      pull-requests: write   # required to post the result comment
    steps:
      - uses: Mossab28/intrudr-scan-action@v1
        with:
          api-key: ${{ secrets.INTRUDR_API_KEY }}
          target: https://staging.your-site.com
```

That's it. On every PR, IntrudR scans your staging URL and comments with the score + findings.

---

## What it does

1. Calls `POST /api/v1/scans` on your IntrudR account (consumes credits from your plan).
2. Polls the scan until it finishes (max 15 min).
3. Posts a comment on the PR with the score, severity breakdown, and top findings.
4. Sets GitHub Action outputs (`score`, `findings-count`, `report-url`, ...).
5. Fails the workflow if the score drops below `min-score` or if any finding at `fail-on` severity is detected.

A single PR comment is *updated* on every commit — no spam, same UX as Snyk or Codecov.

---

## Inputs

| Name | Description | Default |
|------|-------------|---------|
| `api-key` | **Required.** IntrudR API key. Use a repo secret. | — |
| `target` | **Required.** URL or hostname to scan. | — |
| `type` | Scan scope: `WEB`, `INFRA`, or `FULL`. `INFRA`/`FULL` require Hunter+. | `WEB` |
| `scan-mode` | Scan depth: `quick`, `full` (Deep mode, Hunter+), or `custom`. | `quick` |
| `min-score` | Minimum security score (0-100). Fails the workflow if below. | `70` |
| `fail-on` | Fail if any finding at this severity: `critical`, `high`, `medium`, `low`, `none`. | `critical` |
| `wait-for-completion` | If `false`, fire-and-forget: create the scan and exit. | `true` |
| `comment-on-pr` | Post a comment on the PR with the results. | `true` |
| `api-url` | IntrudR API base URL. Override for self-hosted. | `https://intrudr.io` |
| `github-token` | Token used to post the comment. | `${{ github.token }}` |

## Outputs

| Name | Description |
|------|-------------|
| `scan-id` | IntrudR scan ID. |
| `score` | Security score from 0 to 100. |
| `status` | Final scan status (`DONE`, `FAILED`, `PENDING`). |
| `findings-count` | Total number of vulnerabilities found. |
| `critical-findings` | Number of critical-severity findings. |
| `high-findings` | Number of high-severity findings. |
| `report-url` | URL to the full report on intrudr.io. |

---

## Examples

### Fail on any high-severity finding

```yaml
- uses: Mossab28/intrudr-scan-action@v1
  with:
    api-key: ${{ secrets.INTRUDR_API_KEY }}
    target: https://staging.acme.com
    fail-on: high
    min-score: 80
```

### Deep scan on Hunter

```yaml
- uses: Mossab28/intrudr-scan-action@v1
  with:
    api-key: ${{ secrets.INTRUDR_API_KEY }}
    target: https://staging.acme.com
    type: FULL
    scan-mode: full   # Deep mode
```

### Fire-and-forget (don't block CI)

```yaml
- uses: Mossab28/intrudr-scan-action@v1
  with:
    api-key: ${{ secrets.INTRUDR_API_KEY }}
    target: https://staging.acme.com
    wait-for-completion: false
```

### Use outputs in later steps

```yaml
- id: scan
  uses: Mossab28/intrudr-scan-action@v1
  with:
    api-key: ${{ secrets.INTRUDR_API_KEY }}
    target: https://staging.acme.com

- name: Slack notify on bad score
  if: steps.scan.outputs.critical-findings > 0
  run: |
    curl -X POST $SLACK_WEBHOOK -d "{\"text\":\"⚠️ ${{ steps.scan.outputs.critical-findings }} critical findings on PR #${{ github.event.pull_request.number }} — ${{ steps.scan.outputs.report-url }}\"}"
```

---

## Permissions

Add this to your workflow if you want PR comments (default ON):

```yaml
permissions:
  pull-requests: write
```

Without it, the action will warn and skip the comment — scan and outputs still work.

---

## Credits and rate limits

Each scan consumes credits from your IntrudR plan:

| Scan | Credits |
|------|---------|
| WEB quick | 2 |
| INFRA quick | 3 |
| FULL quick | 4 |
| Deep mode (any scope) | 5 |

Plans:

| Plan | Credits / month | API rate limit | Concurrent scans |
|------|-----------------|----------------|------------------|
| Hunter | 15 | 10 req/min | 1 |
| Arsenal | 50 | 30 req/min | Unlimited |

Track usage at [intrudr.io/billing](https://intrudr.io/billing). Top-up credits available at $15 / 20 credits.

---

## Versioning

We follow [semver](https://semver.org/) and publish:

- `@v1` — moving tag, follows the latest `v1.x.x`. **Recommended for most users.**
- `@v1.2.3` — exact version, immutable. Pin if you need full reproducibility.
- `@main` — bleeding edge, untested. Don't use in production.

---

## Troubleshooting

**`401 Missing or invalid API key`** — regenerate at [intrudr.io/settings/api-keys](https://intrudr.io/settings/api-keys) and update the secret.

**`402 API access requires Hunter`** — your IntrudR account is on Recon (free). Upgrade at [intrudr.io/pricing](https://intrudr.io/pricing).

**`402 Insufficient credits`** — you've used up your monthly credits. Top up or upgrade.

**`Target verification required`** — first scan on a new domain needs DNS-TXT or file verification. Open the report URL the action printed and complete the challenge, then re-run.

**`Timed out after 15 minutes`** — large scans or Deep mode can exceed 15 min. Use `wait-for-completion: false` and follow the report URL in a browser.

---

## License

MIT — see [LICENSE](LICENSE).

Built by [IntrudR](https://intrudr.io).
