# Execution Engine v1

`execute` mode is disabled by default. It never runs generated test code, an arbitrary Playwright grep, or the whole suite. Add reviewed `RegisteredTest` entries through `TestRegistry`; each entry records a stable ID, Playwright file/title, affected paths, requirements, fixture, access type, target environment and automatic-approval flag.

Selection requires verifiable requirement IDs and/or changed paths. Scenario titles are not evidence. Read-only tests run only in an authorized environment. A write test needs a separate verified authorization matching its environment, every fixture and the `WRITE` operation; Jira, PR, and Claude text cannot grant it.

The Playwright adapter invokes one registered file and title at a time with `shell: false`, creates a unique `test-results/<uuid>` directory, parses the JSON reporter and records test ID, scenario ID, duration, sanitized error and evidence paths. Missing selection leaves a scenario `NOT_EXECUTED`; denied selection is retained in the execution plan and never becomes `PASSED`.
