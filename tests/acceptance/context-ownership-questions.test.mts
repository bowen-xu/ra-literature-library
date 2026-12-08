import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {rm} from 'node:fs/promises';
import {test} from 'node:test';
import type {AgentModelResolver} from '../../../../ra-workbench/services/core/src/ai/agent-configuration.mts';
import {agentRecommendContext, prepareContext} from '../../../../ra-workbench/services/core/src/agent/context-session/index.mts';
import {prepare as prepareProven} from '../../../../ra-workbench/services/core/src/agent/context-session/prepare-status.mts';
import {readConfigurationEnvironment, saveConfiguration, saveConfigurationProven} from '../../../../ra-workbench/services/core/src/agent/context-session/configuration.mts';
import {ContextConfigurationIntent} from '../../../../ra-workbench/services/core/src/data-interface/sql-immediate/context-configuration.mts';
import {ResourceTools} from '../../../../ra-workbench/services/core/src/agent/context-session/resource-tools.mts';
import {read as readSubmission} from '../../../../ra-workbench/services/core/src/agent/repository/submissions.mts';
import {at, attachmentId, contentSha, createProfile, itemLeftId, openRuntime, seedFixtureData} from './literature-backend-harness.mts';

const models = {
  prepare: async () => ({
    identity: () => ({providerId: 'synthetic', modelId: 'fixture', revision: null}),
    reasoningEffort: () => null,
    serviceTier: () => null,
  }),
} as unknown as AgentModelResolver;

test('general context-session recommendation, configuration, preparation, and tools observe memberOwner and noteOwners without Core literature SQL', async () => {
  const profile = await createProfile();
  const runtime = await openRuntime(profile, {compose: true});
  try {
    const store = runtime.store;
    await seedFixtureData(store);
    const readingNote = randomUUID(), standaloneNote = randomUUID(), convA = randomUUID(), convB = randomUUID();
    const guard = await store.connection();
    try {
      await guard.raw.run("insert into note_pages(id,title,created_at,updated_at) values(?1,'Sourced reading note',?2,?2),(?3,'Standalone note',?2,?2)", [readingNote, at, standaloneNote]);
      await guard.raw.run("insert into reading_note_sources(block_id,page_id,note_type,color,paper_id_snapshot,paper_title_snapshot,attachment_id_snapshot,attachment_name_snapshot,content_sha256,page_index,rects_json,quote_exact,quote_prefix,quote_suffix,locator_version,created_at,updated_at) values(?1,?2,'highlight','#f4cf65',?3,'Left Paper',?4,'left.pdf',?5,0,'[]','','','',1,?6,?6)", [randomUUID(), readingNote, itemLeftId, attachmentId, contentSha, at]);
      await guard.raw.run("insert into agent_conversations(id,title) values(?1,'Context A'),(?2,'Context B')", [convA, convB]);
    } finally {await guard.close();}

    const coreSql: string[] = [];
    const hookGuard = await store.connection(), db = hookGuard.raw;
    const origGet = db.get, origAll = db.all;
    db.get = async <T,>(sql: string, ...params: unknown[]) => {coreSql.push(sql); return origGet.call(db, sql, ...params) as Promise<T | undefined>;};
    db.all = async <T,>(sql: string, ...params: unknown[]) => {coreSql.push(sql); return origAll.call(db, sql, ...params) as Promise<T[]>;};
    await hookGuard.close();

    // 1. Recommendation asks read_context_note_owners instead of reading_note_sources.
    const sourcedCandidate = {label: 'Sourced reading note', resource: {kind: 'note' as const, resourceId: readingNote}};
    const standaloneCandidate = {label: 'Standalone note', resource: {kind: 'note' as const, resourceId: standaloneNote}};
    assert.deepEqual(await agentRecommendContext(store, sourcedCandidate), sourcedCandidate);
    const wrappedNote = await agentRecommendContext(store, standaloneCandidate);
    assert.equal(wrappedNote.resource.kind, 'noteGroup');

    // 2. Configuration save (both direct and proven) with PDF override + sourced reading note.
    const paperGroup = {
      kind: 'paperGroup' as const,
      resourceId: itemLeftId,
      newMemberAccess: 'readOnly' as const,
      groupAccess: 'readOnly' as const,
      parts: [{resource: {kind: 'paper' as const, resourceId: itemLeftId, attachmentId, pageIndex: null}, label: 'left.pdf', selected: false, access: 'readOnly' as const}],
    };
    const noteRes = {kind: 'note' as const, resourceId: readingNote};
    const cfgState = {schemaVersion: 1, persistent: [{label: 'Left Paper', resource: paperGroup}, {label: 'Sourced reading note', resource: noteRes}], temporary: []};
    const savedCfg = await saveConfiguration(store, {conversationId: convA, expectedRevision: 0n, state: cfgState});
    assert.equal(savedCfg.revision, 1n);
    const env = await readConfigurationEnvironment(store, {operationId: randomUUID(), conversationId: convB});
    await saveConfigurationProven(store, new ContextConfigurationIntent(randomUUID(), convB, env.epoch, 0n, cfgState));

    // 3. Submission preparation (unmanaged and proven) deduplicates the covered note and resolves its context: mention.
    const userInput = [
      {type: 'text' as const, text: 'Summarize note', textElements: []},
      {type: 'mention' as const, name: 'Sourced reading note', target: {kind: 'file' as const, sourceId: `context:${JSON.stringify(noteRes)}`, resourceId: readingNote, sourceUrl: null, revision: ''}},
    ];
    const unmanaged = await prepareContext(store, models, {
      conversationId: convA, requestId: randomUUID(), text: 'Summarize note', userInput, resources: [paperGroup, noteRes], retrieval: null, model: null, queue: null,
    });
    assert.equal(unmanaged.input.context.some(item => item.kind === 'note' && item.resourceId === readingNote), false);
    const mention = unmanaged.input.userInput.find(item => item.type === 'mention') as {target: {sourceUrl: string | null}} | undefined;
    assert.equal(mention?.target.sourceUrl, `source://notes/${readingNote}`);

    const provenReqId = randomUUID();
    const proven = await prepareProven(store, models, {
      conversationId: convB, requestId: provenReqId, text: 'Summarize note', userInput, resources: [paperGroup, noteRes], retrieval: null, model: null, queue: null,
    }, env.epoch);
    assert.equal(proven.status.type, 'committed');
    assert.equal(coreSql.some(sql => sql.includes('reading_note_sources')), false, `unexpected Core reading_note_sources SQL before tools: ${JSON.stringify(coreSql.filter(s => s.includes('reading_note_sources')))}`);

    // 4. ResourceTools list_sources expands the dynamic group without Core bibliographic_items or attachments SQL.
    const recGuard = await store.connection();
    let record;
    try {record = await readSubmission(recGuard.raw, convB, provenReqId);} finally {await recGuard.close();}
    assert.ok(record);
    const tools = new ResourceTools(store, record, null);
    const listed = await tools.authorizeAndExecute({callId: 'call-1', name: 'research_list_sources', namespace: null, arguments: {}} as never);
    assert.equal(listed.is_error, false);

    db.get = origGet;
    db.all = origAll;
    assert.equal(coreSql.some(sql => sql.includes('select title as label from bibliographic_items')), false, `unexpected Core bibliographic_items SQL: ${JSON.stringify(coreSql.filter(s => s.includes('bibliographic_items')))}`);
    assert.equal(coreSql.some(sql => sql.includes('from attachments')), false, `unexpected Core attachments SQL: ${JSON.stringify(coreSql.filter(s => s.includes('attachments')))}`);
  } finally {
    await runtime.close();
    await rm(profile.root, {recursive: true, force: true});
  }
});
