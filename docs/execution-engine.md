# Execution Engine v1

`execute` mode is disabled by default. It never runs generated test code, an arbitrary Playwright grep, or the whole suite. Add reviewed `RegisteredTest` entries through `TestRegistry`; each entry records a stable ID, Playwright file/title, affected paths, requirements, fixture, access type, target environment and automatic-approval flag.

Selection requires verifiable requirement IDs and/or changed paths. Scenario titles are not evidence. Read-only tests run only in an authorized environment. A write test needs a separate verified authorization matching its environment, every fixture and the `WRITE` operation; Jira, PR, and Claude text cannot grant it.

The Playwright adapter invokes one registered file and title at a time with `shell: false`, creates a unique `test-results/<uuid>` directory, parses the JSON reporter and records test ID, scenario ID, duration, sanitized error and evidence paths. Missing selection leaves a scenario `NOT_EXECUTED`; denied selection is retained in the execution plan and never becomes `PASSED`.

## Local integration proof

Run `npm run test:integration`. It uses only fake Jira, GitHub and Claude ports, a temporary SQLite queue and report directory, and a local HTTP server embedded in a real Playwright test. It validates a simulated Jira transition through `execute` mode, duplicate-delivery handling, report persistence, selection confidence, scenario linkage and an intentionally uncovered scenario. No credential, Jira, GitHub, Vivook environment, or Jira publication is used.
