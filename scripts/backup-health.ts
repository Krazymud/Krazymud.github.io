import { appendFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const hour = 3600_000
const windowMs = 48 * hour
type Run = {
  id: number; head_branch: string; status: string; conclusion: string | null
  created_at: string; updated_at: string
}

// A run without a new commit is still a verified backup. Include any current
// gap and clip the first gap to the observation window.
export function backupHealth(runs: Run[], now: number) {
  const start = now - windowMs
  const unique = new Map(runs.filter(r => r.head_branch === 'master').map(r => [r.id, r]))
  const finished = [...unique.values()].filter(r => r.status === 'completed'
    && Date.parse(r.updated_at) <= now && Date.parse(r.updated_at) >= start)
  const successes = finished.filter(r => r.conclusion === 'success')
    .map(r => Date.parse(r.updated_at)).sort((a, b) => a - b)
  const last = successes.at(-1)
  let previous = start, longest = 0
  for (const time of [...successes, now]) {
    longest = Math.max(longest, time - previous)
    previous = time
  }
  return { successes: successes.length, failed: finished.filter(r => r.conclusion === 'failure').length,
    last, ageMs: last === undefined ? undefined : now - last, longestMs: longest }
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY || 'Krazymud/Krazymud.github.io'
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw Error('Invalid repository')
  const now = Date.now()
  const runs: Run[] = []
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json' }
  if (process.env.GITHUB_TOKEN) headers.authorization = 'Bearer ' + process.env.GITHUB_TOKEN
  for (let page = 1; page <= 5; page++) {
    const url = new URL('https://api.github.com/repos/' + repo + '/actions/workflows/vault-backup.yml/runs')
    url.search = new URLSearchParams({ branch: 'master', per_page: '100', page: String(page) }).toString()
    const res = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(15000) })
    if (!res.ok) throw Error('Backup history HTTP ' + res.status)
    const { workflow_runs: rows } = await res.json() as { workflow_runs: Run[] }
    if (!Array.isArray(rows)) throw Error('Missing backup history')
    runs.push(...rows)
    if (rows.length < 100 || Date.parse(rows.at(-1)!.created_at) < now - windowMs - hour) break
    if (page === 5) throw Error('Backup history truncated')
  }
  const result = backupHealth(runs, now)
  const minutes = (ms: number) => Math.floor(ms / 60000) + ' min'
  const last = result.last === undefined ? 'none in 48h' : new Date(result.last).toISOString()
  const lines = [
    '### Vault backups over the last 48 hours',
    '- Successful runs ' + result.successes + ', failed runs ' + result.failed,
    '- Last completed success (UTC) ' + last,
    '- Longest gap, including the current wait, ' + minutes(result.longestMs),
  ]
  console.log(lines.join('\n'))
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n')
  if (result.ageMs === undefined || result.ageMs > hour) {
    console.warn('::warning::More than one hour since the previous successful backup. Inspect run history.')
  }
}

const entry = process.argv[1]
if (entry && import.meta.url === pathToFileURL(entry).href) {
  main().catch((error: Error) => { console.error(error.message); process.exitCode = 1 })
}
