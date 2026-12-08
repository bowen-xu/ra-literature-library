import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {realpath, rm} from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {DoclingError} from '../../../../ra-workbench/services/core/src/docling/error.mts';
import {prepare as prepareDoclingInput} from '../../../../ra-workbench/services/core/src/docling/parse/input.mts';
import {DoclingPreparation} from '../../../../ra-workbench/services/core/src/docling/preparation.mts';
import {saveParseResponse} from '../../../../ra-workbench/services/core/src/docling/repository.mts';
import {ConversationId} from '../../../../ra-workbench/packages/agent-core/src/conversation/index.mts';
import type {AgentModelResolver} from '../../../../ra-workbench/services/core/src/ai/agent-configuration.mts';
import {AgentSessionService} from '../../../../ra-workbench/services/core/src/agent/service.mts';
import {agentRecommendContext, agentSearchContextCatalog, prepareContext} from '../../../../ra-workbench/services/core/src/agent/context-session/index.mts';
import {prepare as prepareProven} from '../../../../ra-workbench/services/core/src/agent/context-session/prepare-status.mts';
import {addCreatedIn, observeStoredConfiguration, readConfigurationEnvironment, readIn as readConfigurationIn, saveConfiguration, saveConfigurationProven} from '../../../../ra-workbench/services/core/src/agent/context-session/configuration.mts';
import {TEMPLATE_CATALOG_ID} from '../../../../ra-workbench/services/core/src/agent/context-session/structured.mts';
import {NoteBackend} from '../../../../ra-workbench/services/core/src/agent/text-tools/note.mts';
import {resolve as resolveTextAddress} from '../../../../ra-workbench/services/core/src/agent/text-tools/addresses.mts';
import {observeAddressRoots} from '../../../../ra-workbench/services/core/src/agent/context-session/note-target-questions.mts';
import {agentListHostResources} from '../../../../ra-workbench/services/core/src/agent/resource-catalog.mts';
import {agentListExecutionHosts, agentSetHostShellAuthorization, freezeGrantSql, grantForStore} from '../../../../ra-workbench/services/core/src/agent/host-execution.mts';
import * as noteQueue from '../../../../ra-workbench/services/core/src/agent/note-queue.mts';
import * as noteQueuePreview from '../../../../ra-workbench/services/core/src/agent/note-queue-preview.mts';
import * as noteQueueRecovery from '../../../../ra-workbench/services/core/src/agent/note-queue-recovery.mts';
import * as noteSteering from '../../../../ra-workbench/services/core/src/agent/note-steering.mts';
import * as noteApplication from '../../../../ra-workbench/services/core/src/agent/note-application.mts';
import * as noteRejection from '../../../../ra-workbench/services/core/src/agent/note-rejection.mts';
import * as noteUndo from '../../../../ra-workbench/services/core/src/agent/note-undo.mts';
import * as noteSubmission from '../../../../ra-workbench/services/core/src/agent/note-submission.mts';
import {agentCancelUnregisteredSteeringHandoff, agentReadSteeringHandoffs} from '../../../../ra-workbench/services/core/src/agent/context-session/steering.mts';
import {SteeringHandoffIntent} from '../../../../ra-workbench/services/core/src/data-interface/sql-immediate/steering-handoff.mts';
import {FinishSteeringHandoff} from '../../../../ra-workbench/services/core/src/data-interface/sql-immediate/steering-handoff-finish.mts';
import {SqliteConversationCatalog} from '../../../../ra-workbench/services/core/src/agent/repository/catalog.mts';
import {agentPreviewReadingNoteContext} from '../../../../ra-workbench/services/core/src/notes/reading-agent-context.mts';
import {createLiteratureNote, listNoteBacklinks, listNoteLinks, upsertNoteLink} from '../../../../ra-workbench/services/core/src/notes/commands.mts';
import {NotesCommandError, NotesError} from '../../../../ra-workbench/services/core/src/notes/error.mts';
import {digestSnapshot} from '../../backend/src/paper-context-preview.mts';
import {agentDecideTextPatch} from '../../../../ra-workbench/services/core/src/agent/text-tools/decisions.mts';
import {agentResolveNoteTextPatch} from '../../../../ra-workbench/services/core/src/agent/text-tools/note-review/index.mts';
import {LiteratureTraceService} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-trace/service.mts';
import {RuntimePluginCatalog} from '../../../../ra-workbench/services/core/src/runtime-plugins/index.mts';
import {structuredCreateTemplate, structuredResourceImportStartup} from '../../../../ra-workbench/services/core/src/structured-resources/commands.mts';
import {importNoteAssetFrom, NoteAssetManager} from '../../../../ra-workbench/services/core/src/notes/assets.mts';
import {mkdir} from 'node:fs/promises';
import {ContextConfigurationIntent} from '../../../../ra-workbench/services/core/src/data-interface/sql-immediate/context-configuration.mts';
import {Error as ContextError} from '../../../../ra-workbench/services/core/src/agent/context-session/error.mts';
import {ResourceTools} from '../../../../ra-workbench/services/core/src/agent/context-session/resource-tools.mts';
import {read as readSubmission} from '../../../../ra-workbench/services/core/src/agent/repository/submissions.mts';
import {at, attachmentId, callOp, contentSha, createProfile, itemLeftId, itemRightId, notePageId, openRuntime, seedFixtureData} from './literature-backend-harness.mts';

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
    assert.equal(store.writingResourceSource(), null);
    await seedFixtureData(store);
    const listing = await runtime.catalog.discover();
    const writingKey = listing.packages.find(item => item.manifest.id === 'writing_projects')?.packageKey;
    assert.ok(writingKey);
    const createdMs = await callOp(runtime.context, writingKey, 'writing.project-files', 'create_runtime_manuscript', {draft: {title: 'Context Manuscript', rootPath: 'main.tex'}}, 'req-ms-create');
    assert.equal(createdMs.ok, true);
    const manuscriptId = (createdMs.value as {id: string}).id;
    const texBody = '\\documentclass{article}\n\\begin{document}\nHelios illuminates the manuscript.\n\\end{document}\n';
    assert.equal((await callOp(runtime.context, writingKey, 'writing.project-files', 'save_runtime_manuscript_file', {request: {manuscriptId, relativePath: 'main.tex', content: texBody}}, 'req-ms-save-1')).ok, true);
    assert.equal((await callOp(runtime.context, writingKey, 'writing.project-files', 'create_runtime_manuscript_file', {manuscriptId, relativePath: 'chapter.tex', content: 'Appendix section.\n'}, 'req-ms-save-2')).ok, true);
    const secondMsRes = await callOp(runtime.context, writingKey, 'writing.project-files', 'create_runtime_manuscript', {draft: {title: 'Fixed Manuscript', rootPath: 'main.tex'}}, 'req-ms2-create');
    assert.equal(secondMsRes.ok, true);
    const fixedManuscriptId = (secondMsRes.value as {id: string}).id;
    assert.equal((await callOp(runtime.context, writingKey, 'writing.project-files', 'save_runtime_manuscript_file', {request: {manuscriptId: fixedManuscriptId, relativePath: 'main.tex', content: 'Fixed section text.\n'}}, 'req-ms2-save')).ok, true);

    const dispatchedOps: string[] = [];
    const origRun = runtime.dataService.run.bind(runtime.dataService);
    runtime.dataService.run = async request => {
      dispatchedOps.push(request.operation);
      return origRun(request);
    };

    const readingNote = randomUUID(), readingBlock = randomUUID(), standaloneNote = randomUUID(), convA = randomUUID(), convB = randomUUID();
    const parsedAttachmentId = randomUUID(), rightAttachmentId = randomUUID();
    const leftDoclingJson = JSON.stringify({texts: [{self_ref: '#/texts/0', text: 'Helios illuminates the parsed PDF.', prov: [{page_no: 1}]}], tables: [], pictures: []});
    const rightDoclingJson = JSON.stringify({texts: [{self_ref: '#/texts/0', text: 'Helios illuminates page one.', prov: [{page_no: 1}]}], tables: [], pictures: []});
    const noteInlineJson = JSON.stringify({kind: 'inline', items: [{type: 'text', text: 'Helios illuminates the reading note.', styles: []}]});
    const guard = await store.connection();
    try {
      await guard.raw.run("insert into attachments(id,item_id,content_sha256,display_name,source_path,created_at) values(?1,?2,?3,'parsed.pdf','/tmp/parsed.pdf',?4),(?5,?6,?3,'right.pdf','/tmp/right.pdf',?4)", [parsedAttachmentId, itemLeftId, contentSha, at, rightAttachmentId, itemRightId]);
      await guard.raw.run("insert into docling_parse_runs(id,item_id,attachment_id,content_sha256,service_base_url,docling_status,parse_status,json_content,raw_response,created_at,finished_at) values('parse-left',?1,?2,?3,'fixture','success','success',?4,'{}',?5,?5),('parse-right',?6,?7,?3,'fixture','success','success',?8,'{}',?5,?5)", [itemLeftId, parsedAttachmentId, contentSha, leftDoclingJson, at, itemRightId, rightAttachmentId, rightDoclingJson]);
      await guard.raw.run("insert into note_pages(id,title,created_at,updated_at) values(?1,'Sourced reading note',?2,?2),(?3,'Standalone note',?2,?2)", [readingNote, at, standaloneNote]);
      await guard.raw.run("insert into note_blocks(id,scope_kind,page_id,position,block_type,props_json,content_json,plain_text,revision,status,is_favorite,created_at,updated_at) values(?1,'page',?2,0,'paragraph','{}',?3,'Helios illuminates the reading note.',1,'active',0,?4,?4)", [readingBlock, readingNote, noteInlineJson, at]);
      await guard.raw.run("insert into reading_note_sources(block_id,page_id,note_type,color,paper_id_snapshot,paper_title_snapshot,attachment_id_snapshot,attachment_name_snapshot,content_sha256,page_index,rects_json,quote_exact,quote_prefix,quote_suffix,locator_version,created_at,updated_at) values(?1,?2,'highlight','#f4cf65',?3,'Left Paper',?4,'left.pdf',?5,0,'[]','','','',1,?6,?6)", [readingBlock, readingNote, itemLeftId, attachmentId, contentSha, at]);
      await guard.raw.run("insert into agent_conversations(id,title) values(?1,'Context A'),(?2,'Context B')", [convA, convB]);
    } finally {await guard.close();}

    const claimId = randomUUID(), hostMsConv = randomUUID(), hostPaperConv = randomUUID(), hostNoteConv = randomUUID(), hostReadingConv = randomUUID(), badOrdinaryNoteConv = randomUUID();
    const snapshotHash = digestSnapshot({
      contextSchemaVersion: 1n,
      paperId: itemLeftId,
      attachments: [{attachmentId: parsedAttachmentId, contentSha256: contentSha, parseRunId: 'parse-left', ordinal: 0n}],
      items: [{
        id: 'text-0',
        attachmentId: parsedAttachmentId,
        contentSha256: contentSha,
        parseRunId: 'parse-left',
        rawRef: '#/texts/0',
        kind: 'text',
        label: null,
        pageIndex: 0,
        regions: [],
        charspan: null,
        sourceTextHash: null,
        text: 'Helios illuminates the frozen snapshot.',
        tableJson: null,
        imageContentSha256: null,
      }],
    });
    const snapshotId = `paper-context-${snapshotHash}`;
    const seedExtraGuard = await store.connection();
    try {
      await seedExtraGuard.raw.run("insert into claims(id,project_id,statement,origin,provenance_kind,epistemic_role,revision,created_at,updated_at) values(?1,?2,'Helios claim','user','human_original','assertion',1,?3,?3)", [claimId, null, at]);
      await seedExtraGuard.raw.run('insert into paper_context_snapshots(id,paper_id,context_hash,context_schema_version,created_at) values(?1,?2,?3,1,?4)', [snapshotId, itemLeftId, snapshotHash, at]);
      await seedExtraGuard.raw.run('insert into paper_context_attachments(snapshot_id,attachment_id,content_sha256,parse_run_id,ordinal) values(?1,?2,?3,?4,0)', [snapshotId, parsedAttachmentId, contentSha, 'parse-left']);
      await seedExtraGuard.raw.run("insert into paper_context_items(snapshot_id,context_item_id,attachment_id,content_sha256,parse_run_id,raw_ref,item_kind,label,page_index,regions_json,charspan_json,source_text_hash,text_content,table_json,image_content_sha256,created_at) values(?1,'text-0',?2,?3,'parse-left','#/texts/0','text',null,0,'[]',null,null,'Helios illuminates the frozen snapshot.',null,null,?4)", [snapshotId, parsedAttachmentId, contentSha, at]);
      await seedExtraGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Host Manuscript'),(?2,'Host Paper'),(?3,'Host Note'),(?4,'Host Reading Note'),(?5,'Invalid Ordinary Reading Page')", [hostMsConv, hostPaperConv, hostNoteConv, hostReadingConv, badOrdinaryNoteConv]);
      await seedExtraGuard.raw.run('insert into agent_conversation_bindings(conversation_id,resource_kind,resource_id) values(?1,?2,?3),(?4,?5,?6),(?7,?8,?9),(?10,?11,?12),(?13,?14,?15)', [
        hostMsConv, 'manuscript', manuscriptId,
        hostPaperConv, 'paper', itemLeftId,
        hostNoteConv, 'note', standaloneNote,
        hostReadingConv, 'readingNote', readingBlock,
        badOrdinaryNoteConv, 'note', readingNote,
      ]);
    } finally {await seedExtraGuard.close();}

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

    // 2. Configuration save (both direct and proven) with PDF override + manuscript override + fixed manuscript + sourced reading note, with store.writingResourceSource() === null.
    const paperGroup = {
      kind: 'paperGroup' as const,
      resourceId: itemLeftId,
      newMemberAccess: 'readOnly' as const,
      groupAccess: 'readOnly' as const,
      parts: [
        {resource: {kind: 'paperMetadata' as const, resourceId: itemLeftId}, label: '元数据', selected: true, access: 'readOnly' as const},
        {resource: {kind: 'paper' as const, resourceId: itemLeftId, attachmentId, pageIndex: null}, label: 'left.pdf', selected: false, access: 'readOnly' as const},
        {resource: {kind: 'paperNotes' as const, resourceId: itemLeftId, excludedNoteIds: [notePageId]}, label: '阅读笔记', selected: true, access: 'readOnly' as const},
      ],
    };
    const directPaper = {kind: 'paper' as const, resourceId: itemRightId, attachmentId: null, pageIndex: 0};
    const manuscriptGroup = {
      kind: 'manuscript' as const,
      resourceId: manuscriptId,
      newMemberAccess: 'readWrite' as const,
      groupAccess: 'readWrite' as const,
      parts: [{resource: {kind: 'manuscriptFile' as const, resourceId: manuscriptId, path: 'chapter.tex'}, label: 'chapter.tex', selected: false, access: 'readOnly' as const}],
    };
    const fixedManuscript = {
      kind: 'manuscript' as const,
      resourceId: fixedManuscriptId,
      newMemberAccess: null,
      groupAccess: 'readOnly' as const,
      parts: [{resource: {kind: 'manuscriptFile' as const, resourceId: fixedManuscriptId, path: 'main.tex'}, label: 'main.tex', selected: true, access: 'readOnly' as const}],
    };
    const invalidManuscript = {
      ...manuscriptGroup,
      parts: [{resource: {kind: 'manuscriptFile' as const, resourceId: manuscriptId, path: 'figures/plot.png'}, label: 'figures/plot.png', selected: true, access: 'readOnly' as const}],
    };
    await assert.rejects(
      saveConfiguration(store, {conversationId: convA, expectedRevision: 0n, state: {schemaVersion: 1, persistent: [{label: 'Invalid', resource: invalidManuscript}], temporary: []}}),
      cause => cause instanceof ContextError && cause.kind === 'InvalidInput',
    );
    const noteRes = {kind: 'note' as const, resourceId: readingNote};
    const cfgState = {
      schemaVersion: 1,
      persistent: [
        {label: 'Left Paper', resource: paperGroup},
        {label: 'Right Paper p1', resource: {...directPaper, pageIndex: 0n}},
        {label: 'Context Manuscript', resource: manuscriptGroup},
        {label: 'Fixed Manuscript', resource: fixedManuscript},
        {label: 'Sourced reading note', resource: noteRes},
      ],
      temporary: [],
    };
    const savedCfg = await saveConfiguration(store, {conversationId: convA, expectedRevision: 0n, state: cfgState});
    assert.equal(savedCfg.revision, 1n);
    const env = await readConfigurationEnvironment(store, {operationId: randomUUID(), conversationId: convB});
    await saveConfigurationProven(store, new ContextConfigurationIntent(randomUUID(), convB, env.epoch, 0n, cfgState));

    // 3. Submission preparation (unmanaged and proven) deduplicates the covered note, validates manuscript groups without writingResourceSource, and resolves its context: mention.
    const userInput = [
      {type: 'text' as const, text: 'Summarize note', textElements: []},
      {type: 'mention' as const, name: 'Sourced reading note', target: {kind: 'file' as const, sourceId: `context:${JSON.stringify(noteRes)}`, resourceId: readingNote, sourceUrl: null, revision: ''}},
    ];
    const resources = [paperGroup, directPaper, manuscriptGroup, fixedManuscript, noteRes];
    const unmanaged = await prepareContext(store, models, {
      conversationId: convA, requestId: randomUUID(), text: 'Summarize note', userInput, resources, retrieval: null, model: null, queue: null,
    });
    assert.equal(unmanaged.input.context.some(item => item.kind === 'note' && item.resourceId === readingNote), false);
    const mention = unmanaged.input.userInput.find(item => item.type === 'mention') as {target: {sourceUrl: string | null}} | undefined;
    assert.equal(mention?.target.sourceUrl, `source://notes/${readingNote}`);

    const provenReqId = randomUUID();
    const proven = await prepareProven(store, models, {
      conversationId: convB, requestId: provenReqId, text: 'Summarize note', userInput, resources, retrieval: null, model: null, queue: null,
    }, env.epoch);
    assert.equal(proven.status.type, 'committed');
    assert.equal(coreSql.some(sql => sql.includes('reading_note_sources')), false, `unexpected Core reading_note_sources SQL before tools: ${JSON.stringify(coreSql.filter(s => s.includes('reading_note_sources')))}`);

    // 4. ResourceTools list, find, read, and search expand dynamic paperGroup + manuscript groups without Core bibliographic_items, attachments, manuscripts, or manuscript_files SQL.
    const recGuard = await store.connection();
    let record;
    try {record = await readSubmission(recGuard.raw, convB, provenReqId);} finally {await recGuard.close();}
    assert.ok(record);
    const tools = new ResourceTools(store, record, null);
    const listed = await tools.authorizeAndExecute({callId: 'call-1', name: 'research_list_sources', namespace: null, arguments: {}} as never);
    assert.equal(listed.is_error, false);
    const listedSources = (JSON.parse(listed.content) as {sources: {sourceId: string; resourceType?: string; ownerResourceId?: string; attachmentId?: string; pageIndex?: number; name?: string; path?: string}[]}).sources;
    const dynamicMainTex = listedSources.find(item => item.ownerResourceId === manuscriptId && item.path === 'main.tex');
    const fixedMainTex = listedSources.find(item => item.ownerResourceId === fixedManuscriptId && item.path === 'main.tex');
    const leftMetadata = listedSources.find(item => item.ownerResourceId === itemLeftId && item.resourceType === 'paperMetadata');
    const dynamicParsedPdf = listedSources.find(item => item.ownerResourceId === itemLeftId && item.attachmentId === parsedAttachmentId);
    const directRightPdf = listedSources.find(item => item.ownerResourceId === itemRightId && item.pageIndex === 0);
    assert.ok(dynamicMainTex, `expected dynamic main.tex in listed sources: ${listed.content}`);
    assert.ok(fixedMainTex, `expected fixed main.tex in listed sources: ${listed.content}`);
    assert.ok(leftMetadata, `expected Left Paper paperMetadata in listed sources: ${listed.content}`);
    assert.ok(dynamicParsedPdf, `expected dynamic parsed.pdf in listed sources: ${listed.content}`);
    assert.ok(directRightPdf, `expected direct right.pdf page 0 in listed sources: ${listed.content}`);
    assert.equal(listedSources.some(item => item.attachmentId === attachmentId), false, 'deselected original.pdf override must stay excluded');
    assert.equal(listedSources.some(item => item.path === 'chapter.tex'), false, 'deselected chapter.tex override must stay excluded');

    assert.equal(store.paperMetadataSource(), null);
    const readMeta = await tools.authorizeAndExecute({callId: 'call-2a', name: 'research_read_source', namespace: null, arguments: {sourceId: leftMetadata.sourceId}} as never);
    assert.equal(readMeta.is_error, false, readMeta.content);
    assert.equal((JSON.parse(readMeta.content) as {text: string}).text.includes('"title":"Left Paper"'), true, readMeta.content);

    const readTex = await tools.authorizeAndExecute({callId: 'call-2', name: 'research_read_source', namespace: null, arguments: {sourceId: dynamicMainTex.sourceId}} as never);
    assert.equal(readTex.is_error, false, readTex.content);
    assert.equal((JSON.parse(readTex.content) as {text: string}).text.includes('Helios illuminates the manuscript.'), true);

    const readFixedTex = await tools.authorizeAndExecute({callId: 'call-2b', name: 'research_read_source', namespace: null, arguments: {sourceId: fixedMainTex.sourceId}} as never);
    assert.equal(readFixedTex.is_error, false, readFixedTex.content);
    assert.equal((JSON.parse(readFixedTex.content) as {text: string}).text.includes('Fixed section text.'), true);

    const readDynamicPdf = await tools.authorizeAndExecute({callId: 'call-2c', name: 'research_read_source', namespace: null, arguments: {sourceId: dynamicParsedPdf.sourceId}} as never);
    assert.equal(readDynamicPdf.is_error, false, readDynamicPdf.content);
    assert.equal((JSON.parse(readDynamicPdf.content) as {text: string}).text.includes('Helios illuminates the parsed PDF.'), true);

    const readDirectPdf = await tools.authorizeAndExecute({callId: 'call-2d', name: 'research_read_source', namespace: null, arguments: {sourceId: directRightPdf.sourceId}} as never);
    assert.equal(readDirectPdf.is_error, false, readDirectPdf.content);
    assert.equal((JSON.parse(readDirectPdf.content) as {text: string}).text.includes('Helios illuminates page one.'), true);

    const searchedMixed = await tools.authorizeAndExecute({callId: 'call-3', name: 'research_search_sources', namespace: null, arguments: {query: 'Helios'}} as never);
    assert.equal(searchedMixed.is_error, false, searchedMixed.content);
    assert.equal((JSON.parse(searchedMixed.content) as {total: number}).total, 4);

    const searchedMeta = await tools.authorizeAndExecute({callId: 'call-3b', name: 'research_search_sources', namespace: null, arguments: {query: 'Left Paper'}} as never);
    assert.equal(searchedMeta.is_error, false, searchedMeta.content);
    assert.equal((JSON.parse(searchedMeta.content) as {total: number}).total, 1);

    // 5. Catalog search (`agentSearchContextCatalog`) operates on pure `attachPluginData` (`nativeNoteTrace === null`, `nativeWritingContext === null`) without Core domain SQL.
    assert.equal(store.nativeNoteTrace(), null);
    assert.equal(store.nativeWritingContext(), null);
    const catalogAll = await agentSearchContextCatalog(store, '');
    const leftGroupHit = catalogAll.find(item => item.resource.kind === 'paperGroup' && item.resource.resourceId === itemLeftId);
    assert.ok(leftGroupHit && leftGroupHit.resource.kind === 'paperGroup', 'expected Left Paper group in catalog search');
    assert.equal(leftGroupHit.resource.parts.some(part => part.resource.kind === 'paper' && part.resource.attachmentId === parsedAttachmentId), true);
    assert.equal(leftGroupHit.resource.parts.some(part => part.resource.kind === 'note' && part.resource.resourceId === readingNote && part.selected === false), true);
    assert.equal(catalogAll.some(item => item.resource.kind === 'noteGroup' && item.resource.resourceId === standaloneNote), true, 'expected standalone noteGroup in catalog search');
    assert.equal(catalogAll.some(item => item.resource.kind === 'noteGroup' && item.resource.resourceId === readingNote), false, 'sourced reading note must not appear as independent noteGroup');
    const msGroupHit = catalogAll.find(item => item.resource.kind === 'manuscript' && item.resource.resourceId === manuscriptId);
    assert.ok(msGroupHit && msGroupHit.resource.kind === 'manuscript', 'expected Context Manuscript group in catalog search');
    assert.deepEqual(msGroupHit.resource.parts.map(part => part.label), ['chapter.tex', 'main.tex']);
    assert.equal(catalogAll.some(item => item.resource.kind === 'templateCatalog' && item.resource.resourceId === TEMPLATE_CATALOG_ID), true);

    // 6. Stored configuration observation (`addCreatedIn`) and startup legacy context migration (`structuredResourceImportStartup`) with manuscript + literature groups and `writingResourceSource() === null`.
    const createdTemplate = await structuredCreateTemplate(store, 'Draft Reading Template', randomUUID(), convA);
    const observedConvA = await observeStoredConfiguration(store, convA, true);
    const addGuard = await store.connection();
    try {
      await addCreatedIn(addGuard.raw, convA, {kind: 'structuredObject', resourceId: createdTemplate.id, access: 'readWrite'}, store.writingResourceSource(), observedConvA);
    } finally {await addGuard.close();}

    const convLegacy = randomUUID();
    const setupLegacyGuard = await store.connection();
    try {
      await setupLegacyGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Legacy Startup Context')", [convLegacy]);
    } finally {await setupLegacyGuard.close();}
    const traceService = new LiteratureTraceService(new RuntimePluginCatalog(null));
    try {
      const startupRes = await structuredResourceImportStartup(store, traceService, {
        catalog: null,
        presentations: [],
        contexts: [{conversationId: convLegacy, state: cfgState}],
      });
      assert.equal(startupRes.importedContextCount, 1n);
      assert.deepEqual(startupRes.deferredContextIds, []);
      const checkLegacyGuard = await store.connection();
      try {
        assert.equal((await readConfigurationIn(checkLegacyGuard.raw, convLegacy))?.revision, 1n);
      } finally {await checkLegacyGuard.close();}
    } finally {
      await traceService.shutdown();
    }

    // 7. `text-tools` NoteBackend read via reading-note `block_id`, patch commit with `import://<attachmentId>`, partial review (`keep`), and whole-group `undo` without Core domain SQL.
    await mkdir(store.contentDirectory(), {recursive: true});
    const importedAsset = await importNoteAssetFrom(store, new NoteAssetManager(), {
      bytes: Buffer.from('synthetic pdf bytes for import handle'),
      displayName: 'imported.txt',
      mimeType: 'text/plain',
    });
    const importAttachmentId = randomUUID(), convNote = randomUUID(), noteSubmissionReqId = randomUUID();
    const writablePaperGroup = {...paperGroup, newMemberAccess: 'readWrite' as const, groupAccess: 'readWrite' as const, parts: []};
    const seedAssetGuard = await store.connection();
    try {
      await seedAssetGuard.raw.run("insert into attachments(id,item_id,attachment_kind,content_sha256,display_name,source_path,created_at) values(?1,?2,'pdf',?3,'imported.pdf','/tmp/imported.pdf',?4)", [importAttachmentId, itemLeftId, importedAsset.id, at]);
      await seedAssetGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Note Tools Session')", [convNote]);
    } finally {await seedAssetGuard.close();}
    await prepareContext(store, models, {
      conversationId: convNote,
      requestId: noteSubmissionReqId,
      text: 'Edit reading note',
      userInput: [],
      resources: [writablePaperGroup, manuscriptGroup],
      retrieval: null,
      model: null,
      queue: null,
    });
    const noteRecGuard = await store.connection();
    let noteRecord;
    try {
      await noteRecGuard.raw.run('insert into agent_text_tool_contracts(conversation_id,request_id,version) values(?1,?2,2)', [convNote, noteSubmissionReqId]);
      noteRecord = await readSubmission(noteRecGuard.raw, convNote, noteSubmissionReqId);
    } finally {await noteRecGuard.close();}
    assert.ok(noteRecord);
    const noteBackend = new NoteBackend(store, noteRecord);
    const blockSourcePath = `source://notes/${readingBlock}`;
    const snapBefore = await noteBackend.read(blockSourcePath, false, true);
    assert.equal(snapBefore.text.includes('Sourced reading note'), true);
    const appendedLine = `\n<file src="import://${importAttachmentId}" name="imported.txt" mime="text/plain" caption="Imported evidence"/>\n`;
    const endByte = BigInt(Buffer.byteLength(snapBefore.text));
    const committedNotes = await noteBackend.commit('patch-import-req', [{
      path: blockSourcePath,
      destination: null,
      before: snapBefore,
      after: snapBefore.text + appendedLine,
      edits: [{start: endByte, end: endByte, replacement: appendedLine}],
    }]);
    assert.equal(committedNotes[0]?.status, 'applied');
    const proposalId = committedNotes[0]!.changeId!, proposalGen = committedNotes[0]!.generation!;
    const keptReview = await agentResolveNoteTextPatch(store, {
      conversationId: convNote,
      proposalId,
      generation: proposalGen,
      requestId: randomUUID(),
      pageId: readingNote,
      action: 'keep',
      chunkId: null,
      document: null,
      historyRequestId: null,
      direction: null,
      expectedRevision: null,
    });
    assert.equal(keptReview.review?.state, 'accept');
    const undoneNote = await agentDecideTextPatch(store, {
      conversationId: convNote,
      proposalId,
      generation: keptReview.generation,
      requestId: randomUUID(),
      action: 'undo',
    });
    assert.equal(undoneNote.action, 'undo');

    // 8. `addresses.resolve` + `observeAddressRoots` resolve `writings:` and `library:` roots without Core `manuscripts` or `bibliographic_items` SQL.
    const missingMsId = randomUUID(), missingPaperId = randomUUID();
    const addrPaths = [
      `source://writings/${manuscriptId}/main.tex`,
      `source://writings/${missingMsId}/main.tex`,
      `source://library/${itemLeftId}`,
      `source://library/${missingPaperId}`,
    ];
    const observedRoots = await observeAddressRoots(store, addrPaths);
    const addrGuard = await store.connection();
    try {
      const resolvedWriting = await resolveTextAddress(addrGuard.raw, noteRecord, addrPaths[0]!, undefined, undefined, observedRoots);
      assert.deepEqual(resolvedWriting, {kind: 'File', project: manuscriptId, path: 'main.tex'});
      await assert.rejects(resolveTextAddress(addrGuard.raw, noteRecord, addrPaths[1]!, undefined, undefined, observedRoots));
      const resolvedLibrary = await resolveTextAddress(addrGuard.raw, noteRecord, addrPaths[2]!, undefined, undefined, observedRoots);
      assert.deepEqual(resolvedLibrary, {kind: 'Paper', id: itemLeftId});
      await assert.rejects(resolveTextAddress(addrGuard.raw, noteRecord, addrPaths[3]!, undefined, undefined, observedRoots));
    } finally {await addrGuard.close();}

    // 9. `agentListHostResources` lists `note`, `manuscript` (`nativeWritingContext === null`, `writingResourceSource === null`), and `paper` (`paperReadingSource === null`) host resources without Core domain SQL.
    assert.throws(() => store.requirePaperReadingSource());
    const listedHostNote = await agentListHostResources(store, {conversationId: hostNoteConv, kind: 'note', resourceId: standaloneNote});
    assert.equal(listedHostNote.length, 1);
    const listedHostMs = await agentListHostResources(store, {conversationId: hostMsConv, kind: 'manuscript', resourceId: manuscriptId});
    assert.deepEqual(listedHostMs.map(item => item.label), ['chapter.tex', 'main.tex']);
    const listedHostPaper = await agentListHostResources(store, {conversationId: hostPaperConv, kind: 'paper', resourceId: itemLeftId});
    assert.equal(listedHostPaper.length, 1);
    assert.equal(listedHostPaper[0]?.input.type, 'mention');
    if (listedHostPaper[0]?.input.type === 'mention' && listedHostPaper[0].input.target.kind === 'file') {
      assert.equal(listedHostPaper[0].input.target.sourceUrl, `source://library/${itemLeftId}/${parsedAttachmentId}`);
      assert.equal(listedHostPaper[0].input.target.revision, snapshotHash);
    }

    // 10. `createLiteratureNote`, `upsertNoteLink`, `listNoteLinks`, and `listNoteBacklinks` check `manuscript`, `paper`, `reading_note`, and `claim` targets without Core domain SQL.
    const litNoteSnap = await createLiteratureNote(store, itemLeftId);
    assert.equal(litNoteSnap.page.literaturePaperId, itemLeftId);
    await assert.rejects(createLiteratureNote(store, randomUUID()), cause => cause instanceof NotesCommandError && cause.cause instanceof NotesError && cause.cause.kind === 'NotFound');
    for (const [kind, targetId] of [
      ['manuscript', manuscriptId],
      ['paper', itemLeftId],
      ['reading_note', readingBlock],
      ['claim', claimId],
    ] as const) {
      const link = await upsertNoteLink(store, {
        sourcePageId: standaloneNote,
        sourceBlockId: null,
        target: {kind, id: targetId, labelSnapshot: `Label ${kind}`, quoteSnapshot: null},
        relation: 'reference',
      });
      assert.equal(link.isBroken, false);
      const backlinks = await listNoteBacklinks(store, kind, targetId);
      assert.equal(backlinks.some(item => item.sourcePageId === standaloneNote && item.isBroken === false), true);
      await assert.rejects(
        upsertNoteLink(store, {
          sourcePageId: standaloneNote,
          sourceBlockId: null,
          target: {kind, id: randomUUID(), labelSnapshot: 'Missing', quoteSnapshot: null},
          relation: 'reference',
        }),
        cause => cause instanceof NotesCommandError && cause.cause instanceof NotesError && cause.cause.kind === 'NotFound',
      );
    }
    const outgoing = await listNoteLinks(store, standaloneNote);
    assert.equal(outgoing.length, 4);
    assert.equal(outgoing.every(item => item.isBroken === false), true);

    // 11. `agentPreviewReadingNoteContext`, `noteSubmission` (`Page` + `Reading`), and `agentListHostResources` (`readingNote`) operate without Core `reading_note_sources` SQL.
    const revGuard = await store.connection();
    let currentReadingRev = 0n;
    try {
      const revRow = await revGuard.raw.get<{revision: bigint}>('select revision from note_pages where id=?1', [readingNote]);
      currentReadingRev = BigInt(revRow?.revision ?? 0n);
      await revGuard.raw.run('update note_blocks set revision=?1 where id=?2', [currentReadingRev, readingBlock]);
    } finally {await revGuard.close();}
    const readingPreview = await agentPreviewReadingNoteContext(store, {readingNoteId: readingBlock, expectedRevision: currentReadingRev});
    assert.equal(readingPreview.source.sourceId, `reading-note:${readingBlock}`);
    assert.equal(readingPreview.source.text.includes('"paperTitle":"Left Paper"'), true);

    const listedHostReading = await agentListHostResources(store, {conversationId: hostReadingConv, kind: 'readingNote', resourceId: readingBlock});
    assert.equal(listedHostReading.length, 1);

    const ordinaryReqId = randomUUID();
    const preparedOrdinary = await noteSubmission.prepare(store, models, {
      conversationId: hostNoteConv,
      requestId: ordinaryReqId,
      text: 'Summarize standalone note',
      userInput: [],
      context: {pageId: standaloneNote, expectedRevision: 0n, blockId: null},
      retrieval: null,
      model: null,
      sessionConfig: null,
      turnConfig: null,
    });
    assert.deepEqual(await noteSubmission.restore(store, {conversationId: hostNoteConv, requestId: ordinaryReqId, pageId: standaloneNote}), preparedOrdinary);
    await assert.rejects(
      noteSubmission.prepare(store, models, {
        conversationId: badOrdinaryNoteConv,
        requestId: randomUUID(),
        text: 'Must reject sourced page on ordinary note session',
        userInput: [],
        context: {pageId: readingNote, expectedRevision: currentReadingRev, blockId: null},
        retrieval: null,
        model: null,
        sessionConfig: null,
        turnConfig: null,
      }),
      cause => cause instanceof noteSubmission.Error && cause.kind === 'Unbound',
    );

    const readingSubReqId = randomUUID();
    const preparedReadingSub = await noteSubmission.prepareSelected(store, models, {
      conversationId: hostReadingConv,
      requestId: readingSubReqId,
      text: 'Summarize reading note evidence',
      userInput: [],
      context: noteSubmission.source.Selection.Reading({readingNoteId: readingBlock, expectedRevision: currentReadingRev}),
      retrieval: null,
      model: null,
      sessionConfig: null,
      turnConfig: null,
    });
    assert.equal(preparedReadingSub.input.context[0]?.sourceId, `reading-note:${readingBlock}`);
    assert.deepEqual(
      await noteSubmission.restoreSelected(store, {
        conversationId: hostReadingConv,
        requestId: readingSubReqId,
        resource: noteSubmission.source.Resource.Reading(readingBlock),
      }),
      preparedReadingSub,
    );

    // 12. `agentListExecutionHosts`, `agentSetHostShellAuthorization`, and `grantForStore` validate `note` and `readingNote` shell grants and exclude directory hosts without Core `reading_note_sources` SQL.
    const execHosts = await agentListExecutionHosts(store);
    assert.equal(execHosts.some(item => item.conversationId === hostMsConv), false);
    assert.equal(execHosts.some(item => item.conversationId === hostNoteConv), true);
    assert.equal(execHosts.some(item => item.conversationId === hostReadingConv), true);
    await agentSetHostShellAuthorization(store, hostNoteConv, true);
    await agentSetHostShellAuthorization(store, hostReadingConv, true);
    await assert.rejects(agentSetHostShellAuthorization(store, badOrdinaryNoteConv, true));
    const freezeGuard = await store.connection();
    try {
      await freezeGrantSql(freezeGuard.raw, preparedOrdinary);
      await freezeGrantSql(freezeGuard.raw, preparedReadingSub);
    } finally {await freezeGuard.close();}
    assert.equal(typeof (await grantForStore(store, preparedOrdinary)), 'string');
    assert.equal(typeof (await grantForStore(store, preparedReadingSub)), 'string');

    // 13. `SqliteConversationCatalog.fromAppStore(store)` confirms `note` and `readingNote` binding targets via `contextSources` without Core `reading_note_sources` SQL.
    const convCatalog = SqliteConversationCatalog.fromAppStore(store);
    const createdOrdConv = randomUUID(), createdReadConv = randomUUID();
    await convCatalog.createBound({operation_id: randomUUID(), id: createdOrdConv, binding: {kind: 'note', resourceId: standaloneNote}});
    await convCatalog.createBound({operation_id: randomUUID(), id: createdReadConv, binding: {kind: 'readingNote', resourceId: readingBlock}});
    await assert.rejects(convCatalog.createBound({operation_id: randomUUID(), id: randomUUID(), binding: {kind: 'note', resourceId: readingNote}}));
    await assert.rejects(convCatalog.createBound({operation_id: randomUUID(), id: randomUUID(), binding: {kind: 'readingNote', resourceId: randomUUID()}}));
    await convCatalog.authorizeRollback(createdOrdConv, randomUUID(), {kind: 'note', resourceId: standaloneNote});
    await convCatalog.authorizeRollback(createdReadConv, randomUUID(), {kind: 'readingNote', resourceId: readingBlock});

    // 14. Docling parse input capture and DoclingPreparation in pure PluginDataService mode (zero Core attachments/bibliographic_items SQL).
    assert.equal(store.paperReadingSource(), null);
    assert.equal(store.nativeNoteTrace(), null);
    const expectedPdfPath = await realpath(path.join(store.contentDirectory(), 'aa', contentSha));
    const [doclingSettings, resolvedPdfPath, resolvedPdfName, resolvedPdfHash] = await prepareDoclingInput(store, itemLeftId, parsedAttachmentId);
    assert.equal(typeof doclingSettings.defaultPort, 'number');
    assert.equal(resolvedPdfPath, expectedPdfPath);
    assert.equal(resolvedPdfName, 'parsed.pdf');
    assert.equal(resolvedPdfHash, contentSha);
    await assert.rejects(
      prepareDoclingInput(store, itemRightId, parsedAttachmentId),
      err => err instanceof DoclingError && err.kind === 'Attachment' && err.message.includes('附件不属于当前文献'),
    );
    await assert.rejects(
      prepareDoclingInput(store, itemLeftId, randomUUID()),
      err => err instanceof DoclingError && err.kind === 'Attachment' && err.message.includes('找不到文献或附件'),
    );
    let syntheticParses = 0;
    const doclingPrep = DoclingPreparation.withParser({
      async parse(targetStore, targetItem, targetAttachment) {
        syntheticParses += 1;
        const [, inputPath, inputName, inputHash] = await prepareDoclingInput(targetStore, targetItem, targetAttachment);
        assert.equal(inputPath, expectedPdfPath);
        assert.equal(inputName, 'parsed.pdf');
        const saveGuard = await targetStore.connection();
        try {
          return await saveParseResponse(saveGuard.raw, {
            itemId: targetItem,
            attachmentId: targetAttachment,
            contentSha256: inputHash,
            serviceBaseUrl: 'http://127.0.0.1:0',
            doclingStatus: 'success',
            parseStatus: 'success',
            jsonContent: {texts: [{self_ref: '#/texts/0', text: 'Reparsed via neutral descriptor.', prov: [{page_no: 1}]}], tables: [], pictures: []},
            rawResponse: {status: 'success'},
            errorMessage: null,
            processingTimeSeconds: 0.01,
          });
        } finally {
          await saveGuard.close();
        }
      },
    });
    const cachedRun = await doclingPrep.ensure(store, itemLeftId, parsedAttachmentId);
    assert.equal(cachedRun.id, 'parse-left');
    assert.equal(syntheticParses, 0);
    await assert.rejects(
      doclingPrep.ensure(store, itemRightId, parsedAttachmentId),
      err => err instanceof DoclingError && err.kind === 'Attachment',
    );
    const forcedRun = await doclingPrep.prepare(store, itemLeftId, parsedAttachmentId, true);
    assert.notEqual(forcedRun.id, 'parse-left');
    assert.equal(forcedRun.contentSha256, contentSha);
    assert.equal(syntheticParses, 1);

    // 15. Note input queues, queue preview/recovery, note steering, steering handoffs, note rewrite statuses, and NoteBackend reading-host authorization without Core `reading_note_sources` SQL.
    const ordScope: noteQueue.Scope = {kind: 'note', resourceId: standaloneNote};
    const readScope: noteQueue.Scope = {kind: 'readingNote', resourceId: readingBlock};
    const badOrdScope: noteQueue.Scope = {kind: 'note', resourceId: readingNote};
    assert.equal((await noteQueue.read(store, {conversationId: hostNoteConv, scope: ordScope})).queue.revision, 0n);
    assert.equal((await noteQueue.read(store, {conversationId: hostReadingConv, scope: readScope})).queue.revision, 0n);
    await assert.rejects(noteQueue.read(store, {conversationId: badOrdinaryNoteConv, scope: badOrdScope}));

    const ordQueueInputId = randomUUID(), readQueueInputId = randomUUID();
    const editedOrdQueue = await noteQueue.edit(
      store,
      new noteQueue.EditRequest(hostNoteConv, ordScope, randomUUID(), 0n, null, {type: 'add', inputId: ordQueueInputId, text: 'Queued ordinary note item', userInput: []}),
    );
    assert.equal(editedOrdQueue.queue.revision, 1n);
    const editedReadQueue = await noteQueue.edit(
      store,
      new noteQueue.EditRequest(hostReadingConv, readScope, randomUUID(), 0n, null, {type: 'add', inputId: readQueueInputId, text: 'Queued reading note item', userInput: []}),
    );
    assert.equal(editedReadQueue.queue.revision, 1n);
    await assert.rejects(
      noteQueue.edit(
        store,
        new noteQueue.EditRequest(badOrdinaryNoteConv, badOrdScope, randomUUID(), 0n, null, {type: 'add', inputId: randomUUID(), text: 'Invalid queued item', userInput: []}),
      ),
    );

    assert.equal(await noteQueuePreview.readPending(store, {conversationId: hostNoteConv, scope: ordScope}), null);
    assert.equal(await noteQueuePreview.readPending(store, {conversationId: hostReadingConv, scope: readScope}), null);
    await assert.rejects(noteQueuePreview.readPending(store, {conversationId: badOrdinaryNoteConv, scope: badOrdScope}));

    const unstartedOrd = await noteSubmission.recovery.list(store, {conversationId: hostNoteConv, pageId: standaloneNote, after: null, limit: 10});
    assert.equal(unstartedOrd.items.some(item => item.requestId === ordinaryReqId), true);
    const unstartedReadQueue = await noteQueueRecovery.list(store, {conversationId: hostReadingConv, scope: readScope, after: null, limit: 10});
    assert.deepEqual(unstartedReadQueue.items, []);
    await assert.rejects(noteSubmission.recovery.list(store, {conversationId: badOrdinaryNoteConv, pageId: readingNote, after: null, limit: 10}));

    const readingHostBackend = new NoteBackend(store, preparedReadingSub);
    const readingHostSnap = await readingHostBackend.read(`notes/root/${readingNote}.md`, true, false);
    assert.equal(readingHostSnap.text.includes('Helios'), true);
    const ordHostBackend = new NoteBackend(store, preparedOrdinary);
    const ordHostSnap = await ordHostBackend.read(`notes/root/${standaloneNote}.md`, true, false);
    assert.equal(ordHostSnap.name, 'Standalone note');

    assert.equal(await noteApplication.status(store, {conversationId: hostNoteConv, pageId: standaloneNote, turnId: preparedOrdinary.turn_id, itemId: randomUUID()}), null);
    assert.equal(await noteRejection.status(store, {conversationId: hostNoteConv, pageId: standaloneNote, turnId: preparedOrdinary.turn_id, itemId: randomUUID()}), null);
    assert.equal(await noteUndo.status(store, {conversationId: hostNoteConv, pageId: standaloneNote, turnId: preparedOrdinary.turn_id, itemId: randomUUID()}), null);
    await assert.rejects(noteApplication.status(store, {conversationId: badOrdinaryNoteConv, pageId: readingNote, turnId: randomUUID(), itemId: randomUUID()}));

    const sessionService = await AgentSessionService.fromAppStore(store);
    const ordConvId = ConversationId.fromUuid(hostNoteConv), readConvId = ConversationId.fromUuid(hostReadingConv);
    await sessionService.open(ordConvId);
    await sessionService.open(readConvId);
    await sessionService.commitPayload(ordConvId, preparedOrdinary.request_id, {
      type: 'turnStarted',
      taskKind: 'regular',
      turnId: preparedOrdinary.turn_id,
      contextSnapshotId: preparedOrdinary.context_snapshot_id,
      model: structuredClone(preparedOrdinary.input.model),
    });
    await sessionService.commitPayload(readConvId, preparedReadingSub.request_id, {
      type: 'turnStarted',
      taskKind: 'regular',
      turnId: preparedReadingSub.turn_id,
      contextSnapshotId: preparedReadingSub.context_snapshot_id,
      model: structuredClone(preparedReadingSub.input.model),
    });
    const ordSteerInputId = randomUUID(), readSteerInputId = randomUUID();
    const steeredOrd = await noteSteering.steer(store, {
      conversationId: hostNoteConv,
      scope: ordScope,
      turnId: preparedOrdinary.turn_id,
      inputId: ordSteerInputId,
      text: 'Steer ordinary note turn',
      userInput: [],
    });
    assert.equal(steeredOrd.inputId, ordSteerInputId);
    const steeredRead = await noteSteering.steer(store, {
      conversationId: hostReadingConv,
      scope: readScope,
      turnId: preparedReadingSub.turn_id,
      inputId: readSteerInputId,
      text: 'Steer reading note turn',
      userInput: [],
    });
    assert.equal(steeredRead.inputId, readSteerInputId);
    await assert.rejects(noteSteering.steer(store, {
      conversationId: badOrdinaryNoteConv,
      scope: badOrdScope,
      turnId: randomUUID(),
      inputId: randomUUID(),
      text: 'Must reject',
      userInput: [],
    }));
    await sessionService.commitPayload(ordConvId, randomUUID(), {type: 'turnFinished', turnId: preparedOrdinary.turn_id, outcome: 'canceled'});
    await sessionService.commitPayload(readConvId, randomUUID(), {type: 'turnFinished', turnId: preparedReadingSub.turn_id, outcome: 'canceled'});
    const recoveredOrdSteer = await noteSteering.recover(store, {conversationId: hostNoteConv, scope: ordScope, turnId: preparedOrdinary.turn_id});
    assert.equal(recoveredOrdSteer.inputs.length, 1);
    assert.equal(recoveredOrdSteer.inputs[0]?.inputId, ordSteerInputId);
    const recoveredReadSteer = await noteSteering.recover(store, {conversationId: hostReadingConv, scope: readScope, turnId: preparedReadingSub.turn_id});
    assert.equal(recoveredReadSteer.inputs.length, 1);
    assert.equal(recoveredReadSteer.inputs[0]?.inputId, readSteerInputId);
    await assert.rejects(noteSteering.recover(store, {conversationId: badOrdinaryNoteConv, scope: badOrdScope, turnId: randomUUID()}));

    const currentEpoch = (await agentReadSteeringHandoffs(store, {conversationId: hostReadingConv, expectedEpoch: null})).epoch;
    const cancelReadHandoff = await agentCancelUnregisteredSteeringHandoff(
      store,
      new FinishSteeringHandoff(
        new SteeringHandoffIntent(
          randomUUID(),
          hostReadingConv,
          preparedReadingSub.turn_id,
          randomUUID(),
          readQueueInputId,
          1n,
          currentEpoch,
          {kind: 'readingNote', resourceId: readingBlock},
          0,
          false,
          false,
          {kind: 'readingNote', resourceId: readingBlock},
          'Queued reading note item',
          [],
        ),
        currentEpoch,
      ),
    );
    assert.equal(cancelReadHandoff.family, 'agent.steering.handoff.cancel');
    await assert.rejects(
      agentCancelUnregisteredSteeringHandoff(
        store,
        new FinishSteeringHandoff(
          new SteeringHandoffIntent(
            randomUUID(),
            badOrdinaryNoteConv,
            randomUUID(),
            randomUUID(),
            randomUUID(),
            0n,
            currentEpoch,
            {kind: 'note', resourceId: readingNote},
            0,
            false,
            false,
            {kind: 'note', resourceId: readingNote},
            'Invalid handoff',
            [],
          ),
          currentEpoch,
        ),
      ),
    );

    db.get = origGet;
    db.all = origAll;
    assert.equal(dispatchedOps.includes('check_context_member_owner'), true);
    assert.equal(dispatchedOps.includes('read_context_note_owners'), true);
    assert.equal(dispatchedOps.includes('read_context_owner_notes'), true);
    assert.equal(dispatchedOps.includes('inventory_context_group'), true);
    assert.equal(dispatchedOps.includes('read_context_source'), true);
    assert.equal(dispatchedOps.includes('read_context_paper_metadata'), true);
    assert.equal(dispatchedOps.includes('describe_context_paper'), true);
    assert.equal(coreSql.some(sql => sql.includes('reading_note_sources')), false, `unexpected Core reading_note_sources SQL: ${JSON.stringify(coreSql.filter(s => s.includes('reading_note_sources')))}`);
    assert.equal(coreSql.some(sql => sql.includes('bibliographic_items')), false, `unexpected Core bibliographic_items SQL: ${JSON.stringify(coreSql.filter(s => s.includes('bibliographic_items')))}`);
    assert.equal(coreSql.some(sql => sql.includes('item_creators')), false, `unexpected Core item_creators SQL: ${JSON.stringify(coreSql.filter(s => s.includes('item_creators')))}`);
    assert.equal(coreSql.some(sql => sql.includes('from identifiers')), false, `unexpected Core identifiers SQL: ${JSON.stringify(coreSql.filter(s => s.includes('identifiers')))}`);
    assert.equal(coreSql.some(sql => sql.includes('from attachments')), false, `unexpected Core attachments SQL: ${JSON.stringify(coreSql.filter(s => s.includes('attachments')))}`);
    assert.equal(coreSql.some(sql => sql.includes('from manuscripts')), false, `unexpected Core manuscripts SQL: ${JSON.stringify(coreSql.filter(s => s.includes('manuscripts')))}`);
    assert.equal(coreSql.some(sql => sql.includes('from manuscript_files')), false, `unexpected Core manuscript_files SQL: ${JSON.stringify(coreSql.filter(s => s.includes('manuscript_files')))}`);
    assert.equal(coreSql.some(sql => sql.includes('from claims')), false, `unexpected Core claims SQL: ${JSON.stringify(coreSql.filter(s => s.includes('claims')))}`);
    assert.equal(coreSql.some(sql => sql.includes('paper_context_snapshots')), false, `unexpected Core paper_context_snapshots SQL: ${JSON.stringify(coreSql.filter(s => s.includes('paper_context_snapshots')))}`);
  } finally {
    await runtime.close();
    await rm(profile.root, {recursive: true, force: true});
  }
});
