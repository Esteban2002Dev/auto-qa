import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalKnowledgeProvider } from '../../src/infrastructure/knowledge/local-knowledge.provider.js';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const request = { ticketKey: 'AGSVK-1', description: 'pago', affectedRepositories: ['org/app'], epicKeys: ['AGSVK-1'] };
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'auto-qa-kb-'));
  const files: Record<string, string> = { '00-reglas-qa/r.md': 'rule', '20-proyectos/app.md': 'project', '30-dominios/pay.md': 'domain', '40-epicas/e.md': 'epic', '40-epicas/registro-de-tickets/r.md': 'AGSVK-1', '50-estrategias-prueba/playwright-web/README.md': 'strategy' };
  for (const [path, content] of Object.entries(files)) { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), content); }
  const doc = (id: string, path: string, category: string, extra = {}) => ({ id, path, title: id, category, confidence: 'documented', status: 'current', documented_at: '2026-12-01', sha256: hash(files[path]), ...extra });
  const docs = [doc('rule', '00-reglas-qa/r.md', 'qa-rule'), doc('project', '20-proyectos/app.md', 'project', { projects: ['web-angular'] }), doc('domain', '30-dominios/pay.md', 'domain', { tags: ['pago'] }), doc('epic-1', '40-epicas/e.md', 'epic', { domain: 'payments' }), doc('history', '40-epicas/registro-de-tickets/r.md', 'epic'), doc('strategy', '50-estrategias-prueba/playwright-web/README.md', 'test-strategy')];
  await writeFile(join(root, 'kb-manifest.json'), JSON.stringify({ format_version: '1.0.0', documents: docs, indexes: { by_repository: { app: ['project'] }, by_domain: { payments: ['domain'] } } }));
  return { root, docs };
}
test('selects repository, epic domain, history and strategy deterministically', async () => { const x = await fixture(); try { const a = await new LocalKnowledgeProvider(x.root).resolveContext(request); const b = await new LocalKnowledgeProvider(x.root).resolveContext(request); assert.deepEqual(a.documents.map(d => d.id), b.documents.map(d => d.id)); for (const id of ['project', 'domain', 'epic-1', 'history', 'strategy']) assert.ok(a.documents.some(d => d.id === id)); assert.ok(a.contentFingerprint); } finally { await rm(x.root, { recursive: true, force: true }); } });
test('fails safely for invalid manifest, hash mismatch, unsafe and missing files', async () => { const x = await fixture(); try { await writeFile(join(x.root, 'kb-manifest.json'), 'invalid'); await assert.rejects(new LocalKnowledgeProvider(x.root).resolveContext(request)); await writeFile(join(x.root, 'kb-manifest.json'), JSON.stringify({ format_version: '1', documents: [{ ...x.docs[0], path: '../escape.md' }], indexes: { by_repository: {}, by_domain: {} } })); await assert.rejects(new LocalKnowledgeProvider(x.root).resolveContext(request), /unsafe/); await writeFile(join(x.root, 'kb-manifest.json'), JSON.stringify({ format_version: '1', documents: [{ ...x.docs[0], sha256: 'bad' }], indexes: { by_repository: {}, by_domain: {} } })); await assert.rejects(new LocalKnowledgeProvider(x.root).resolveContext(request), /integrity/); } finally { await rm(x.root, { recursive: true, force: true }); } });
test('omits whole documents when budget is exhausted', async () => { const x = await fixture(); try { const context = await new LocalKnowledgeProvider(x.root, 1).resolveContext(request); assert.ok(context.omitted.length > 0); assert.ok(context.documents.every(document => document.content === undefined)); } finally { await rm(x.root, { recursive: true, force: true }); } });

test('fails safely when the KB directory or a selected document is absent', async () => {
  const missing = join(tmpdir(), `auto-qa-no-kb-${Date.now()}`);
  await assert.rejects(new LocalKnowledgeProvider(missing).resolveContext(request));
  const x = await fixture();
  try {
    await writeFile(join(x.root, 'kb-manifest.json'), JSON.stringify({ format_version: '1', documents: [{ ...x.docs[0], path: 'missing.md' }], indexes: { by_repository: {}, by_domain: {} } }));
    await assert.rejects(new LocalKnowledgeProvider(x.root).resolveContext(request));
  } finally { await rm(x.root, { recursive: true, force: true }); }
});

test('rejects absolute manifest paths and symlink escapes', async (t) => {
  const x = await fixture();
  try {
    await writeFile(join(x.root, 'kb-manifest.json'), JSON.stringify({ format_version: '1', documents: [{ ...x.docs[0], path: 'C:/outside.md' }], indexes: { by_repository: {}, by_domain: {} } }));
    await assert.rejects(new LocalKnowledgeProvider(x.root).resolveContext(request), /unsafe/);
    const outside = join(tmpdir(), `auto-qa-outside-${Date.now()}.md`);
    await writeFile(outside, 'outside');
    try { await symlink(outside, join(x.root, 'linked.md'), 'file'); } catch { t.skip('The current Windows account cannot create symlinks'); return; }
    await writeFile(join(x.root, 'kb-manifest.json'), JSON.stringify({ format_version: '1', documents: [{ ...x.docs[0], path: 'linked.md', sha256: hash('outside') }], indexes: { by_repository: {}, by_domain: {} } }));
    await assert.rejects(new LocalKnowledgeProvider(x.root).resolveContext(request), /symlink escapes root/);
  } finally { await rm(x.root, { recursive: true, force: true }); }
});

test('uses a deterministic content fingerprint without Git metadata', async () => {
  const x = await fixture();
  try {
    const first = await new LocalKnowledgeProvider(x.root).resolveContext(request);
    const second = await new LocalKnowledgeProvider(x.root).resolveContext(request);
    assert.equal(first.kbVersion, 'desconocida');
    assert.equal(first.contentFingerprint, second.contentFingerprint);
    assert.ok(first.warnings.includes('KB Git version unavailable; content fingerprint was used'));
  } finally { await rm(x.root, { recursive: true, force: true }); }
});
