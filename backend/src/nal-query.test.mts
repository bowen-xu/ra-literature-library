import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareNalQuerySave, projectNalQueryRow, rejectionMessage, validateNalQueryContent} from './nal-query.mts';
import {savePlanEncode, type Condition, type Content, type Definition} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/nal-query.js';

const statement: Condition = {copula: 'inheritance', subject: {kind: 'variable', name: 'x'}, predicate: {kind: 'concept', id: 'domain'}};
const definition = (overrides: Partial<Definition> = {}): Definition => ({id: 'q', name: '查询', parentId: null, conditions: [statement], outputVariables: ['x'], outputMode: null, ...overrides});
const content = (...definitions: readonly Definition[]): Content => ({definitions: definitions.length === 0 ? [definition()] : definitions, cache: null, legacyImported: true});
const nested = (depth: number): Condition => depth === 0 ? statement : {kind: 'group', connector: 'conjunction', children: [nested(depth - 1)]};

test('NAL query validation preserves recursive structure and save serialization', () => {
  const value = content(); assert.equal(validateNalQueryContent(value), null);
  const plan = savePlanEncode(value); assert.deepEqual(prepareNalQuerySave(plan), {status: 'planned', plan}); assert.equal(plan.cacheJson, null);
  assert.equal(validateNalQueryContent(content(definition({outputVariables: ['missing']}))), 'invalidOutputVariables');
  assert.equal(validateNalQueryContent(content(definition({outputVariables: ['x', 'x']}))), 'invalidOutputVariables');
  assert.equal(rejectionMessage('invalidDefinition'), '查询集合格式无效');
});

test('NAL query validation preserves parent and structural read boundaries', () => {
  assert.equal(validateNalQueryContent(content(definition({parentId: 'absent'}))), 'missingParent');
  assert.equal(validateNalQueryContent(content(definition({parentId: 'child'}), definition({id: 'child', parentId: 'q'}))), 'invalidHierarchy');
  const child = definition({id: 'child', parentId: 'q', conditions: [{copula: 'inheritance', subject: {kind: 'paper', id: 'p'}, predicate: {kind: 'concept', id: 'c'}}]});
  assert.equal(validateNalQueryContent(content(definition(), child)), null);
  const row = {revision: 1n, definitionsJson: ' [] ', cacheJson: null, legacyImported: false};
  assert.deepEqual(projectNalQueryRow(row), {status: 'success', row});
  assert.deepEqual(projectNalQueryRow({...row, definitionsJson: '['}), {status: 'rejected', reason: {kind: 'invalidStructure'}});
});

test('NAL query limits keep original depth, ancestry, byte and character boundaries', () => {
  assert.equal(validateNalQueryContent(content(definition({conditions: [nested(12)]}))), null);
  assert.equal(validateNalQueryContent(content(definition({conditions: [nested(13)]}))), 'invalidDefinition');
  const chain = (length: number) => Array.from({length}, (_, index) => definition({id: `q${index}`, parentId: index === 0 ? null : `q${index - 1}`}));
  assert.equal(validateNalQueryContent(content(...chain(16))), null); assert.equal(validateNalQueryContent(content(...chain(17))), 'invalidHierarchy');
  assert.equal(validateNalQueryContent(content(definition({id: ` ${'a'.repeat(798)} `, name: '汉'.repeat(200)}))), null);
  assert.equal(validateNalQueryContent(content(definition({id: '汉'.repeat(267)}))), 'invalidDefinition');
  assert.equal(validateNalQueryContent(content(definition({name: '汉'.repeat(201)}))), 'invalidDefinition');
  assert.equal(validateNalQueryContent(content(...Array.from({length: 101}, () => definition({name: ''})))), 'tooLarge');
});
