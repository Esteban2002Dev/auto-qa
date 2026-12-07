import type { PullRequest } from '../../domain/entities.js';
import type { AuditScenario, ExecutionPlan, ExecutionPolicyContext, PlannedTest } from '../../domain/execution.js';
import { TestRegistry } from '../test-registry.js';
import { SafeExecutionPolicy } from './safe-execution-policy.js';

const pathMatches = (pattern: string, path: string) => pattern.endsWith('*') ? path.startsWith(pattern.slice(0, -1)) : pattern === path;
export class TestSelectionEngine {
  constructor(private readonly registry: TestRegistry, private readonly policy: SafeExecutionPolicy) {}
  select(input: { scenarios: AuditScenario[]; pullRequests: PullRequest[]; contextVersion: string; policy: ExecutionPolicyContext }): ExecutionPlan {
    const changed = input.pullRequests.flatMap(pr => pr.changedFiles.map(file => file.path));
    const selected: PlannedTest[] = []; const blocked: PlannedTest[] = []; const uncoveredScenarioIds: string[] = [];
    for (const scenario of input.scenarios) {
      const candidates = this.registry.all().map(test => {
        const req = scenario.relatedRequirementIds.filter(id => test.requirementIds.includes(id));
        const paths = changed.filter(path => test.affectedPathPatterns.some(pattern => pathMatches(pattern, path)));
        // A title is intentionally never selection evidence.
        // Path-only selection is allowed only for tests that deliberately have no
        // requirement mapping. A test mapped to REQ-A must not silently approve REQ-B.
        const eligible = req.length > 0 || (test.requirementIds.length === 0 && paths.length > 0);
        const confidence = !eligible ? 'NONE' as const : req.length > 0 && paths.length > 0 ? 'HIGH' as const : 'MEDIUM' as const;
        return { test, reasons: [...req.map(id => `requirement:${id}`), ...paths.map(path => `path:${path}`)], confidence };
      }).filter(candidate => candidate.confidence !== 'NONE');
      if (!candidates.length) { uncoveredScenarioIds.push(scenario.id); continue; }
      for (const candidate of candidates) {
        const decision = this.policy.authorize(candidate.test, input.policy);
        const item = { scenarioId: scenario.id, testId: candidate.test.id, confidence: candidate.confidence, reasons: candidate.reasons, status: decision.allowed ? 'AUTHORIZED' as const : 'BLOCKED' as const, ...(decision.allowed ? {} : { blockReason: decision.reason }) };
        (decision.allowed ? selected : blocked).push(item);
      }
    }
    return { contextVersion: input.contextVersion, selected, blocked, uncoveredScenarioIds, requiredAuthorizations: [...new Set(blocked.map(item => item.blockReason!).filter(Boolean))] };
  }
}
