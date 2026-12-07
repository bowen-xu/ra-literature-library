import assert from 'node:assert/strict';
import {cp, mkdtemp} from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {paperAnalysisMessage} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/analysis-history/contracts.js';
import {AiOverviewProfileContextSerde} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/candidate-contracts.js';
import {ContextSourceProviders} from '../../../../ra-workbench/services/core/src/agent/context-session/source-providers.mts';
import {readIn, saveConfiguration} from '../../../../ra-workbench/services/core/src/agent/context-session/configuration.mts';
import {installDefaults} from '../../../../ra-workbench/services/core/src/agent/skills/bundled.mts';
import {PrepareRequest} from '../../../../ra-workbench/services/core/src/ai/paper-reading-contracts.mts';
import {AiCommandError} from '../../../../ra-workbench/services/core/src/ai/error.mts';
import {LiteratureTraceService} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-trace/service.mts';
import {seed, withDb} from '../../../../ra-workbench/services/core/tests/original/runtime-plugins/literature-trace/context-metadata-original/data.mts';
import type {Fixture} from '../../../../ra-workbench/services/core/tests/original/runtime-plugins/literature-trace/context-metadata-original/fixture.mts';
import {seededTask} from '../../../../ra-workbench/services/core/tests/original/runtime-plugins/literature-trace/context-metadata-original/actual-analysis-overview-fixture.mts';
import {preparedContext} from '../../../../ra-workbench/services/core/tests/original/runtime-plugins/literature-trace/context-metadata-original/actual-package-fixture.mts';
import {createProfile, openRuntime} from './literature-backend-harness.mts';

test('analysis admission rechecks real package inventory before publication', async () => {
  const profile = await createProfile();
  const workbenchTmp = path.resolve('ra-workbench/.tmp');
  const selected = await mkdtemp(path.join(workbenchTmp, 'analysis-inventory-'));
  const previousPackage = process.env.RESEARCH_ASSISTANT_TEST_LITERATURE_PACKAGE;
  await cp(path.join(profile.packagesDir, 'literature_library'), path.join(selected, 'package'), {recursive: true});
  process.env.RESEARCH_ASSISTANT_TEST_LITERATURE_PACKAGE = path.join(selected, 'package');
  const runtime = await openRuntime(profile, {compose: true});
  const service = new LiteratureTraceService(runtime.catalog);
  let savedSnapshot: {paperId: string; snapshotId: string; expectedContextHash: string} | undefined;
  try {
    const store = runtime.store.withNativeNoteTrace({service, packageKey: runtime.litKey});
    await seed(store, 'paper');
    const fixture = {store, _data: {path: profile.dataDir}} as unknown as Fixture;
    const [, input] = await seededTask(fixture);
    await installDefaults(store.agentConfigurationDirectory());
    const prepared = await withDb(store, db => preparedContext(db, 'paper', ['selected']));
    const imageId = prepared.imageRequests[0]?.contextItemId;
    assert.ok(imageId);
    const imageDraft = {contextItemId: imageId, dataUrl: 'data:image/png;base64,iVBORw0KGgpzeW50aWM='};
    const [, snapshot] = await service.prepareAnalysisContext(store, runtime.litKey, new PrepareRequest('paper', ['selected'], [imageDraft]));
    savedSnapshot = {paperId: 'paper', snapshotId: snapshot.snapshotId, expectedContextHash: snapshot.contextHash};
    const preview = await service.previewPaperContext(store, runtime.litKey, savedSnapshot);
    assert.ok('Ok' in preview);
    assert.ok(preview.Ok.items.some(item => item.item.kind === 'picture'));
    const [, repeated] = await service.prepareAnalysisContext(store, runtime.litKey, new PrepareRequest('paper', ['selected'], [imageDraft]));
    assert.deepEqual(repeated, snapshot);
    assert.ok(input.template && input.modelSelection);
    const template = await service.resolveAnalysisTemplate(store, runtime.litKey, 'paper', input.template);
    const workflow = await service.createAnalysisWorkflow(store, runtime.litKey, {paperId: 'paper', contextSnapshotId: snapshot.snapshotId, providerId: input.modelSelection.providerId, modelId: input.modelSelection.modelId, reasoningEffort: input.modelSelection.reasoningEffort, promptSetVersion: 'paper-analysis-tools-v3'});
    assert.ok(workflow.conversationId);
    const [decision] = await service.analysisWorkflowDecision(runtime.litKey, {kind: 'overviewMessages', workflow: structuredClone(workflow)});
    assert.equal(decision.kind, 'messages');
    if (decision.kind !== 'messages') throw new Error('expected analysis messages');
    const messages = [...decision.messages, paperAnalysisMessage('task_prompt', Buffer.from(AiOverviewProfileContextSerde.encode(template)).toString('utf8'))];
    const current = await withDb(store, db => readIn(db, workflow.conversationId!));
    const group = {kind: 'paperGroup', resourceId: 'paper', parts: [], newMemberAccess: 'readWrite', groupAccess: 'readWrite'};
    await saveConfiguration(store, {conversationId: workflow.conversationId, expectedRevision: current?.revision ?? 0n, state: {schemaVersion: 1, persistent: [{label: 'paper', resource: group}], temporary: []}});
    const providers = store.contextSourceProviders();
    assert.ok(providers?.provider('paperGroup')?.inventory);
    let asks = 0;
    const answers: unknown[] = [];
    let mode: 'failure' | 'change' | 'stable' = 'failure';
    const observed = ContextSourceProviders.new([{pluginId: 'inventory-test', packageKey: 'a'.repeat(64), contextSources: [{kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'test.inventory'}]}], async input => {
      asks += 1;
      if (mode === 'failure') throw new Error('synthetic inventory failure');
      if (mode === 'change' && asks === 2) await withDb(store, db => db.run("update attachments set display_name='changed.pdf' where id='selected'"));
      const answer = await providers.question('paperGroup', 'inventory', input.question!, input.signal);
      answers.push(answer);
      return answer;
    }).providers;
    assert.ok(observed);
    const routed = store.withContextSourceProviders(observed);
    const request = () => ({workflowId: workflow.id, turnKind: 'paper_overview', messages: structuredClone(messages), resources: [[], [], []] as const});
    const counts = () => withDb(store, async db => {
      const row = await db.get('select (select count(*) from paper_analysis_turn_attempts) as attempts, (select count(*) from agent_submissions where conversation_id=?1) as submissions, (select count(*) from agent_paper_analysis_submissions where conversation_id=?1) as bindings', [workflow.conversationId]);
      assert.ok(row);
      return [Number(row.attempts), Number(row.submissions), Number(row.bindings)];
    });
    await assert.rejects(service.startAnalysisAttempt(routed, runtime.litKey, request()), error => error instanceof AiCommandError && error.code() === 'temporary_unavailable');
    assert.equal(asks, 1);
    assert.deepEqual(await counts(), [0, 0, 0]);
    mode = 'change';
    asks = 0;
    await assert.rejects(service.startAnalysisAttempt(routed, runtime.litKey, request()), error => error instanceof AiCommandError && error.code() === 'plugin_host_source_changed');
    assert.equal(asks, 2);
    assert.deepEqual(answers, [
      {kind: 'paperGroup', resourceId: 'paper', members: [{id: 'selected', label: 'fixture.pdf'}]},
      {kind: 'paperGroup', resourceId: 'paper', members: [{id: 'selected', label: 'changed.pdf'}]},
    ]);
    assert.deepEqual(await counts(), [0, 0, 0]);
    mode = 'stable';
    asks = 0;
    const started = await service.startAnalysisAttempt(routed, runtime.litKey, request());
    assert.equal(asks, 2);
    assert.equal(started.status, 'overview_running');
    assert.deepEqual(await counts(), [1, 1, 1]);
    const [, protectedSnapshot] = await service.prepareAnalysisContext(store, runtime.litKey, new PrepareRequest('paper', ['selected'], [imageDraft]));
    assert.deepEqual(protectedSnapshot, snapshot);
  } finally {
    await service.shutdown();
    await runtime.close();
    if (previousPackage === undefined) delete process.env.RESEARCH_ASSISTANT_TEST_LITERATURE_PACKAGE;
    else process.env.RESEARCH_ASSISTANT_TEST_LITERATURE_PACKAGE = previousPackage;
  }
  assert.ok(savedSnapshot);
  const reopened = await openRuntime(profile, {compose: true});
  const reopenedService = new LiteratureTraceService(reopened.catalog);
  try {
    const preview = await reopenedService.previewPaperContext(reopened.store, reopened.litKey, savedSnapshot);
    assert.ok('Ok' in preview);
    assert.ok(preview.Ok.items.some(item => item.item.kind === 'picture'));
    const count = await withDb(reopened.store, db => db.get('select count(*) as count from paper_context_snapshots'));
    assert.equal(Number(count?.count), 1);
  } finally {
    await reopenedService.shutdown();
    await reopened.close();
  }
});
