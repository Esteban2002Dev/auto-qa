import { createServer, type Server } from 'node:http';
import { test, expect } from '@playwright/test';

let server: Server; let baseUrl = '';
test.beforeAll(async () => { server = createServer((_request, response) => { response.writeHead(200, { 'content-type': 'text/html' }); response.end('<main><h1>Auto-QA local demo</h1><button>Read-only check</button></main>'); }); await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve)); const address = server.address(); if (!address || typeof address === 'string') throw new Error('Demo server did not start'); baseUrl = `http://127.0.0.1:${address.port}`; });
test.afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });
test('local authorized read-only demo', async ({ page }) => { await page.goto(baseUrl); await expect(page.getByRole('heading', { name: 'Auto-QA local demo' })).toBeVisible(); });
