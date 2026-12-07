import type { RegisteredTest } from '../domain/execution.js';

/** Declarative only: importing this catalogue never loads test code. */
export class TestRegistry {
  private readonly byId = new Map<string, RegisteredTest>();
  constructor(entries: RegisteredTest[]) {
    for (const entry of entries) {
      if (!/^[A-Z0-9][A-Z0-9_-]*$/.test(entry.id)) throw new Error(`Invalid test registry id: ${entry.id}`);
      if (this.byId.has(entry.id)) throw new Error(`Duplicate test registry id: ${entry.id}`);
      if (entry.executor === 'PLAYWRIGHT' && (!entry.file || !entry.title)) throw new Error(`Playwright test ${entry.id} requires file and title`);
      this.byId.set(entry.id, Object.freeze({ ...entry, repositories: [...entry.repositories], modules: [...entry.modules], affectedPathPatterns: [...entry.affectedPathPatterns], requirementIds: [...entry.requirementIds], fixtures: [...entry.fixtures] }));
    }
  }
  all(): RegisteredTest[] { return [...this.byId.values()]; }
  get(id: string): RegisteredTest | undefined { return this.byId.get(id); }
}

/** Start empty. Teams add reviewed, environment-specific entries here or inject a registry. */
export const defaultTestRegistry = new TestRegistry([]);
