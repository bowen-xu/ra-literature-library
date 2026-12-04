/** Reading sessions over the built literature package, composed the way the application
 * composes a store at start (plan 5.18, third step): the package's own backend confirms,
 * through the Core participant, the scope of a session of the kind it provides, before
 * Core restores a submission or reads the conversation's queue. Synthetic item,
 * snapshot, preparation source and model; the profile and its data live under `/tmp`. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import type {PaperContextPreview} from '../../../../ra-workbench/services/core/src/ai/paper-reading-contracts.mts';
import type {PaperReadingSource} from '../../../../ra-workbench/services/core/src/ai/paper-reading-source.mts';
import {StaticPaperContextReader} from '../../../../ra-workbench/services/core/src/agent/reading-context.mts';
import type {SubmissionRecord} from '@research-assistant/agent-core/submission';
import {PaperPrepareIntent} from '../../../../ra-workbench/services/core/src/data-interface/sql-immediate/paper-prepare.mts';
import type {Database} from '../../../../ra-workbench/services/core/src/data-interface/database.mts';
import {PluginDataError} from '../../../../ra-workbench/services/core/src/plugin-data/errors.mts';
import type {SessionKindProviders} from '../../../../ra-workbench/services/core/src/agent/session-kinds.mts';
import {AgentModelResolver, JsonCredentialStore} from '../../../../ra-workbench/services/core/src/ai/index.mts';
import type {AppStore} from '../../../../ra-workbench/services/core/src/storage/app-store.mts';
import {createProfile, openRuntime, type Profile, type Runtime} from './literature-backend-harness.mts';

export const MODEL = {providerId: 'deepseek', modelId: 'deepseek-v4-pro', revision: null};
export const MODE = 'deepSeekNonThinking';
export const contextHash = 'a'.repeat(64);
const PART = {id: 'item-1', attachmentId: 'attachment', contentSha256: 'b'.repeat(64), parseRunId: 'parse', rawRef: '#/texts/0', kind: 'text', label: null,
  pageIndex: 0, regions: [], charspan: null, sourceTextHash: null, text: '原证据 Ω 🧪', tableJson: null, imageContentSha256: null} as const;

export interface Item {readonly id: string; readonly snapshot: string; readonly conversation: string}

/** The item's frozen context, as the package's snapshot port would state it. */
function source(item: Item): PaperReadingSource {
  const preview = (): PaperContextPreview => ({schemaVersion: 1, paperId: item.id, snapshotId: item.snapshot, contextHash,
    attachments: [{attachmentId: 'attachment', contentSha256: 'b'.repeat(64), parseRunId: 'parse', ordinal: 0n}], items: [{sourceId: 'paper-source-1', item: PART}]});
  function unused(): never {throw new Error('unexpected synthetic source callback');}
  return {attachmentPath: unused, prepare: unused, snapshotReady: unused, build: unused, persist: unused, load: unused, recanonicalize: unused,
    async preview(_db, request) {assert.deepEqual(request, {paperId: item.id, snapshotId: item.snapshot, expectedContextHash: contextHash}); return preview();},
    latest: unused, snapshotHash: unused, validationLatestSnapshot: unused, snapshotEvidenceRows: unused, itemGeometry: unused, frozenEvidenceBelongs: unused, saveImages: unused, validateImages: unused};
}

export interface ReadingRuntime extends Runtime {
  /** The store with the reading source of these runs; its reading kind is provided by the built package. */
  readonly reading: AppStore;
  readonly kinds: SessionKindProviders;
  readonly models: AgentModelResolver;
  /** Prepares a reading submission for the item over its frozen context, the way the application prepares it. */
  prepare(item: Item, text: string): Promise<SubmissionRecord>;
  /** What the application answers about the preparation of a request, stated as it was prepared. */
  status(item: Item, requestId: string, text: string): Promise<{readonly kind: string}>;
}

/** A fresh or reopened profile whose store is composed from the built packages. */
export async function openReading(profile: Profile): Promise<ReadingRuntime> {
  const runtime = await openRuntime(profile, {compose: true});
  // The model routes and the credential Core's own fixtures use; no provider is called.
  const guard = await runtime.store.connection();
  try {
    await guard.raw.run("insert into llm_provider_configs(provider_id,enabled,base_url,timeout_ms,updated_at) values ('deepseek',1,'',60000,'now') on conflict(provider_id) do update set enabled=1,base_url=''", []);
    for (const [kind, id, model] of [['default', 'text', 'default-fixture'], ['use_case', 'note_agent', 'note-fixture']]) {
      await guard.raw.run("insert into llm_model_routes(route_kind,route_id,model_kind,provider_id,model_id,updated_at) values (?1,?2,'text','deepseek',?3,'now') on conflict(route_kind,route_id) do update set provider_id='deepseek',model_id=excluded.model_id", [kind, id, model]);
    }
  } finally {await guard.close();}
  const credentials = JsonCredentialStore.fromPath(join(profile.root, 'credentials.json'));
  await credentials.set('deepseek', 'synthetic-reading-fixture');
  const kinds = runtime.store.sessionKinds();
  assert.ok(kinds !== null, 'the built package provides no kind of submission');
  assert.equal(kinds.provider('paper')?.pluginId, 'literature_library', 'the reading kind is not provided by the literature package');
  assert.equal(kinds.provider('paper')?.check.operation, 'check_reading_scope');
  assert.deepEqual(runtime.reports, [], 'the composition reported something about the packages');
  const models = AgentModelResolver.fromAppStore(runtime.store, credentials);
  const intent = (item: Item, requestId: string, text: string) => new PaperPrepareIntent({conversationId: item.conversation, requestId, paperId: item.id, paperContextSnapshotId: item.snapshot,
    expectedContextHash: contextHash, retrieval: null, text, userInput: [{type: 'text', text, textElements: []}],
    model: {provider_id: MODEL.providerId, model_id: MODEL.modelId, reasoning_effort: null, service_tier: null}, sessionConfig: null, turnConfig: null}, null);
  const database = () => runtime.store.sharedAgentConnection() as Database;
  return Object.assign(runtime, {reading: runtime.store, kinds, models,
    async prepare(item, text) {
      const store = runtime.store.withTestPaperReadingSource(source(item)), requestId = randomUUID(), command = intent(item, requestId, text);
      const [record] = await database().preparePaperWithReader(command, {store, model: [MODEL, null, null]}, new StaticPaperContextReader(source(item)));
      assert.ok(record !== undefined, 'the preparation published no record'); return record;
    },
    status: async (item, requestId, text) => await database().paperPrepareStatusWithReader(intent(item, requestId, text), new StaticPaperContextReader(source(item))) as {readonly kind: string},
  });
}

/** One item with a snapshot, and a conversation bound to it, in the profile's store. */
export async function seed(runtime: ReadingRuntime): Promise<Item> {
  const item = {id: randomUUID(), snapshot: randomUUID(), conversation: randomUUID()};
  const guard = await runtime.store.connection();
  try {
    await guard.raw.run("insert into bibliographic_items(id,item_type,title,created_at,updated_at) values(?1,'journalArticle','Synthetic','now','now')", [item.id]);
    await guard.raw.run("insert into paper_context_snapshots(id,paper_id,context_hash,context_schema_version,created_at) values(?1,?2,?3,1,'now')", [item.snapshot, item.id, contextHash]);
    await guard.raw.run("insert into agent_conversations(id,title) values(?1,'Reading')", [item.conversation]);
    await guard.raw.run("insert into agent_conversation_bindings(conversation_id,resource_kind,resource_id) values(?1,'paper',?2)", [item.conversation, item.id]);
  } finally {await guard.close();}
  return item;
}

/** Moves the item into the trash and back, the way the package's own operations do. */
export async function trash(runtime: ReadingRuntime, item: Item, trashed: boolean): Promise<void> {
  const guard = await runtime.store.connection();
  try {await guard.raw.run('update bibliographic_items set trashed_at=?2 where id=?1', [item.id, trashed ? '2026-12-05T00:00:00.000Z' : null]);} finally {await guard.close();}
}

/** Counts, and can refuse, the scope checks Core asks of the built package. */
export function observe(runtime: ReadingRuntime): {readonly asked: unknown[]; refuse(next: boolean): void} {
  const asked: unknown[] = [];
  let refusing = false;
  const run = runtime.dataService.run.bind(runtime.dataService);
  runtime.dataService.run = async request => {
    if (request.operation !== 'check_reading_scope') return run(request);
    asked.push(request.payload);
    if (refusing) {refusing = false; throw new PluginDataError('plugin_backend_exited', 'the backend is gone', 'notStarted');}
    return run(request);
  };
  return {asked, refuse() {refusing = true;}};
}
