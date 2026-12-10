import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import type {AgentModelResolver} from '../../../../ra-workbench/services/core/src/ai/agent-configuration.mts';
import {prepareContext, type PrepareRequest} from '../../../../ra-workbench/services/core/src/agent/context-session/index.mts';
import {prepare as prepareProven} from '../../../../ra-workbench/services/core/src/agent/context-session/prepare-status.mts';
import {labelIdentity, observePreparationLabels} from '../../../../ra-workbench/services/core/src/agent/context-session/label-questions.mts';
import {readConfigurationEnvironment, saveConfiguration, saveConfigurationProven} from '../../../../ra-workbench/services/core/src/agent/context-session/configuration.mts';
import {ContextConfigurationIntent} from '../../../../ra-workbench/services/core/src/data-interface/sql-immediate/context-configuration.mts';
import {ContextSourceProviders} from '../../../../ra-workbench/services/core/src/agent/context-session/source-providers.mts';
import {Binding} from '../../../../ra-workbench/services/core/src/runtime-plugins/project-files/context.mts';
import {Error as ContextError} from '../../../../ra-workbench/services/core/src/agent/context-session/error.mts';
import {applyChecked} from '../../../../ra-workbench/services/core/src/agent/repository/input-queue.mts';
import {source as writingFixture} from '../../../../ra-workbench/services/core/tests/original/writing-resources/test-sources.mts';
import {at, attachmentId, contentSha, createProfile, itemLeftId, itemRightId, notePageId, openRuntime, projectId, seedFixtureData, uuid} from './literature-backend-harness.mts';

const manuscript = uuid('e');
const groups = [
  {kind: 'paperGroup' as const, resourceId: itemLeftId, parts: [], newMemberAccess: 'readOnly' as const, groupAccess: 'readOnly' as const},
  {kind: 'paperGroup' as const, resourceId: itemRightId, parts: [], newMemberAccess: 'readWrite' as const, groupAccess: 'readWrite' as const},
  {kind: 'manuscript' as const, resourceId: manuscript, parts: [], newMemberAccess: 'readOnly' as const, groupAccess: 'readOnly' as const},
];
const resources = [groups[0]!, {kind: 'paper' as const, resourceId: itemLeftId, attachmentId}, groups[1]!, groups[2]!, {kind: 'manuscriptFile' as const, resourceId: manuscript, path: 'main.tex'}];
const state = {schemaVersion: 1, persistent: resources.map(resource => ({label: 'source', resource})), temporary: []};
const models = {prepare: async () => ({identity: () => ({providerId: 'synthetic', modelId: 'fixture', revision: null}), reasoningEffort: () => null, serviceTier: () => null})} as unknown as AgentModelResolver;

test('mixed dynamic groups and direct resources use built packages before configuration and preparation', async () => {
  const profile = await createProfile();
  const runtime = await openRuntime(profile, {compose: true});
  let epoch = '';
  const noteReplays: {request: PrepareRequest; context: Awaited<ReturnType<typeof prepareContext>>['input']['context']}[] = [];
  try {
    const store = runtime.store;
    await seedFixtureData(store);
    const standaloneNote = randomUUID();
    const guard = await store.connection();
    try {
      await guard.raw.run("insert into manuscripts(id,project_id,title,status,created_at,updated_at) values(?1,?2,'Synthetic draft','active',?3,?3)", [manuscript, projectId, at]);
      await guard.raw.run("insert into manuscript_files(manuscript_id,relative_path,file_kind,byte_size,sha256,modified_at) values(?1,'main.tex','tex',8,?2,?3)", [manuscript, contentSha, at]);
      await guard.raw.run("insert into note_pages(id,title,created_at,updated_at) values(?1,'Independent note',?2,?2)", [standaloneNote, at]);
      for (const conversation of [uuid('b'), uuid('c'), uuid('d')]) await guard.raw.run("insert into agent_conversations(id,title) values(?1,'Context')", [conversation]);
    } finally {await guard.close();}
    const observed: string[] = [];
    const sqlGuard = await store.connection(), db = sqlGuard.raw, originalGet = db.get;
    db.get = async <T,>(sql: string, ...parameters: unknown[]) => {observed.push(sql); return originalGet.call(db, sql, ...parameters) as Promise<T | undefined>;};
    await sqlGuard.close();
    store.workspaceResourceSource = () => writingFixture();
    const original = store.withContextSourceProviders(undefined);
    original.workspaceResourceSource = () => writingFixture();
    const providers = store.contextSourceProviders();
    assert.ok(providers?.provider('paperGroup')?.label);
    assert.ok(providers?.provider('manuscript')?.label);
    let asked: string[] = [], inventoryAsked: string[] = [], askedResources: unknown[] = [];
    let failKind: string | null = null;
    const wrapped = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
      {kind: 'paperGroup', label: 'label', labelCapability: 'sample.label', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      {kind: 'paper', label: 'label', labelCapability: 'sample.label'},
      {kind: 'manuscript', label: 'label', labelCapability: 'sample.label'},
      {kind: 'manuscriptFile', label: 'label', labelCapability: 'sample.label'},
    ]}], async input => {
      if ((input.question as {question: string}).question === 'label') {
        asked.push(input.provider.kind);
        askedResources.push((input.question as {resource: unknown}).resource);
        if (input.provider.kind === 'paperGroup' || input.provider.kind === 'manuscript') {
          assert.deepEqual((input.question as {resource: {parts: unknown[]}}).resource.parts, []);
        }
      } else inventoryAsked.push(input.provider.kind);
      if (input.provider.kind === failKind && (input.question as {question: string}).question === 'label') throw new Error('synthetic failure');
      return providers.question(input.provider.kind, (input.question as {question: 'label' | 'inventory'}).question, input.question!, input.signal);
    }).providers;
    assert.ok(wrapped);
    const routed = store.withContextSourceProviders(wrapped);
    routed.workspaceResourceSource = () => writingFixture();
    const expectedLabels = await observePreparationLabels(original, resources);
    assert.equal(expectedLabels.size, 0);
    assert.equal((await observePreparationLabels(routed, groups)).size, 3);
    assert.deepEqual(asked, ['paperGroup', 'paperGroup', 'manuscript']);
    asked = [];
    assert.equal((await observePreparationLabels(routed, resources)).size, 5);
    assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
    asked = [];
    const legacy = await saveConfiguration(routed, {conversationId: uuid('b'), expectedRevision: 0n, state});
    assert.equal(legacy.revision, 1n);
    assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
    const environment = await readConfigurationEnvironment(routed, {operationId: uuid('f'), conversationId: uuid('c')});
    epoch = environment.epoch;
    const intent = new ContextConfigurationIntent(uuid('f'), uuid('c'), environment.epoch, 0n, state);
    asked = [];
    assert.equal((await saveConfigurationProven(routed, intent)).replayed, false);
    assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
    const request = {conversationId: uuid('d'), requestId: uuid('a'), text: 'Review sources', userInput: [], resources, retrieval: null, model: null, queue: null};
    asked = [];
    const baseline = await prepareContext(original, models, request);
    assert.ok(observed.some(sql => sql.includes('select title as label from bibliographic_items')));
    assert.ok(observed.some(sql => sql.includes('select title as label from manuscripts')));
    observed.length = 0;
    const prepared = await prepareContext(routed, models, {...request, requestId: uuid('9')});
    assert.deepEqual(prepared.input.context, baseline.input.context);
    assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
    assert.ok(!observed.some(sql => sql.includes('select title as label from bibliographic_items') || sql.includes('select title as label from manuscripts') || sql.includes('a.display_name as label') || sql.includes('f.relative_path as label')));
    asked = [];
    const result = await prepareProven(routed, models, {...request, requestId: uuid('8')}, environment.epoch);
    assert.equal(result.status.type, 'committed');
    assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
    asked = [];
    failKind = 'manuscript';
    assert.equal((await prepareProven(routed, models, {...request, requestId: uuid('8')}, environment.epoch)).status.type, 'committed');
    assert.deepEqual(asked, []);
    failKind = null;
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
      assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
    }
    const notes = [{kind: 'note' as const, resourceId: notePageId}, {kind: 'note' as const, resourceId: standaloneNote}];
    const paperOverride = {...groups[0]!, parts: [{resource: notes[0]!, label: 'Private note label', selected: true, access: 'readOnly' as const}]};
    const writingOverride = {...groups[2]!, parts: [{resource: resources[4]!, label: 'Private file label', selected: false, access: 'readOnly' as const}]};
    const withOverrides = [paperOverride, resources[1]!, groups[1]!, writingOverride, resources[4]!];
    for (const selected of [[...notes, ...resources], [...resources, ...notes], [...notes, ...withOverrides], [...withOverrides, ...notes]]) {
      const noteRequest = {...request, requestId: randomUUID(), resources: selected};
      const originalNotes = await prepareContext(original, models, noteRequest);
      asked = []; inventoryAsked = [];
      const routedNotes = await prepareContext(routed, models, {...noteRequest, requestId: randomUUID()});
      assert.deepEqual(routedNotes.input.context, originalNotes.input.context);
      assert.deepEqual(inventoryAsked, ['paperGroup', 'paperGroup']);
      assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
      const anchors = routedNotes.input.context.map(row => JSON.parse(row.anchor!).resource);
      assert.equal(anchors.filter(resource => resource.kind === 'note' && resource.resourceId === notePageId).length, 0);
      assert.equal(anchors.filter(resource => resource.kind === 'note' && resource.resourceId === standaloneNote).length, 1);
      const noteState = {schemaVersion: 1, persistent: selected.map(resource => ({label: 'source', resource})), temporary: []};
      const conversationId = randomUUID();
      const noteGuard = await store.connection();
      try {await noteGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Note mix')", [conversationId]);} finally {await noteGuard.close();}
      asked = []; inventoryAsked = [];
      assert.equal((await saveConfiguration(routed, {conversationId, expectedRevision: 0n, state: noteState})).revision, 1n);
      assert.deepEqual(inventoryAsked, ['paperGroup', 'paperGroup']);
      assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
      const managedIntent = new ContextConfigurationIntent(randomUUID(), conversationId, environment.epoch, 1n, noteState);
      asked = []; inventoryAsked = [];
      assert.equal((await saveConfigurationProven(routed, managedIntent)).replayed, false);
      assert.deepEqual(inventoryAsked, ['paperGroup', 'paperGroup']);
      assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
      asked = []; inventoryAsked = [];
      const managedRequest = {...noteRequest, conversationId, requestId: randomUUID()};
      const managedNote = await prepareProven(routed, models, managedRequest, environment.epoch);
      assert.equal(managedNote.status.type, 'committed');
      noteReplays.push({request: managedRequest, context: originalNotes.input.context});
      if (managedNote.status.type === 'committed') assert.deepEqual(managedNote.status.result.input.context, originalNotes.input.context);
      assert.deepEqual(inventoryAsked, ['paperGroup', 'paperGroup']);
      assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
      for (const managed of [false, true]) {
        const queueConversation = randomUUID(), inputId = randomUUID();
        const queuedGuard = await store.connection();
        try {await queuedGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Note queue')", [queueConversation]);} finally {await queuedGuard.close();}
        await store.sharedAgentConnection().withGuard(guard => applyChecked(guard.raw, queueConversation, randomUUID(), 0n,
          {kind: 'add', input: {id: inputId, text: request.text, userInput: [], origin: null}}, async () => {}));
        const queued = {...noteRequest, conversationId: queueConversation, requestId: randomUUID(), queue: {inputId, expectedRevision: 1n}};
        asked = []; inventoryAsked = [];
        if (managed) {
          const result = await prepareProven(routed, models, queued, environment.epoch);
          assert.equal(result.status.type, 'committed');
          noteReplays.push({request: queued, context: originalNotes.input.context});
          if (result.status.type === 'committed') assert.deepEqual(result.status.result.input.context, originalNotes.input.context);
        } else assert.deepEqual((await prepareContext(routed, models, queued)).input.context, originalNotes.input.context);
        assert.deepEqual(inventoryAsked, ['paperGroup', 'paperGroup']);
        assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
      }
      failKind = 'paperGroup';
      await assert.rejects(prepareContext(routed, models, {...noteRequest, requestId: randomUUID()}), cause => cause instanceof ContextError && cause.kind === 'Unavailable');
      failKind = null;
    }
    const noteGroups = [
      {kind: 'noteGroup' as const, resourceId: standaloneNote, newMemberAccess: null, groupAccess: 'readOnly' as const, parts: [{resource: notes[1]!, label: 'Private note group label', selected: true, access: 'readOnly' as const}]},
      {kind: 'noteGroup' as const, resourceId: standaloneNote, newMemberAccess: 'readOnly' as const, groupAccess: 'readOnly' as const, parts: []},
    ];
    for (const group of noteGroups) {
      const selected = [notes[1]!, group, ...resources];
      const noteRequest = {...request, requestId: randomUUID(), resources: selected};
      const baseline = await prepareContext(original, models, noteRequest);
      asked = [];
      const routedNote = await prepareContext(routed, models, {...noteRequest, requestId: randomUUID()});
      assert.deepEqual(routedNote.input.context, baseline.input.context);
      assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
      const conversationId = randomUUID();
      const noteGuard = await store.connection();
      try {await noteGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Note group mix')", [conversationId]);} finally {await noteGuard.close();}
      const noteState = {schemaVersion: 1, persistent: selected.map(resource => ({label: 'source', resource})), temporary: []};
      asked = [];
      assert.equal((await saveConfiguration(routed, {conversationId, expectedRevision: 0n, state: noteState})).revision, 1n);
      assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
      asked = [];
      assert.equal((await saveConfigurationProven(routed, new ContextConfigurationIntent(randomUUID(), conversationId, environment.epoch, 1n, noteState))).replayed, false);
      assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
      asked = [];
      const managedRequest = {...noteRequest, conversationId, requestId: randomUUID()};
      const prepared = await prepareProven(routed, models, managedRequest, environment.epoch);
      assert.equal(prepared.status.type, 'committed');
      noteReplays.push({request: managedRequest, context: baseline.input.context});
      if (prepared.status.type === 'committed') assert.deepEqual(prepared.status.result.input.context, baseline.input.context);
      assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
      for (const managed of [false, true]) {
        const queueConversation = randomUUID(), inputId = randomUUID();
        const queuedGuard = await store.connection();
        try {await queuedGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Note group queue')", [queueConversation]);} finally {await queuedGuard.close();}
        await store.sharedAgentConnection().withGuard(guard => applyChecked(guard.raw, queueConversation, randomUUID(), 0n,
          {kind: 'add', input: {id: inputId, text: request.text, userInput: [], origin: null}}, async () => {}));
        const queued = {...noteRequest, conversationId: queueConversation, requestId: randomUUID(), queue: {inputId, expectedRevision: 1n}};
        asked = [];
        if (managed) {
          const result = await prepareProven(routed, models, queued, environment.epoch);
          assert.equal(result.status.type, 'committed');
          noteReplays.push({request: queued, context: baseline.input.context});
          if (result.status.type === 'committed') assert.deepEqual(result.status.result.input.context, baseline.input.context);
        } else assert.deepEqual((await prepareContext(routed, models, queued)).input.context, baseline.input.context);
        assert.deepEqual(asked, ['paperGroup', 'paper', 'paperGroup', 'manuscript', 'manuscriptFile']);
      }
    }
    const fixedGroups = [
      {...groups[0]!, newMemberAccess: null, parts: [{resource: {...resources[1]!, pageIndex: null}, label: 'Private fixed paper', selected: true, access: 'readOnly' as const}]},
      {...groups[2]!, newMemberAccess: null, parts: [{resource: resources[4]!, label: 'Private fixed file', selected: true, access: 'readOnly' as const}]},
    ];
    for (const selected of [[groups[2]!], [groups[0]!, groups[2]!], [fixedGroups[1]!]]) {
      const terminal = new globalThis.Error('synthetic retry complete');
      const observations: ReadonlyMap<string, unknown>[] = [];
      const binding = Object.create(Binding.prototype) as Binding;
      Object.defineProperty(binding, 'run', {value: async (...args: Parameters<Binding['run']>) => {
        const [database, , , , attempt] = args;
        const simulated = Object.assign(Object.create(database), {prepareContextWithReader: async (_command: unknown, source: {labels: ReadonlyMap<string, unknown>}) => {
          observations.push(source.labels);
        }}) as typeof database;
        await attempt(simulated, null as never);
        const change = await store.connection();
        try {await change.raw.run("update manuscripts set title='Changed draft' where id=?1", [manuscript]);} finally {await change.close();}
        await attempt(simulated, null as never);
        throw terminal;
      }});
      asked = [];
      await assert.rejects(prepareProven(routed.withNativeWritingContext(binding), models, {...request, requestId: randomUUID(), resources: selected}, environment.epoch), cause => cause === terminal);
      const expectedKinds = selected.flatMap(resource => resource.kind === 'manuscript' && resource.newMemberAccess === null ? ['manuscriptFile'] : [resource.kind]);
      assert.deepEqual(asked, [...expectedKinds, ...expectedKinds]);
      assert.equal(observations.length, 2);
      if (selected.includes(groups[2]!)) {
        assert.equal(observations[0]!.get(labelIdentity(groups[2]!)), 'Synthetic draft');
        assert.equal(observations[1]!.get(labelIdentity(groups[2]!)), 'Changed draft');
      }
      const restore = await store.connection();
      try {await restore.raw.run("update manuscripts set title='Synthetic draft' where id=?1", [manuscript]);} finally {await restore.close();}
    }
    const secondAttachment = randomUUID();
    const extraGuard = await store.connection();
    try {
      await extraGuard.raw.run("insert into attachments(id,item_id,content_sha256,display_name,created_at) values(?1,?2,?3,'second.pdf',?4)", [secondAttachment, itemLeftId, contentSha, at]);
      await extraGuard.raw.run("insert into manuscript_files(manuscript_id,relative_path,file_kind,byte_size,sha256,modified_at) values(?1,'chapter.tex','tex',8,?2,?3)", [manuscript, contentSha, at]);
    } finally {await extraGuard.close();}
    const fixedSelections = [
      ...fixedGroups,
      {...fixedGroups[0]!, parts: [...fixedGroups[0]!.parts, {...fixedGroups[0]!.parts[0]!, resource: {...fixedGroups[0]!.parts[0]!.resource, attachmentId: secondAttachment}}]},
      {...fixedGroups[1]!, parts: [...fixedGroups[1]!.parts, {...fixedGroups[1]!.parts[0]!, resource: {...fixedGroups[1]!.parts[0]!.resource, path: 'chapter.tex'}}]},
      {...fixedGroups[0]!, parts: [...fixedGroups[0]!.parts, {...fixedGroups[0]!.parts[0]!, selected: false, resource: {...fixedGroups[0]!.parts[0]!.resource, attachmentId: secondAttachment}}]},
      {...fixedGroups[1]!, groupAccess: 'readWrite' as const, parts: [{...fixedGroups[1]!.parts[0]!, access: 'readWrite' as const}, {...fixedGroups[1]!.parts[0]!, selected: false, resource: {...fixedGroups[1]!.parts[0]!.resource, path: 'chapter.tex'}}]},
      {...fixedGroups[1]!, groupAccess: 'readOnly' as const, parts: [{...fixedGroups[1]!.parts[0]!, access: 'readWrite' as const}, {...fixedGroups[1]!.parts[0]!, selected: false, resource: {...fixedGroups[1]!.parts[0]!.resource, path: 'chapter.tex'}}]},
    ];
    for (const [index, fixed] of fixedSelections.entries()) {
      const expectedKind = fixed.kind === 'paperGroup' ? 'paper' : 'manuscriptFile';
      const expectedKinds = fixed.parts.filter(part => part.selected).map(() => expectedKind);
      assert.equal((await observePreparationLabels(store, [fixed])).size, expectedKinds.length);
      const fixedRequest = {...request, requestId: randomUUID(), resources: [fixed]};
      const baseline = await prepareContext(original, models, fixedRequest);
      asked = []; askedResources = []; observed.length = 0;
      const prepared = await prepareContext(routed, models, {...fixedRequest, requestId: randomUUID()});
      assert.deepEqual(prepared.input.context, baseline.input.context);
      assert.deepEqual(asked, expectedKinds);
      if (index >= 4) {
        assert.ok(askedResources.every(resource => (resource as {attachmentId?: string; path?: string}).attachmentId !== secondAttachment && (resource as {path?: string}).path !== 'chapter.tex'));
      }
      if (index >= 5) assert.equal(JSON.parse(prepared.input.context[0]!.anchor!).contextAccess, index === 5 ? 'readWrite' : 'readOnly');
      assert.ok(!observed.some(sql => sql.includes('a.display_name as label') || sql.includes('f.relative_path as label')));
      const conversationId = randomUUID();
      const fixedGuard = await store.connection();
      try {await fixedGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Fixed group')", [conversationId]);} finally {await fixedGuard.close();}
      const fixedState = {schemaVersion: 1, persistent: [{label: 'group', resource: fixed}], temporary: []};
      asked = [];
      assert.equal((await saveConfiguration(routed, {conversationId, expectedRevision: 0n, state: fixedState})).revision, 1n);
      assert.deepEqual(asked, expectedKinds);
      asked = [];
      assert.equal((await saveConfigurationProven(routed, new ContextConfigurationIntent(randomUUID(), conversationId, environment.epoch, 1n, fixedState))).replayed, false);
      assert.deepEqual(asked, expectedKinds);
      const managedRequest = {...fixedRequest, conversationId, requestId: randomUUID()};
      asked = [];
      const managed = await prepareProven(routed, models, managedRequest, environment.epoch);
      assert.equal(managed.status.type, 'committed');
      if (managed.status.type === 'committed') assert.deepEqual(managed.status.result.input.context, baseline.input.context);
      noteReplays.push({request: managedRequest, context: baseline.input.context});
      assert.deepEqual(asked, expectedKinds);
      for (const managed of [false, true]) {
        const queueConversation = randomUUID(), inputId = randomUUID();
        const queuedGuard = await store.connection();
        try {await queuedGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Fixed group queue')", [queueConversation]);} finally {await queuedGuard.close();}
        await store.sharedAgentConnection().withGuard(guard => applyChecked(guard.raw, queueConversation, randomUUID(), 0n,
          {kind: 'add', input: {id: inputId, text: request.text, userInput: [], origin: null}}, async () => {}));
        const queued = {...fixedRequest, conversationId: queueConversation, requestId: randomUUID(), queue: {inputId, expectedRevision: 1n}};
        asked = [];
        if (managed) {
          const result = await prepareProven(routed, models, queued, environment.epoch);
          assert.equal(result.status.type, 'committed');
          if (result.status.type === 'committed') assert.deepEqual(result.status.result.input.context, baseline.input.context);
          noteReplays.push({request: queued, context: baseline.input.context});
        } else assert.deepEqual((await prepareContext(routed, models, queued)).input.context, baseline.input.context);
        assert.deepEqual(asked, expectedKinds);
      }
    }
    for (const selected of [
      [fixedSelections[2]!, fixedSelections[3]!, groups[1]!, notes[1]!],
      [notes[1]!, groups[1]!, fixedSelections[3]!, fixedSelections[2]!],
    ]) {
      const mixedRequest = {...request, requestId: randomUUID(), resources: selected};
      const baseline = await prepareContext(original, models, mixedRequest);
      const expectedKinds = selected.flatMap(resource => 'parts' in resource && resource.newMemberAccess === null && resource.kind !== 'noteGroup'
        ? resource.parts.map(part => part.resource.kind) : resource.kind === 'paperGroup' ? ['paperGroup'] : []);
      asked = [];
      assert.deepEqual((await prepareContext(routed, models, {...mixedRequest, requestId: randomUUID()})).input.context, baseline.input.context);
      assert.deepEqual(asked, expectedKinds);
      const conversationId = randomUUID(), owner = await store.connection();
      try {await owner.raw.run("insert into agent_conversations(id,title) values(?1,'Fixed mix')", [conversationId]);} finally {await owner.close();}
      const mixedState = {schemaVersion: 1, persistent: selected.map(resource => ({label: 'source', resource})), temporary: []};
      asked = [];
      assert.equal((await saveConfiguration(routed, {conversationId, expectedRevision: 0n, state: mixedState})).revision, 1n);
      assert.deepEqual(asked, expectedKinds);
      asked = [];
      assert.equal((await saveConfigurationProven(routed, new ContextConfigurationIntent(randomUUID(), conversationId, environment.epoch, 1n, mixedState))).replayed, false);
      assert.deepEqual(asked, expectedKinds);
      const managedRequest = {...mixedRequest, conversationId, requestId: randomUUID()};
      asked = [];
      const managed = await prepareProven(routed, models, managedRequest, environment.epoch);
      assert.equal(managed.status.type, 'committed');
      if (managed.status.type === 'committed') assert.deepEqual(managed.status.result.input.context, baseline.input.context);
      noteReplays.push({request: managedRequest, context: baseline.input.context});
      assert.deepEqual(asked, expectedKinds);
      const queueConversation = randomUUID(), inputId = randomUUID(), queueGuard = await store.connection();
      try {await queueGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Fixed mix queue')", [queueConversation]);} finally {await queueGuard.close();}
      await store.sharedAgentConnection().withGuard(guard => applyChecked(guard.raw, queueConversation, randomUUID(), 0n,
        {kind: 'add', input: {id: inputId, text: request.text, userInput: [], origin: null}}, async () => {}));
      const queued = {...mixedRequest, conversationId: queueConversation, requestId: randomUUID(), queue: {inputId, expectedRevision: 1n}};
      asked = [];
      const queuedResult = await prepareProven(routed, models, queued, environment.epoch);
      assert.equal(queuedResult.status.type, 'committed');
      if (queuedResult.status.type === 'committed') assert.deepEqual(queuedResult.status.result.input.context, baseline.input.context);
      noteReplays.push({request: queued, context: baseline.input.context});
      assert.deepEqual(asked, expectedKinds);
    }
    asked = [];
    const duplicateMember = [fixedSelections[2]!, fixedSelections[2]!.parts[0]!.resource];
    assert.equal((await observePreparationLabels(routed, duplicateMember)).size, 0);
    const unselected = {...fixedGroups[0]!, parts: [{...fixedGroups[0]!.parts[0]!, selected: false}]};
    assert.equal((await observePreparationLabels(routed, [unselected])).size, 0);
    const noChosen = {...request, requestId: randomUUID(), resources: [unselected, resources[4]!]};
    const noChosenBaseline = await prepareContext(original, models, noChosen);
    asked = [];
    assert.deepEqual((await prepareContext(routed, models, {...noChosen, requestId: randomUUID()})).input.context, noChosenBaseline.input.context);
    assert.deepEqual(asked, ['manuscriptFile']);
    asked = [];
    const foreign = {...fixedGroups[0]!, parts: [{...fixedGroups[0]!.parts[0]!, resource: {...fixedGroups[0]!.parts[0]!.resource, resourceId: itemRightId}}]};
    assert.equal((await observePreparationLabels(routed, [foreign])).size, 0);
    const crossOwner = {...fixedGroups[0]!, parts: [{...fixedGroups[0]!.parts[0]!, resource: {kind: 'manuscriptFile' as const, resourceId: itemLeftId, path: 'main.tex'}}]};
    assert.equal((await observePreparationLabels(store, [crossOwner])).size, 0);
    const multiple = {...fixedGroups[0]!, parts: [fixedGroups[0]!.parts[0]!, fixedGroups[0]!.parts[0]!]};
    assert.equal((await observePreparationLabels(routed, [multiple])).size, 0);
    const tooMany = {...fixedGroups[0]!, parts: Array.from({length: 33}, () => ({...fixedGroups[0]!.parts[0]!, resource: {...fixedGroups[0]!.parts[0]!.resource, attachmentId: randomUUID()}}))};
    assert.equal((await observePreparationLabels(routed, [tooMany])).size, 0);
    let boundaryQuestions = 0;
    const boundaryProvider = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
      {kind: 'paperGroup', label: 'label', labelCapability: 'sample.label'},
      {kind: 'paper', label: 'label', labelCapability: 'sample.label'},
    ]}], async input => {boundaryQuestions += 1; return {resource: (input.question as {resource: unknown}).resource, label: 'synthetic'};}).providers;
    assert.ok(boundaryProvider);
    assert.equal((await observePreparationLabels(store.withContextSourceProviders(boundaryProvider), [{...tooMany, parts: tooMany.parts.slice(0, 32)}])).size, 32);
    assert.equal(boundaryQuestions, 32);
    assert.equal((await observePreparationLabels(store.withContextSourceProviders(boundaryProvider), [{...tooMany, parts: tooMany.parts.slice(0, 32)}, tooMany.parts[32]!.resource])).size, 0);
    assert.equal(boundaryQuestions, 32);
    assert.deepEqual(asked, []);
    const foreignAttachment = randomUUID();
    const foreignGuard = await store.connection();
    try {await foreignGuard.raw.run("insert into attachments(id,item_id,content_sha256,display_name,created_at) values(?1,?2,?3,'foreign.pdf',?4)", [foreignAttachment, itemRightId, contentSha, at]);} finally {await foreignGuard.close();}
    const foreignOwner = {...fixedGroups[0]!, parts: [{...fixedGroups[0]!.parts[0]!, resource: {...fixedGroups[0]!.parts[0]!.resource, attachmentId: foreignAttachment}}]};
    failKind = 'paper'; asked = [];
    await assert.rejects(prepareContext(routed, models, {...request, requestId: randomUUID(), resources: [foreignOwner]}), cause => cause instanceof ContextError && cause.kind === 'InvalidInput');
    assert.deepEqual(asked, ['paper']);
    const multiForeign = {...fixedSelections[2]!, parts: [fixedSelections[2]!.parts[0]!, {...fixedSelections[2]!.parts[1]!, resource: {...fixedSelections[2]!.parts[1]!.resource, attachmentId: foreignAttachment}}]};
    asked = [];
    await assert.rejects(prepareContext(routed, models, {...request, requestId: randomUUID(), resources: [multiForeign]}), cause => cause instanceof ContextError && cause.kind === 'InvalidInput');
    assert.deepEqual(asked, ['paper', 'paper']);
    const unselectedForeign = {...multiForeign, parts: [multiForeign.parts[0]!, {...multiForeign.parts[1]!, selected: false}]};
    asked = [];
    await assert.rejects(prepareContext(routed, models, {...request, requestId: randomUUID(), resources: [unselectedForeign]}), cause => cause instanceof ContextError && cause.kind === 'InvalidInput');
    assert.deepEqual(asked, ['paper']);
    failKind = null;
    const invalidNoteGroup = {...noteGroups[0]!, parts: []};
    failKind = 'paperGroup';
    await assert.rejects(prepareContext(routed, models, {...request, requestId: randomUUID(), resources: [invalidNoteGroup, ...resources]}), cause => cause instanceof ContextError && cause.kind === 'InvalidInput');
    failKind = 'manuscript';
    await assert.rejects(saveConfiguration(routed, {conversationId: uuid('b'), expectedRevision: 1n, state}), cause => cause instanceof ContextError && cause.kind === 'Unavailable');
    const saved = await readConfigurationEnvironment(store, {operationId: uuid('7'), conversationId: uuid('b')});
    assert.equal(saved.configuration?.revision, 1n);
    const failedId = randomUUID();
    await assert.rejects(prepareProven(routed, models, {...request, requestId: failedId}, environment.epoch));
    const failedGuard = await store.connection();
    try {
      assert.equal(Number((await failedGuard.raw.get('select count(*) as n from agent_submissions where request_id=?1', [failedId]))?.n), 0);
      assert.equal(Number((await failedGuard.raw.get('select count(*) as n from data_sql_operation_receipts where operation_id=?1', [failedId]))?.n), 0);
    } finally {await failedGuard.close();}
    await assert.rejects(saveConfiguration(routed, {conversationId: randomUUID(), expectedRevision: 0n, state}), cause => cause instanceof ContextError && cause.kind === 'ConversationUnavailable');
    const malformed = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
      {kind: 'paperGroup', label: 'label', labelCapability: 'sample.label'},
    ]}], async () => ({resource: {...groups[0]!, resourceId: 'wrong'}, label: 'wrong'})).providers;
    assert.ok(malformed);
    const malformedAnswers = await observePreparationLabels(store.withContextSourceProviders(malformed), groups);
    assert.equal(malformedAnswers.size, 2);
    assert.ok([...malformedAnswers.values()].every(value => value instanceof ContextError && value.kind === 'Unavailable'));
    asked = [];
    const override = {...groups[0]!, parts: [{resource: {kind: 'note' as const, resourceId: uuid('6')}, label: 'note', selected: true, access: 'readOnly' as const}]};
    const distinctOverrides = await observePreparationLabels(routed, [groups[0]!, override]);
    assert.equal(distinctOverrides.size, 2);
    assert.equal(distinctOverrides.get(labelIdentity(groups[0]!)), 'Left Paper');
    assert.equal(distinctOverrides.get(labelIdentity(override)), 'Left Paper');
    assert.deepEqual(asked, ['paperGroup', 'paperGroup']);
    failKind = 'paperGroup';
    await assert.rejects(prepareContext(routed, models, {...request, requestId: randomUUID(), resources: [override]}), cause => cause instanceof ContextError && cause.kind === 'InvalidInput');
    failKind = null;
    asked = [];
    assert.equal((await observePreparationLabels(routed, [groups[0]!, {kind: 'note', resourceId: uuid('6')}])).size, 1);
    assert.deepEqual(asked, ['paperGroup']);
    asked = [];
    assert.equal((await observePreparationLabels(routed, [groups[0]!, groups[0]!])).size, 0);
    assert.equal((await observePreparationLabels(routed, [groups[0]!, {kind: 'note', resourceId: notePageId}, {kind: 'note', resourceId: notePageId}])).size, 0);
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
    const request = {conversationId: uuid('d'), requestId: uuid('8'), text: 'Review sources', userInput: [], resources, retrieval: null, model: null, queue: null};
    const replay = await prepareProven(reopened.store, neverModel, request, epoch);
    assert.equal(replay.status.type, 'committed');
    if (replay.status.type === 'committed') assert.equal(replay.status.proof.replayed, true);
    let unexpectedQuestions = 0;
    const unavailable = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
      {kind: 'paperGroup', label: 'label', labelCapability: 'sample.label', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      {kind: 'paper', label: 'label', labelCapability: 'sample.label'},
      {kind: 'manuscript', label: 'label', labelCapability: 'sample.label'},
      {kind: 'manuscriptFile', label: 'label', labelCapability: 'sample.label'},
    ]}], async () => {unexpectedQuestions += 1; throw new Error('replay must not ask');}).providers;
    assert.ok(unavailable);
    assert.equal(noteReplays.length, 30);
    for (const entry of noteReplays) {
      const restoredNote = await prepareProven(reopened.store.withContextSourceProviders(unavailable), neverModel, entry.request, epoch);
      assert.equal(restoredNote.status.type, 'committed');
      if (restoredNote.status.type === 'committed') {
        assert.equal(restoredNote.status.proof.replayed, true);
        assert.deepEqual(restoredNote.status.result.input.context, entry.context);
      }
    }
    assert.equal(unexpectedQuestions, 0);
  } finally {await reopened.close();}
});
