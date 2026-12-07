import type { ExecutionPolicyContext, RegisteredTest } from '../../domain/execution.js';

export interface PolicyDecision { allowed: boolean; reason?: string; }
export class SafeExecutionPolicy {
  authorize(test: RegisteredTest, context: ExecutionPolicyContext): PolicyDecision {
    if (!context.environmentAuthorized) return { allowed: false, reason: `Environment ${context.environment} is not authorized` };
    if (test.environment !== context.environment) return { allowed: false, reason: `Test requires environment ${test.environment}` };
    if (!test.autoApproved) return { allowed: false, reason: 'Test is not approved for automatic execution' };
    if (test.access === 'READ_ONLY') return { allowed: true };
    const grant = context.writeAuthorization;
    const fixturesAllowed = test.fixtures.every(fixture => grant?.fixtures.includes(fixture));
    if (!grant || !grant.environments.includes(context.environment) || !grant.operations.includes('WRITE') || !fixturesAllowed) return { allowed: false, reason: 'Write test lacks a verified environment, fixture, or operation authorization' };
    return { allowed: true };
  }
}
