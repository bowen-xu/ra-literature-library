import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import type {JsonValue, OperationContext} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {createLiteratureBackendHandlers} from './plugin-backend-operations.mts';
import {LITERATURE_PLUGIN_DATA} from './plugin-data-declaration.mts';

const handlers = createLiteratureBackendHandlers();
const phaseNames = ['prepare_word_explanation', 'parse_word_explanation', 'prepare_word_follow_up', 'parse_word_follow_up'];
function context(operation: string, payload: JsonValue): OperationContext {
  const forbidden = async (): Promise<never> => assert.fail('a model transform must not access host data or participants');
  return {operation, access: 'read', payload, read: forbidden, write: forbidden, notifyDelete: forbidden, callParticipant: forbidden};
}
async function invoke(operation: string, payload: JsonValue): Promise<JsonValue> {
  const handler = handlers[operation]; assert.equal(typeof handler, 'function', operation); assert.ok(handler);
  return handler(context(operation, payload));
}
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
const golden: unknown = JSON.parse(readFileSync(new URL('../../tests/fixtures/word-model-transforms-golden.json', import.meta.url), 'utf8'));
assert.ok(isRecord(golden));
const selected = {word: 'work', before: 'In this ', after: ', we study vision.'};
const explanation = {translation: '本研究', explanation: '这里指研究工作。'};

test('word model transforms are registered as four pure ordinary read phases', () => {
  for (const name of phaseNames) {
    assert.equal(typeof handlers[name], 'function', name);
    assert.deepEqual(LITERATURE_PLUGIN_DATA.operations.find(operation => operation.name === name),
      {name, capability: 'dictionary.word-explanations', access: 'read'});
  }
  assert.deepEqual(LITERATURE_PLUGIN_DATA.modelTransforms, [
    {name: 'dictionary_explain', capability: 'dictionary.word-explanations', prepare: 'prepare_word_explanation', parse: 'parse_word_explanation'},
    {name: 'dictionary_follow_up', capability: 'dictionary.word-explanations', prepare: 'prepare_word_follow_up', parse: 'parse_word_follow_up'},
  ]);
});

test('word prompt preparation preserves the original explain and local follow-up golden payloads', async () => {
  assert.deepEqual(await invoke('prepare_word_explanation', selected), golden.explain);
  assert.deepEqual(await invoke('prepare_word_follow_up', {context: selected, explanation, messages: [
    {role: 'user', text: '为什么？'}, {role: 'assistant', text: '这里是研究。'}, {role: 'user', text: '它的词性呢？'},
  ]}), golden.followUp);
});

test('word result parsing preserves text and returns only domain output without model identity', async () => {
  const meaning = {translation: '  本研究 ', explanation: '\n这里指研究工作。\n'};
  assert.deepEqual(await invoke('parse_word_explanation', {content: JSON.stringify(meaning)}), {kind: 'parsed', value: meaning});
  assert.deepEqual(await invoke('parse_word_follow_up', {content: '{"text":"这里是研究。"}'}), {kind: 'parsed', value: {text: '这里是研究。'}});
  assert.deepEqual(await invoke('parse_word_explanation', {content: JSON.stringify({translation: '文'.repeat(120), explanation: '文'.repeat(1000)})}),
    {kind: 'parsed', value: {translation: '文'.repeat(120), explanation: '文'.repeat(1000)}});
  assert.deepEqual(await invoke('parse_word_follow_up', {content: JSON.stringify({text: '文'.repeat(2000)})}),
    {kind: 'parsed', value: {text: '文'.repeat(2000)}});
});

test('word parsers retain invalid_response for malformed, extra-field, blank and overlong output', async () => {
  for (const content of ['bad', 'null', '[]', '{}', '{"translation":"词"}', '{"translation":"词","explanation":"意","tool":"read_file"}',
    JSON.stringify({translation: '  ', explanation: '意'}), JSON.stringify({translation: '文'.repeat(121), explanation: '意'}),
    JSON.stringify({translation: '词', explanation: '文'.repeat(1001)})])
    assert.deepEqual(await invoke('parse_word_explanation', {content}), {kind: 'rejected', code: 'invalid_response'});
  for (const content of ['bad', 'null', '[]', '{}', '{"text":"答","providerId":"forged"}', '{"text":" "}', JSON.stringify({text: '文'.repeat(2001)})])
    assert.deepEqual(await invoke('parse_word_follow_up', {content}), {kind: 'rejected', code: 'invalid_response'});
});

test('word phases reject broken host payload shapes without invoking any data capability', async () => {
  for (const payload of [null, {word: 7, before: '', after: ''}, {word: 'work', before: ''}])
    await assert.rejects(invoke('prepare_word_explanation', payload), {code: 'invalid_input'});
  await assert.rejects(invoke('prepare_word_follow_up', {context: selected, explanation, messages: [{role: 'tool', text: 'bad'}]}), {code: 'invalid_input'});
  for (const name of ['parse_word_explanation', 'parse_word_follow_up'])
    await assert.rejects(invoke(name, {content: 7}), {code: 'invalid_input'});
});
