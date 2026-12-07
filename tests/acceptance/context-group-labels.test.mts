import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import type {AgentModelResolver} from '../../../../ra-workbench/services/core/src/ai/agent-configuration.mts';
import {prepareContext} from '../../../../ra-workbench/services/core/src/agent/context-session/index.mts';
import {prepare as prepareProven} from '../../../../ra-workbench/services/core/src/agent/context-session/prepare-status.mts';
import {observePreparationLabels} from '../../../../ra-workbench/services/core/src/agent/context-session/label-questions.mts';
import {readConfigurationEnvironment, saveConfiguration, saveConfigurationProven} from '../../../../ra-workbench/services/core/src/agent/context-session/configuration.mts';
import {ContextConfigurationIntent} from '../../../../ra-workbench/services/core/src/data-interface/sql-immediate/context-configuration.mts';
import {ContextSourceProviders} from '../../../../ra-workbench/services/core/src/agent/context-session/source-providers.mts';
import {Error as ContextError} from '../../../../ra-workbench/services/core/src/agent/context-session/error.mts';
import {applyChecked} from '../../../../ra-workbench/services/core/src/agent/repository/input-queue.mts';
import {source as writingFixture} from '../../../../ra-workbench/services/core/tests/original/writing-resources/test-sources.mts';
import {at, createProfile, itemLeftId, itemRightId, openRuntime, projectId, seedFixtureData, uuid} from './literature-backend-harness.mts';

const manuscript = uuid('e');
const groups = [
  {kind: 'paperGroup' as const, resourceId: itemLeftId, parts: [], newMemberAccess: 'readOnly' as const, groupAccess: 'readOnly' as const},
  {kind: 'paperGroup' as const, resourceId: itemRightId, parts: [], newMemberAccess: 'readWrite' as const, groupAccess: 'readWrite' as const},
  {kind: 'manuscript' as const, resourceId: manuscript, parts: [], newMemberAccess: 'readOnly' as const, groupAccess: 'readOnly' as const},
];
const state = {schemaVersion: 1, persistent: groups.map(resource => ({label: 'group', resource})), temporary: []};
const models = {prepare: async () => ({identity: () => ({providerId: 'synthetic', modelId: 'fixture', revision: null}), reasoningEffort: () => null, serviceTier: () => null})} as unknown as AgentModelResolver;

test('multiple dynamic group labels use both built packages before configuration and preparation', async () => {
  const profile = await createProfile();
  const runtime = await openRuntime(profile, {compose: true});
  let epoch = '';
  try {
    const store = runtime.store;
    await seedFixtureData(store);
    const guard = await store.connection();
    try {
      await guard.raw.run("insert into manuscripts(id,project_id,title,status,created_at,updated_at) values(?1,?2,'Synthetic draft','active',?3,?3)", [manuscript, projectId, at]);
      for (const conversation of [uuid('b'), uuid('c'), uuid('d')]) await guard.raw.run("insert into agent_conversations(id,title) values(?1,'Context')", [conversation]);
    } finally {await guard.close();}
    const observed: string[] = [];
    const sqlGuard = await store.connection(), db = sqlGuard.raw, originalGet = db.get;
    db.get = async <T,>(sql: string, ...parameters: unknown[]) => {observed.push(sql); return originalGet.call(db, sql, ...parameters) as Promise<T | undefined>;};
    await sqlGuard.close();
    store.writingResourceSource = () => writingFixture();
    const original = store.withContextSourceProviders(undefined);
    original.writingResourceSource = () => writingFixture();
    const providers = store.contextSourceProviders();
    assert.ok(providers?.provider('paperGroup')?.label);
    assert.ok(providers?.provider('manuscript')?.label);
    let asked: string[] = [];
    let failKind: string | null = null;
    const wrapped = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
      {kind: 'paperGroup', label: 'label', labelCapability: 'sample.label'},
      {kind: 'manuscript', label: 'label', labelCapability: 'sample.label'},
    ]}], async input => {
      asked.push(input.provider.kind);
      if (input.provider.kind === failKind) throw new Error('synthetic failure');
      return providers.question(input.provider.kind, 'label', input.question!, input.signal);
    }).providers;
    assert.ok(wrapped);
    const routed = store.withContextSourceProviders(wrapped);
    routed.writingResourceSource = () => writingFixture();
    const expectedLabels = await observePreparationLabels(original, groups);
    assert.equal(expectedLabels.size, 0);
    assert.equal((await observePreparationLabels(routed, groups)).size, 3);
    assert.deepEqual(asked, ['paperGroup', 'paperGroup', 'manuscript']);
    asked = [];
    const legacy = await saveConfiguration(routed, {conversationId: uuid('b'), expectedRevision: 0n, state});
    assert.equal(legacy.revision, 1n);
    assert.deepEqual(asked, ['paperGroup', 'paperGroup', 'manuscript']);
    const environment = await readConfigurationEnvironment(routed, {operationId: uuid('f'), conversationId: uuid('c')});
    epoch = environment.epoch;
    const intent = new ContextConfigurationIntent(uuid('f'), uuid('c'), environment.epoch, 0n, state);
    asked = [];
    assert.equal((await saveConfigurationProven(routed, intent)).replayed, false);
    assert.deepEqual(asked, ['paperGroup', 'paperGroup', 'manuscript']);
    const request = {conversationId: uuid('d'), requestId: uuid('a'), text: 'Review sources', userInput: [], resources: groups, retrieval: null, model: null, queue: null};
    asked = [];
    const baseline = await prepareContext(original, models, request);
    assert.ok(observed.some(sql => sql.includes('select title as label from bibliographic_items')));
    assert.ok(observed.some(sql => sql.includes('select title as label from manuscripts')));
    observed.length = 0;
    const prepared = await prepareContext(routed, models, {...request, requestId: uuid('9')});
    assert.deepEqual(prepared.input.context, baseline.input.context);
    assert.deepEqual(asked, ['paperGroup', 'paperGroup', 'manuscript']);
    assert.ok(!observed.some(sql => sql.includes('select title as label from bibliographic_items') || sql.includes('select title as label from manuscripts')));
    asked = [];
    const result = await prepareProven(routed, models, {...request, requestId: uuid('8')}, environment.epoch);
    assert.equal(result.status.type, 'committed');
    assert.deepEqual(asked, ['paperGroup', 'paperGroup', 'manuscript']);
    asked = [];
    assert.equal((await prepareProven(routed, models, {...request, requestId: uuid('8')}, environment.epoch)).status.type, 'committed');
    assert.deepEqual(asked, []);
    for (const managed of [false, true]) {
      const conversationId = randomUUID(), inputId = randomUUID();
      const queueGuard = await store.connection();
      try {await queueGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Queue')", [conversationId]);} finally {await queueGuard.close();}
      await store.sharedAgentConnection().withGuard(guard => applyChecked(guard.raw, conversationId, randomUUID(), 0n,
        {kind: 'add', input: {id: inputId, text: request.text, userInput: [], origin: null}}, async () => {}));
      const queued = {...request, conversationId, requestId: randomUUID(), queue: {inputId, expectedRevision: 1n}};
      asked = [];
      if (managed) assert.equal((await prepareProven(routed, models, queued, environment.epoch)).status.type, 'committed');
      else assert.equal((await prepareContext(routed, models, queued)).queue?.expectedRevision, 2n);
      assert.deepEqual(asked, ['paperGroup', 'paperGroup', 'manuscript']);
    }
    failKind = 'manuscript';
    await assert.rejects(saveConfiguration(routed, {conversationId: uuid('b'), expectedRevision: 1n, state}), cause => cause instanceof ContextError && cause.kind === 'Unavailable');
    const saved = await readConfigurationEnvironment(store, {operationId: uuid('7'), conversationId: uuid('b')});
    assert.equal(saved.configuration?.revision, 1n);
    await assert.rejects(saveConfiguration(routed, {conversationId: randomUUID(), expectedRevision: 0n, state}), cause => cause instanceof ContextError && cause.kind === 'ConversationUnavailable');
    const malformed = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
      {kind: 'paperGroup', label: 'label', labelCapability: 'sample.label'},
    ]}], async () => ({resource: {...groups[0]!, resourceId: 'wrong'}, label: 'wrong'})).providers;
    assert.ok(malformed);
    const malformedAnswers = await observePreparationLabels(store.withContextSourceProviders(malformed), groups);
    assert.ok([...malformedAnswers.values()].every(value => value instanceof ContextError && value.kind === 'Unavailable'));
    asked = [];
    const override = {...groups[0]!, parts: [{resource: {kind: 'note' as const, resourceId: uuid('6')}, label: 'note', selected: true, access: 'readOnly' as const}]};
    assert.equal((await observePreparationLabels(routed, [groups[0]!, override])).size, 0);
    assert.equal((await observePreparationLabels(routed, [groups[0]!, {kind: 'note', resourceId: uuid('6')}])).size, 0);
    assert.equal((await observePreparationLabels(routed, [groups[0]!, groups[0]!])).size, 0);
    assert.equal((await observePreparationLabels(routed, Array.from({length: 33}, () => groups[0]!))).size, 0);
    assert.deepEqual(asked, []);
    const canceled = new AbortController(); canceled.abort();
    await assert.rejects(observePreparationLabels(routed, groups, canceled.signal));
    db.get = originalGet;
  } finally {await runtime.close();}
  const reopened = await openRuntime(profile, {compose: true});
  try {
    const restored = await readConfigurationEnvironment(reopened.store, {operationId: randomUUID(), conversationId: uuid('c')});
    assert.equal(restored.configuration?.revision, 1n);
    assert.deepEqual(restored.configuration?.state, state);
    const neverModel = {prepare: async () => {throw new Error('replay must not prepare a model');}} as unknown as AgentModelResolver;
    const request = {conversationId: uuid('d'), requestId: uuid('8'), text: 'Review sources', userInput: [], resources: groups, retrieval: null, model: null, queue: null};
    const replay = await prepareProven(reopened.store, neverModel, request, epoch);
    assert.equal(replay.status.type, 'committed');
    if (replay.status.type === 'committed') assert.equal(replay.status.proof.replayed, true);
  } finally {await reopened.close();}
});
