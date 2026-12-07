import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { TestExecutorPort } from '../../application/ports.js';
import type { TestExecutionResult } from '../../domain/entities.js';
import type { RegisteredTest } from '../../domain/execution.js';
import { sanitizeText } from '../../application/sanitize.js';

type JsonResult = { status?: string; duration?: number; error?: { message?: string }; errors?: Array<{ message?: string }>; attachments?: Array<{ path?: string }> };
type JsonSpec = { title?: string; tests?: Array<{ results?: JsonResult[] }>; specs?: JsonSpec[]; suites?: JsonSpec[] };
const safeFile = (cwd: string, file: string) => !isAbsolute(file) && !relative(cwd, resolve(cwd, file)).startsWith(`..${sep}`);
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const leaves = (spec: JsonSpec): JsonSpec[] => [...(spec.suites ?? []).flatMap(leaves), ...(spec.specs ?? []).flatMap(leaves), ...(spec.tests ? [spec] : [])];
export class PlaywrightAdapter implements TestExecutorPort {
  constructor(private readonly cwd = process.cwd(), private readonly timeoutMs = 10 * 60_000) {}
  async execute(options: { project?: string; grep?: string; tests?: RegisteredTest[]; evidenceDirectory?: string }): Promise<TestExecutionResult[]> {
    const tests = options.tests ?? [];
    if (!tests.length) return [];
    if (tests.some(test => test.executor !== 'PLAYWRIGHT' || !test.file || !test.title || !safeFile(this.cwd, test.file))) throw new Error('Only registered Playwright files inside the workspace may execute');
    const evidenceDirectory = resolve(this.cwd, options.evidenceDirectory ?? `test-results/auto-qa-${Date.now()}`);
    if (!safeFile(this.cwd, options.evidenceDirectory ?? relative(this.cwd, evidenceDirectory))) throw new Error('Evidence directory must remain inside the workspace');
    await mkdir(evidenceDirectory, { recursive: true });
    const results: TestExecutionResult[] = [];
    for (const test of tests) results.push(...await this.executeOne(test, options.project, evidenceDirectory));
    return results;
  }
  private executeOne(test: RegisteredTest, project: string | undefined, output: string): Promise<TestExecutionResult[]> {
    // Playwright applies grep to its full hierarchical title, so registry titles are
    // escaped but not anchored. They are never supplied by Jira, PR, or AI content.
    const args = ['test', test.file!, '--reporter=json', '--output', output, '--grep', escapeRegex(test.title!)];
    const selectedProject = test.project ?? project;
    if (selectedProject && /^[\w-]+$/.test(selectedProject)) args.push('--project', selectedProject);
    return new Promise((resolveResult, reject) => {
      const child = spawn(process.execPath, [resolve(this.cwd, 'node_modules/@playwright/test/cli.js'), ...args], { cwd: this.cwd, shell: false, windowsHide: true }); let stdout = ''; let stderr = '';
      const timer = setTimeout(() => { child.kill(); resolveResult([{ name: test.title!, testId: test.id, status: 'BLOCKED', durationMs: null, error: 'Playwright timeout', evidence: [output] }]); }, this.timeoutMs);
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; }); child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
      child.on('error', error => { clearTimeout(timer); reject(error); });
      child.on('close', code => { clearTimeout(timer); try { const report = JSON.parse(stdout) as { suites?: JsonSpec[] }; const cases = (report.suites ?? []).flatMap(leaves); const executed = cases.flatMap(suite => suite.tests ?? []).flatMap(item => item.results ?? []); if (!executed.length) return resolveResult([{ name: test.title!, testId: test.id, status: 'BLOCKED', durationMs: null, error: 'Playwright returned no matching result', evidence: [output] }]); resolveResult(executed.map(item => ({ name: test.title!, testId: test.id, status: item.status === 'passed' ? 'PASSED' : item.status === 'skipped' ? 'SKIPPED' : 'FAILED', durationMs: item.duration ?? null, error: item.error?.message ? sanitizeText(item.error.message) : item.errors?.[0]?.message ? sanitizeText(item.errors[0].message) : code === 0 ? null : sanitizeText(stderr || `Playwright exited ${code}`), evidence: [...(item.attachments ?? []).map(attachment => attachment.path).filter((path): path is string => Boolean(path)), output] }))); } catch { resolveResult([{ name: test.title!, testId: test.id, status: 'FAILED', durationMs: null, error: sanitizeText(stderr || `Malformed Playwright JSON output (exit ${code})`), evidence: [output] }]); } });
    });
  }
}
