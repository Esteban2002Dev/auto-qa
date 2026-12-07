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
export interface KnowledgeContext { version: string; requirements: string[]; modules: string[]; }
export interface KnowledgeProvider { getContext(ticketKey: string): Promise<KnowledgeContext>; }
export type AuditScenario = StructuredAudit['testScenarios'][number];
