/** Reading sessions over the built literature package, composed the way the application
 * composes a store at start (plan 5.18, third step). A submission of a session is prepared
 * by the package's own backend in a transaction of its own: it reads the item's frozen
 * snapshot from the rows, verifies it the way the host verifies it, and settles Core's
 * records through the `core.agent-sessions` participant. The same backend confirms the
 * scope of a session before Core restores a submission or reads the conversation's queue.
 * Synthetic item, attachment, parse run and snapshot — one whose stored hash verifies —
 * and a synthetic model; the profile and its data live under `/tmp`. No provider is called. */
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {mkdir, writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import type {SubmissionRecord} from '@research-assistant/agent-core/submission';
import * as submission from '../../../../ra-workbench/services/core/src/agent/reading-submission.mts';
import {PluginDataError} from '../../../../ra-workbench/services/core/src/plugin-data/errors.mts';
import type {SessionKindProviders} from '../../../../ra-workbench/services/core/src/agent/session-kinds.mts';
import {AgentModelResolver, JsonCredentialStore} from '../../../../ra-workbench/services/core/src/ai/index.mts';
import {accept} from '../../../../ra-workbench/services/core/src/runtime-plugins/native/package.mts';
import {NativeProfile} from '../../../../ra-workbench/services/core/src/runtime-plugins/native/profile.mts';
import type {AppStore} from '../../../../ra-workbench/services/core/src/storage/app-store.mts';
import {digestSnapshot, type SnapshotDigestInput} from '../../backend/src/paper-context-preview.mts';
import {createProfile, openRuntime, type Profile, type Runtime} from './literature-backend-harness.mts';

export const MODEL = {providerId: 'deepseek', modelId: 'deepseek-v4-pro', revision: null};
export const MODE = 'deepSeekNonThinking';
/** The text of the one text item of a snapshot. */
export const CONTEXT_TEXT = '原证据 Ω 🧪';
const PDF = Buffer.from('%PDF-1.4\n%reading-fixture\n');
const PDF_SHA = createHash('sha256').update(PDF).digest('hex');
/** A 1×1 PNG: the image of a snapshot that has a picture, named by the hash of its bytes. */
export const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
export const PICTURE_SHA = createHash('sha256').update(PICTURE).digest('hex');
const NOW = '2026-12-05T00:00:00.000Z';

export interface Item {readonly id: string; readonly attachment: string; readonly parseRun: string; readonly conversation: string; /** `paper-context-<hash>`, the snapshot's identity as the host states it. */ readonly snapshot: string; /** The hash of the snapshot's rows, as the host verifies it. */ readonly hash: string}

/** The item's frozen context: one parsed attachment, one text item and, with `picture`, one
 * picture whose image is an object of the content store — in the order the host's codec states them. */
export function snapshotOf(item: Pick<Item, 'id' | 'attachment' | 'parseRun'>, picture = false): SnapshotDigestInput {
  const items: SnapshotDigestInput['items'][number][] = [{id: 'item-1', attachmentId: item.attachment, contentSha256: PDF_SHA, parseRunId: item.parseRun, rawRef: '#/texts/0', kind: 'text',
    label: null, pageIndex: 0, regions: [], charspan: null, sourceTextHash: null, text: CONTEXT_TEXT, tableJson: null, imageContentSha256: null}];
  if (picture) items.push({id: 'item-2', attachmentId: item.attachment, contentSha256: PDF_SHA, parseRunId: item.parseRun, rawRef: '#/pictures/0', kind: 'picture', label: null,
    pageIndex: 0, regions: [{pageIndex: 0, rect: {x: 0.1, y: 0.1, width: 0.5, height: 0.5}}], charspan: null, sourceTextHash: null, text: null, tableJson: null, imageContentSha256: PICTURE_SHA});
  return {contextSchemaVersion: 1n, paperId: item.id,
    attachments: [{attachmentId: item.attachment, contentSha256: PDF_SHA, parseRunId: item.parseRun, ordinal: 0n}], items};
}
/** The request of a preparation as the application states it. */
export const requestOf = (item: Item, requestId: string, text: string): submission.PrepareRequest => ({conversationId: item.conversation, requestId, paperId: item.id,
  paperContextSnapshotId: item.snapshot, expectedContextHash: item.hash, retrieval: null, text, userInput: [{type: 'text', text, textElements: []}],
  model: {provider_id: MODEL.providerId, model_id: MODEL.modelId, reasoning_effort: null, service_tier: null}, sessionConfig: null, turnConfig: null});

export interface ReadingRuntime extends Runtime {
  /** The store with its reading kind provided by the built package. */
  readonly reading: AppStore;
  readonly kinds: SessionKindProviders;
  readonly models: AgentModelResolver;
  /** Prepares a reading submission for the item over its frozen context, the way the application prepares it. */
  prepare(item: Item, text: string): Promise<SubmissionRecord>;
  /** What the application answers about the preparation of a request, stated as it was prepared: `committed` or `unconfirmed`. */
  status(item: Item, requestId: string, text: string): Promise<{readonly kind: string}>;
}

/** A fresh or reopened profile whose store is composed from the built packages. */
export async function openReading(profile: Profile): Promise<ReadingRuntime> {
  const runtime = await openRuntime(profile, {compose: true});
  // Core's native admission admits the built package as it is, with everything its manifest declares
  // (`data`, `backend` and `agent`): from 2026-12-04 it refused every package with an `agent` section.
  assert.equal((await accept(runtime.catalog, runtime.litKey, NativeProfile.SourceTrace)).packageKey, runtime.litKey, 'Core refuses the built literature package');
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
  const models = AgentModelResolver.fromAppStore(runtime.store, credentials), store = runtime.store;
  const kinds = runtime.store.sessionKinds();
  assert.ok(kinds !== null, 'the built package provides no kind of submission');
  assert.equal(kinds.provider('paper')?.pluginId, 'literature_library', 'the reading kind is not provided by the literature package');
  assert.equal(kinds.provider('paper')?.check.operation, 'check_reading_scope');
  assert.deepEqual([kinds.provider('paper')?.prepare?.operation.name, kinds.provider('paper')?.prepare?.lookup.name], ['prepare_reading_submission', 'lookup_reading_submission'],
    'the reading kind does not declare the preparation of the built package');
  assert.deepEqual(runtime.reports, [], 'the composition reported something about the packages');
  return Object.assign(runtime, {reading: store, kinds, models,
    prepare: async (item: Item, text: string) => submission.prepare(store, models, requestOf(item, randomUUID(), text)),
    status: async (item: Item, requestId: string, text: string) => ({kind: (await submission.prepareStatus.readWithEpoch(store, requestOf(item, requestId, text), null)).status.type})});
}

/** One item with a parsed attachment and a snapshot whose stored hash verifies — with `picture`,
 * one whose picture has its image in the content store — and a conversation bound to it, in the profile's store. */
export async function seed(runtime: ReadingRuntime, options: {readonly picture?: boolean} = {}): Promise<Item> {
  const parsed = {id: randomUUID(), attachment: randomUUID(), parseRun: randomUUID(), conversation: randomUUID()};
  const snapshot = snapshotOf(parsed, options.picture === true), hash = digestSnapshot(snapshot);
  const item: Item = {...parsed, hash, snapshot: `paper-context-${hash}`};
  const relative = `reading/${item.hash.slice(0, 2)}/${item.hash}.pdf`;
  await mkdir(dirname(join(runtime.store.contentDirectory(), relative)), {recursive: true});
  await writeFile(join(runtime.store.contentDirectory(), relative), PDF);
  // The picture's image, where the content store keeps the images of a reading: `ai-reading-images/<sha>/<sha>/<sha>.png`.
  const picture = `ai-reading-images/${PICTURE_SHA.slice(0, 2)}/${PICTURE_SHA.slice(2, 4)}/${PICTURE_SHA}.png`;
  if (options.picture === true) {
    await mkdir(dirname(join(runtime.store.contentDirectory(), picture)), {recursive: true});
    await writeFile(join(runtime.store.contentDirectory(), picture), PICTURE);
  }
  const guard = await runtime.store.connection();
  try {
    const db = guard.raw;
    // The same bytes are one object of the store, whichever item was seeded first.
    await db.run("insert into content_objects(sha256,relative_path,mime_type,byte_size,created_at) values(?1,?2,'application/pdf',?3,?4) on conflict(sha256) do nothing", [PDF_SHA, relative, PDF.byteLength, NOW]);
    if (options.picture === true) await db.run("insert into content_objects(sha256,relative_path,mime_type,byte_size,created_at) values(?1,?2,'image/png',?3,?4) on conflict(sha256) do nothing", [PICTURE_SHA, picture, PICTURE.byteLength, NOW]);
    await db.run("insert into bibliographic_items(id,item_type,title,created_at,updated_at) values(?1,'journalArticle','Synthetic',?2,?2)", [item.id, NOW]);
    await db.run("insert into attachments(id,item_id,content_sha256,display_name,created_at) values(?1,?2,?3,'synthetic.pdf',?4)", [item.attachment, item.id, PDF_SHA, NOW]);
    await db.run("insert into docling_parse_runs(id,item_id,attachment_id,content_sha256,service_base_url,docling_status,parse_status,raw_response,created_at,finished_at)\n      values(?1,?2,?3,?4,'http://127.0.0.1:1/','ok','success','{}',?5,?5)", [item.parseRun, item.id, item.attachment, PDF_SHA, NOW]);
    await db.run("insert into paper_context_snapshots(id,paper_id,context_hash,context_schema_version,created_at) values(?1,?2,?3,1,?4)", [item.snapshot, item.id, item.hash, NOW]);
    await db.run("insert into paper_context_attachments(snapshot_id,ordinal,attachment_id,content_sha256,parse_run_id) values(?1,0,?2,?3,?4)", [item.snapshot, item.attachment, PDF_SHA, item.parseRun]);
    for (const entry of snapshot.items) await db.run(`insert into paper_context_items(snapshot_id,context_item_id,attachment_id,content_sha256,parse_run_id,raw_ref,item_kind,label,page_index,regions_json,
      charspan_json,source_text_hash,text_content,table_json,image_content_sha256,created_at) values(?1,?2,?3,?4,?5,?6,?7,null,0,?8,null,null,?9,null,?10,?11)`,
    [item.snapshot, entry.id, item.attachment, PDF_SHA, item.parseRun, entry.rawRef, entry.kind, JSON.stringify(entry.regions), entry.text, entry.imageContentSha256, NOW]);
    await db.run("insert into agent_conversations(id,title) values(?1,'Reading')", [item.conversation]);
    await db.run("insert into agent_conversation_bindings(conversation_id,resource_kind,resource_id) values(?1,'paper',?2)", [item.conversation, item.id]);
  } finally {await guard.close();}
  return item;
}

/** Moves the item into the trash and back, the way the package's own operations do. */
export async function trash(runtime: ReadingRuntime, item: Item, trashed: boolean): Promise<void> {
  const guard = await runtime.store.connection();
  try {await guard.raw.run('update bibliographic_items set trashed_at=?2 where id=?1', [item.id, trashed ? NOW : null]);} finally {await guard.close();}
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
