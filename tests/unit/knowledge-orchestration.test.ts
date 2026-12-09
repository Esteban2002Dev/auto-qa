import test from 'node:test';
import assert from 'node:assert/strict';
import { QaOrchestrator } from '../../src/application/services/qa-orchestrator.js';
import { validAudit } from '../fixtures/audit.js';

const issue = { key: 'QA-1', summary: 'Example', description: 'https://github.com/a/b/pull/1', status: null, type: null, priority: null, parentKey: null, metadata: {} };
const tracker = { getIssue: async () => issue, getComments: async () => [], getParentIssue: async () => null };
const pr = { id: '1', provider: 'github', repository: 'a/b', title: 'Example PR', description: null, sourceBranch: 'feature', targetBranch: 'main', commitSha: 'abc123', changedFiles: [], url: 'https://github.com/a/b/pull/1' };
const storage = { save: async () => ({ jsonPath: '', markdownPath: '' }) };
const executor = { execute: async () => [] };

test('sends only delivered knowledge documents to Claude and keeps the same trace in the report', async () => {
  const knowledge = { kbVersion: 'content-fingerprint', contentFingerprint: 'abc', formatVersion: '1', documents: [{ id: 'verified', path: 'rules.md', title: 'Verified', category: 'qa-rule', confidence: 'documented' as const, status: 'current' as const, documentedAt: null, verifiedAt: null, sha256: 'hash', reasons: ['regla QA transversal'], sources: [], content: 'reference only' }], warnings: [], missing: ['manual review'], omitted: ['large.md'], inboxHints: [] };
  let captured = '';
  const app = new QaOrchestrator(tracker, { getPullRequest: async () => pr }, { audit: async input => { captured = input.context; return validAudit(); } }, executor, storage, undefined, 'es', {}, undefined, undefined, { resolveContext: async () => knowledge });
  const result = await app.audit('QA-1');
  assert.match(captured, /reference only/);
  const delivered = JSON.parse(captured).knowledgeContext;
  assert.deepEqual(delivered.documents.map((document: { id: string }) => document.id), ['verified']);
  assert.deepEqual(delivered.omitted, ['large.md']);
  assert.deepEqual(result.report.knowledgeContext, knowledge);
});

test('rejects invalid knowledge before Claude and preserves a limitation', async () => {
  let captured = '';
  const app = new QaOrchestrator(tracker, { getPullRequest: async () => pr }, { audit: async input => { captured = input.context; return validAudit(); } }, executor, storage, undefined, 'es', {}, undefined, undefined, { resolveContext: async () => { throw new Error('KB integrity check failed: altered'); } });
  const result = await app.audit('QA-1');
  assert.doesNotMatch(captured, /knowledgeContext/);
  assert.equal(result.report.knowledgeContext, undefined);
  assert.ok(result.report.limitations.some(value => value.includes('KB integrity check failed')));
});
