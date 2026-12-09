import type { StructuredAudit } from './audit-contract.js';

export type TestExecutorKind = 'PLAYWRIGHT' | 'API' | 'CODE_REVIEW';
export type TestAccess = 'READ_ONLY' | 'WRITE';
export interface RegisteredTest {
  id: string;
  executor: TestExecutorKind;
  domain: string;
  repositories: string[];
  modules: string[];
  affectedPathPatterns: string[];
  requirementIds: string[];
  access: TestAccess;
  environment: string;
  fixtures: string[];
  autoApproved: boolean;
  file?: string;
  title?: string;
  project?: string;
}
export type SelectionConfidence = 'HIGH' | 'MEDIUM' | 'NONE';
export interface PlannedTest { scenarioId: string; testId: string; confidence: SelectionConfidence; reasons: string[]; status: 'AUTHORIZED' | 'BLOCKED'; blockReason?: string; }
export interface ExecutionPlan { contextVersion: string; selected: PlannedTest[]; uncoveredScenarioIds: string[]; blocked: PlannedTest[]; requiredAuthorizations: string[]; }
export interface ExecutionPolicyContext { environment: string; environmentAuthorized: boolean; writeAuthorization?: { environments: string[]; fixtures: string[]; operations: string[] }; }
export interface KnowledgeDocument { id: string; path: string; title: string; category: string; confidence: string; status: string; documentedAt: string | null; verifiedAt: string | null; sha256: string; reasons: string[]; sources: string[]; content?: string; }
export interface KnowledgeContext { kbVersion: string; contentFingerprint?: string; formatVersion: string; documents: KnowledgeDocument[]; warnings: string[]; missing: string[]; omitted: string[]; inboxHints: string[]; }
export interface KnowledgeProvider { resolveContext(request: { ticketKey: string; description: string; affectedRepositories: string[]; epicKeys: string[]; tags?: string[] }): Promise<KnowledgeContext>; }
export type AuditScenario = StructuredAudit['testScenarios'][number];
