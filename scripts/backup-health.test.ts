// @vitest-environment node
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { parse } from 'yaml'
import { backupHealth } from './backup-health.ts'

const now = Date.parse('2026-01-03T00:00:00Z')
const hour = 3600_000
function run(id: number, ago: number, conclusion = 'success') {
  const date = new Date(now - hour * ago).toISOString()
  return { id, head_branch: 'master', status: 'completed', conclusion, created_at: date, updated_at: date }
}

it('measures actual success gaps, even if failed runs are in between', () => {
  const rows = [run(1, 40), run(2, 26, 'failure'), run(3, 10), run(3, 10), run(4, 3),
    { ...run(5, 1), status: 'in_progress' }, { ...run(6, 18), head_branch: 'other' }, run(7, 50)]
  expect(backupHealth(rows, now)).toEqual({
    successes: 3, failed: 1, last: now - 3 * hour, ageMs: 3 * hour, longestMs: 30 * hour,
  })
})

it('accounts for missed schedules, including when no jobs finish', () => {
  expect(backupHealth([], now)).toMatchObject({ successes: 0, last: undefined, longestMs: 48 * hour })
  expect(backupHealth([run(1, 47), run(2, 38)], now)).toMatchObject({ longestMs: 38 * hour, ageMs: 38 * hour })
})

it('keeps the backup job serialized, scoped to master, and guarded against concurrent vault writes', () => {
  const workflow = parse(readFileSync('.github/workflows/vault-backup.yml', 'utf8'))
  expect(workflow.on.schedule).toEqual([{ cron: '8,23,38,53 * * * *' }])
  expect(workflow.on).toHaveProperty('workflow_dispatch')
  expect(workflow.concurrency).toEqual({ group: 'vault-backup', 'cancel-in-progress': false })
  const job = workflow.jobs.backup
  expect(job.if).toBe("github.ref == 'refs/heads/master'")
  const scripts = job.steps.map((s: { run?: string }) => s.run).join('\n')
  expect(scripts).toContain('node scripts/backup-vault-from-cos.ts --require-vault')
  expect(scripts).toContain('git diff --quiet HEAD^ FETCH_HEAD -- public/vault')
  expect(scripts).not.toMatch(/--force|--prune|npm ci/)
  expect(scripts).toContain('node scripts/backup-health.ts')
})
