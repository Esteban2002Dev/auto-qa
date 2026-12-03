import test from 'node:test';
import assert from 'node:assert/strict';
import { claudeArgs, vivookContext } from '../../src/infrastructure/integrations/claude/claude.adapter.js';
test('adds only an existing Vivook skill directory to Claude', () => { assert.deepEqual(claudeArgs(vivookContext('C:/skill', () => true).path), ['--print', '--output-format', 'text', '--tools', 'Read,Glob,Grep', '--add-dir', 'C:/skill']); assert.deepEqual(claudeArgs(vivookContext('C:/missing', () => false).path), ['--print', '--output-format', 'text', '--tools', 'Read,Glob,Grep']); });
test('reports an unavailable Vivook context without passing it to Claude', () => { assert.equal(vivookContext('C:/missing', () => false).limitation, 'Contexto de Vivook no disponible: C:/missing'); });
