import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { LocalKnowledgeProvider } from '../../src/infrastructure/knowledge/local-knowledge.provider.js';

const kbRoot = resolve(process.cwd(), '..', '..', 'vivook-qa-kb');
const resolver = join(kbRoot, 'scripts', 'resolve_context.py');
type Request = { ticketKey: string; description: string; affectedRepositories: string[]; epicKeys: string[]; tags?: string[] };

const cases: Request[] = [
  { ticketKey: 'AGSVK-NONE', description: '', affectedRepositories: [], epicKeys: [] },
  { ticketKey: 'AGSVK-5447', description: 'doble timbrado CFDI', affectedRepositories: ['vivook-nest-api'], epicKeys: [] },
  { ticketKey: 'AGSVK-5642', description: '', affectedRepositories: [], epicKeys: ['AGSVK-4458'] },
  { ticketKey: 'AGSVK-5858', description: 'facturación CFDI', affectedRepositories: [], epicKeys: [] },
  { ticketKey: 'AGSVK-5190', description: 'calendario de ventas', affectedRepositories: ['vivook-angular', 'vivook-nest-api'], epicKeys: [] },
  { ticketKey: 'AGSVK-NONE', description: 'texto sin coincidencias', affectedRepositories: ['unknown-repository'], epicKeys: ['AGSVK-999999'] },
];

function normalize(context: { documents: Array<{ id: string; path: string; reasons: string[] }>; warnings: string[]; missing: string[]; omitted: string[]; inboxHints: string[] }) {
  return { documents: context.documents.map(({ id, path, reasons }) => ({ id, path, reasons })), warnings: context.warnings.filter(warning => warning !== 'KB Git version unavailable; content fingerprint was used'), missing: context.missing, omitted: context.omitted, inboxHints: context.inboxHints };
}

test('LocalKnowledgeProvider reproduces the read-only Python resolver contract', async (t) => {
  if (!existsSync(resolver)) { t.skip(`KB resolver not found: ${resolver}`); return; }
  const temp = await mkdtemp(join(tmpdir(), 'auto-qa-parity-'));
  try {
    for (const [index, request] of cases.entries()) {
      const input = join(temp, `${index}.json`);
      await writeFile(input, JSON.stringify(request));
      const python = JSON.parse(execFileSync('python', [resolver, '--request', input], { cwd: kbRoot, encoding: 'utf8' })) as ReturnType<typeof normalize>;
      const typescript = await new LocalKnowledgeProvider(kbRoot, Number.MAX_SAFE_INTEGER).resolveContext(request);
      assert.ok(typescript.warnings.includes('KB Git version unavailable; content fingerprint was used'), 'TypeScript must disclose an unverifiable KB Git version');
      assert.deepEqual(normalize(typescript), normalize(python), `resolver mismatch for parity case ${index}`);
    }
  } finally { await rm(temp, { recursive: true, force: true }); }
});
