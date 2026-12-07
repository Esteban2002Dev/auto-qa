import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import type { KnowledgeContext, KnowledgeDocument, KnowledgeProvider } from '../../domain/execution.js';

type ManifestDocument = Omit<KnowledgeDocument, 'reasons' | 'sources' | 'documentedAt' | 'verifiedAt'> & { documented_at?: string; verified_at?: string; source_refs?: string[]; tags?: string[]; keywords?: string[]; projects?: string[]; domain?: string };
type Manifest = { format_version: string; documents: ManifestDocument[]; indexes: { by_repository: Record<string, string[]>; by_domain: Record<string, string[]> } };
const norm = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const body = (value: string) => value.replace(/^---[\s\S]*?---\s*/, '');
export class LocalKnowledgeProvider implements KnowledgeProvider {
  constructor(private readonly directory: string, private readonly maxChars = 120_000) {}
  async resolveContext(request: { ticketKey: string; description: string; affectedRepositories: string[]; epicKeys: string[]; tags?: string[] }): Promise<KnowledgeContext> {
    const root = resolve(this.directory); await stat(root); const manifest = JSON.parse(await readFile(join(root, 'kb-manifest.json'), 'utf8')) as Manifest;
    const selected = new Map<string, { doc: ManifestDocument; reasons: string[] }>(); const warnings: string[] = []; const missing: string[] = [];
    const pick = (doc: ManifestDocument, reason: string) => { const found = selected.get(doc.id) ?? { doc, reasons: [] }; found.reasons.push(reason); selected.set(doc.id, found); };
    for (const doc of manifest.documents) if ((doc.category === 'qa-rule' && doc.status !== 'deprecated') || ['plat-ambientes', 'plat-arquitectura-general', 'data-entornos-autorizados', 'data-fixtures-publicables'].includes(doc.id)) pick(doc, doc.category === 'qa-rule' ? 'regla QA transversal' : 'contexto base de plataforma');
    const projects = new Set<string>();
    for (const repository of request.affectedRepositories) { const short = repository.split('/').pop()!.toLowerCase(); const ids = manifest.indexes.by_repository[short]; if (!ids) { missing.push(`repositorio sin documento en 20-proyectos: ${repository}`); continue; } for (const id of ids) { const doc = manifest.documents.find(item => item.id === id)!; pick(doc, `repositorio afectado ${repository}`); doc.projects?.forEach(project => projects.add(project)); } }
    const text = norm([request.description, ...(request.tags ?? [])].join(' '));
    for (const doc of manifest.documents) { if (['inbox', 'meta', 'skill'].includes(doc.category)) continue; const keys = (doc.category === 'project' ? doc.keywords : [...(doc.tags ?? []), ...(doc.keywords ?? [])]) ?? []; const hits = keys.filter(key => { const value = norm(key); return value.length >= 3 && text.includes(value); }); if (hits.length && ['domain', 'platform', 'project', 'qa-data'].includes(doc.category)) { pick(doc, `coincide con: ${hits.slice(0, 5).join(', ')}`); doc.projects?.forEach(project => projects.add(project)); } }
    for (const epic of request.epicKeys) { const number = epic.replace(/\D/g, ''); const docs = manifest.documents.filter(doc => doc.category === 'epic' && number && doc.id.includes(number)); if (!docs.length) missing.push(`épica sin documento en 40-epicas: ${epic}`); for (const doc of docs) pick(doc, `épica ${epic}`); }
    const docs: KnowledgeDocument[] = []; let used = 0; const omitted: string[] = [];
    for (const { doc, reasons } of [...selected.values()].sort((a, b) => a.doc.path.localeCompare(b.doc.path))) { const raw = await readFile(join(root, doc.path), 'utf8'); const content = body(raw); const item: KnowledgeDocument = { id: doc.id, path: doc.path, title: doc.title, category: doc.category, confidence: doc.confidence, status: doc.status, documentedAt: doc.documented_at ?? null, verifiedAt: doc.verified_at ?? null, sha256: createHash('sha256').update(raw).digest('hex'), reasons, sources: doc.source_refs ?? [] }; if (doc.status === 'conflict' || doc.status === 'requires-validation' || doc.status === 'historical') warnings.push(`${doc.id}: status ${doc.status}`); if (used + content.length <= this.maxChars) { item.content = content; used += content.length; docs.push(item); } else { docs.push(item); omitted.push(doc.path); } }
    for (const doc of manifest.documents) if (!selected.has(doc.id) && !['meta', 'skill', 'inbox'].includes(doc.category)) omitted.push(doc.path);
    const inboxHints: string[] = []; for (const doc of manifest.documents.filter(item => item.category === 'inbox')) { const raw = await readFile(join(root, doc.path), 'utf8'); if (raw.includes(request.ticketKey)) inboxHints.push(doc.path); }
    const kbVersion = (() => { try { const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim(); return sha + (dirty ? '+cambios-locales' : ''); } catch { return 'desconocida'; } })();
    return { kbVersion, formatVersion: manifest.format_version, documents: docs, warnings, missing, omitted: [...new Set(omitted)].sort(), inboxHints };
  }
}
