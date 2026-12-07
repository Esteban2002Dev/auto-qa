import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { QaOrchestrator } from '../../src/application/services/qa-orchestrator.js';
import { JiraWebhookPayloadSchema, JiraWebhookService } from '../../src/application/services/jira-webhook-service.js';
import { TestRegistry } from '../../src/application/test-registry.js';
import { PlaywrightAdapter } from '../../src/infrastructure/executors/playwright.adapter.js';
import { FilesystemReportAdapter } from '../../src/infrastructure/persistence/filesystem-report.adapter.js';
import { SqliteWebhookHistoryAdapter } from '../../src/infrastructure/persistence/sqlite-webhook-history.adapter.js';
import { integrationAudit, integrationIssue, integrationParent, integrationPr, integrationRegisteredTest } from '../fixtures/execution-integration.js';

const waitFor = async <T>(read: () => T | null, timeoutMs = 30_000): Promise<T> => { const deadline = Date.now() + timeoutMs; while (Date.now() < deadline) { const value = read(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)); } throw new Error('Timed out waiting for local webhook worker'); };

test('executes a registered Playwright test from a simulated Jira webhook and persists scenario evidence', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'auto-qa-integration-'));
  const reports = new FilesystemReportAdapter(join(directory, 'reports'));
  const persisted = new SqliteWebhookHistoryAdapter(join(directory, 'queue.sqlite')); let queuedId = '';
  const history = { recordEvent: (...args: Parameters<typeof persisted.recordEvent>) => persisted.recordEvent(...args), enqueue: (job: Parameters<typeof persisted.enqueue>[0]) => { queuedId = job.id; return persisted.enqueue(job); }, claimNext: () => persisted.claimNext(), complete: (...args: Parameters<typeof persisted.complete>) => persisted.complete(...args), recoverAbandoned: () => persisted.recoverAbandoned(), close: () => persisted.close() };
  const tracker = { getIssue: async (key: string) => key === integrationParent.key ? integrationParent : integrationIssue, getComments: async () => [], getParentIssue: async () => integrationParent, getLatestStatusTransition: async () => ({ id: 'local-transition-1', occurredAt: '2026-12-06T00:00:00.000Z' }) };
  const source = { getPullRequest: async () => integrationPr };
  const ai = { audit: async () => integrationAudit };
  const orchestrator = new QaOrchestrator(tracker, source, ai, new PlaywrightAdapter(process.cwd(), 30_000), reports, undefined, 'es', {}, new TestRegistry([integrationRegisteredTest]), { environment: 'local', environmentAuthorized: true });
  const service = new JiraWebhookService(tracker, history, { mode: 'execute', projectKey: 'AGSVK', status: 'Por revisar', assigneeAccountIds: ['qa-local'], commandAllowedAccountIds: [] }, orchestrator, reports);
  const raw = Buffer.from(JSON.stringify({ source: 'atlassian_studio', event: 'issue_updated', issueKey: integrationIssue.key, issueId: 'local-1' }));
  try {
    const payload = JiraWebhookPayloadSchema.parse(JSON.parse(raw.toString()));
    assert.deepEqual(await service.accept(payload, raw, 'local-delivery-1'), { accepted: true, duplicate: false, reason: 'audit queued' });
    assert.equal((await service.accept(payload, raw, 'local-delivery-1')).duplicate, true);
    const finalJob = await waitFor(() => { const candidate = persisted.getJob(queuedId); return candidate?.status === 'RUNNING' || !candidate?.reportPath ? null : candidate; });
    assert.ok(finalJob.reportPath);
    const report = JSON.parse(await readFile(finalJob.reportPath!, 'utf8'));
    await access(finalJob.reportPath!.replace(/\.json$/, '.md'));
    assert.equal(finalJob.status, 'COMPLETED', `${report.limitations.join('\n')}\n${JSON.stringify(report.testResults)}`);
    assert.equal(report.executionStatus, 'COMPLETED');
    assert.notEqual(report.qaVerdict, 'READY');
    assert.equal(report.humanReviewRequired, true);
    assert.equal(report.testScenarios.find((scenario: { id: string }) => scenario.id === 'TS-LOCAL-READ').executionStatus, 'PASSED');
    assert.equal(report.testScenarios.find((scenario: { id: string }) => scenario.id === 'TS-LOCAL-UNCOVERED').executionStatus, 'NOT_EXECUTED');
    assert.equal(report.testResults[0].scenarioId, 'TS-LOCAL-READ');
    assert.equal(report.testResults[0].testId, 'LOCAL_READ_DEMO');
    assert.ok(report.evidence.length > 0);
    await access(report.evidence[0].path);
    assert.equal(report.executionPlan.selected[0].confidence, 'HIGH');
    assert.deepEqual(report.executionPlan.uncoveredScenarioIds, ['TS-LOCAL-UNCOVERED']);
  } finally { history.close(); await rm(directory, { recursive: true, force: true }); }
});
