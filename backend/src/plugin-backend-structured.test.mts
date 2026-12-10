import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {createLiteratureStructuredHandlers} from './plugin-backend-structured.mts';

type Row = readonly DataValue[];

const textVal = (value: string): DataValue => ({kind: 'text', value});
const optTextVal = (value: string | null): DataValue => value === null ? {kind: 'null', value: null} : {kind: 'text', value};
const intVal = (value: number): DataValue => ({kind: 'integer', value: BigInt(value)});
const optIntVal = (value: number | null): DataValue => value === null ? {kind: 'null', value: null} : {kind: 'integer', value: BigInt(value)};

function paramStr(params: readonly DataValue[], idx: number): string {
  const v = params[idx];
  assert.equal(v?.kind, 'text');
  return v.value;
}
function paramOptStr(params: readonly DataValue[], idx: number): string | null {
  const v = params[idx];
  if (!v || v.kind === 'null') return null;
  assert.equal(v.kind, 'text');
  return v.value;
}
function paramInt(params: readonly DataValue[], idx: number): number {
  const v = params[idx];
  assert.equal(v?.kind, 'integer');
  return Number(v.value);
}
function paramOptInt(params: readonly DataValue[], idx: number): number | null {
  const v = params[idx];
  if (!v || v.kind === 'null') return null;
  assert.equal(v.kind, 'integer');
  return Number(v.value);
}

interface StoredResource {
  id: string;
  kind: string;
  paperId: string | null;
  title: string;
  revision: number;
  content: string | null;
  baseline: string | null;
  reviewed: string;
  protectedFields: string;
  templateId: string | null;
  templateRevision: number | null;
}

interface StoredRevision {
  resourceId: string;
  revision: number;
  content: string | null;
  baseline: string | null;
  reviewed: string;
  protectedFields: string;
  editorKind: string;
  sourceSnapshotId: string | null;
  templateId: string | null;
  templateRevision: number | null;
}

interface StoredDraft {
  id: string;
  resourceId: string;
  scope: string;
  convId: string | null;
  baseRevision: number;
  revision: number;
  content: string;
  contentHash: string;
  sourceSnapshotId: string | null;
  errorsJson: string;
}

function createMemoryStore() {
  const papers = new Set<string>(['11111111-1111-4111-8111-111111111111']);
  const resources = new Map<string, StoredResource>();
  const revisions: StoredRevision[] = [];
  const drafts = new Map<string, StoredDraft>();
  const creations = new Map<string, {resourceId: string; convId: string | null}>();
  const receipts = new Map<string, {resourceId: string; revision: number; contentHash: string; operation: string; requestHash: string}>();
  const operations = new Map<string, {requestHash: string; resultJson: string}>();
  const intents = new Map<string, {requestHash: string; draftId: string; draftRevision: number}>();
  const fieldSources: {resourceId: string; revision: number; fieldId: string; source: string}[] = [];
  const legacyImports = new Set<string>();
  const hbsReceipts = new Map<string, {fingerprint: string; resultJson: string}>();
  const hbsPreservations = new Map<string, {revision: number; checkpointJson: string}>();

  function ctx(payload: JsonValue): OperationContext {
    return {
      payload,
      async read(id: string, params: readonly DataValue[] = []): Promise<readonly Row[]> {
        switch (id) {
          case 'structured-paper-active':
            return [[intVal(papers.has(paramStr(params, 0)) ? 1 : 0)]];
          case 'structured-list-ids': {
            const paperId = paramOptStr(params, 0);
            return [...resources.values()]
              .filter(r => paperId === null || r.paperId === paperId)
              .map(r => [textVal(r.id)]);
          }
          case 'structured-find-by-paper': {
            const paperId = paramStr(params, 0), kind = paramStr(params, 1);
            const found = [...resources.values()].find(r => r.paperId === paperId && r.kind === kind);
            return found ? [[textVal(found.id)]] : [];
          }
          case 'structured-get-header': {
            const r = resources.get(paramStr(params, 0));
            return r ? [[textVal(r.id), textVal(r.kind), optTextVal(r.paperId), textVal(r.title), intVal(r.revision)]] : [];
          }
          case 'structured-get': {
            const r = resources.get(paramStr(params, 0));
            return r ? [[
              textVal(r.id), textVal(r.kind), optTextVal(r.paperId), textVal(r.title), intVal(r.revision),
              optTextVal(r.content), optTextVal(r.baseline), textVal(r.reviewed), optTextVal(r.templateId), optIntVal(r.templateRevision),
            ]] : [];
          }
          case 'structured-get-version': {
            const rid = paramStr(params, 0), rev = paramInt(params, 1);
            const v = revisions.find(x => x.resourceId === rid && x.revision === rev);
            return v ? [[optTextVal(v.content), optTextVal(v.baseline), textVal(v.reviewed), optTextVal(v.templateId), optIntVal(v.templateRevision)]] : [];
          }
          case 'structured-get-draft': {
            const d = drafts.get(`${paramStr(params, 0)}:${paramStr(params, 1)}`);
            return d ? [[textVal(d.id), textVal(d.resourceId), intVal(d.baseRevision), intVal(d.revision), textVal(d.content), textVal(d.contentHash), optTextVal(d.convId), textVal(d.errorsJson)]] : [];
          }
          case 'structured-draft-exists': {
            const rid = paramStr(params, 0);
            return [[intVal([...drafts.values()].some(d => d.resourceId === rid) ? 1 : 0)]];
          }
          case 'structured-latest-draft-owner': {
            const rid = paramStr(params, 0);
            const d = [...drafts.values()].find(x => x.resourceId === rid);
            return d ? [[optTextVal(d.convId)]] : [];
          }
          case 'structured-creation-get': {
            const c = creations.get(paramStr(params, 0));
            return c ? [[textVal(c.resourceId), optTextVal(c.convId)]] : [];
          }
          case 'structured-operation-get': {
            const op = operations.get(paramStr(params, 0));
            return op ? [[textVal(op.requestHash), textVal(op.resultJson)]] : [];
          }
          case 'structured-receipt-get': {
            const rec = receipts.get(paramStr(params, 0));
            return rec ? [[textVal(rec.resourceId), intVal(rec.revision), textVal(rec.contentHash), textVal(rec.requestHash)]] : [];
          }
          case 'structured-write-intent-get': {
            const it = intents.get(paramStr(params, 0));
            return it ? [[textVal(it.requestHash), textVal(it.draftId), intVal(it.draftRevision)]] : [];
          }
          case 'structured-draft-source-by-scope': {
            const d = drafts.get(`${paramStr(params, 0)}:${paramStr(params, 1)}`);
            return d ? [[optTextVal(d.sourceSnapshotId)]] : [];
          }
          case 'structured-draft-source-by-id-rev': {
            const idVal = paramStr(params, 0), rev = paramInt(params, 1);
            const d = [...drafts.values()].find(x => x.id === idVal && x.revision === rev);
            return d ? [[optTextVal(d.sourceSnapshotId)]] : [];
          }
          case 'structured-draft-source-by-id': {
            const idVal = paramStr(params, 0);
            const d = [...drafts.values()].find(x => x.id === idVal);
            return d ? [[optTextVal(d.sourceSnapshotId)]] : [];
          }
          case 'structured-get-protected-fields': {
            const r = resources.get(paramStr(params, 0));
            return r ? [[textVal(r.protectedFields)]] : [];
          }
          case 'structured-get-revision-protected-fields': {
            const rid = paramStr(params, 0), rev = paramInt(params, 1);
            const v = revisions.find(x => x.resourceId === rid && x.revision === rev);
            return v ? [[textVal(v.protectedFields)]] : [];
          }
          case 'structured-latest-source-snapshot': {
            const rid = paramStr(params, 0);
            const v = [...revisions].reverse().find(x => x.resourceId === rid && x.sourceSnapshotId !== null);
            return v ? [[optTextVal(v.sourceSnapshotId)]] : [];
          }
          case 'structured-field-sources-list': {
            const rid = paramStr(params, 0), rev = paramInt(params, 1), fid = paramStr(params, 2);
            return fieldSources.filter(x => x.resourceId === rid && x.revision === rev && x.fieldId === fid).map(x => [textVal(x.source)]);
          }
          case 'structured-revisions-before': {
            const rid = paramStr(params, 0), rev = paramInt(params, 1);
            return [...revisions].filter(x => x.resourceId === rid && x.revision < rev).reverse().map(x => [intVal(x.revision), optTextVal(x.content), optTextVal(x.sourceSnapshotId)]);
          }
          case 'structured-revisions-all': {
            const rid = paramStr(params, 0);
            return [...revisions].filter(x => x.resourceId === rid).reverse().map(x => [intVal(x.revision), optTextVal(x.content), optTextVal(x.sourceSnapshotId)]);
          }
          case 'structured-revisions-review-all': {
            const rid = paramStr(params, 0);
            return [...revisions].filter(x => x.resourceId === rid).reverse().map(x => [optTextVal(x.content), textVal(x.reviewed)]);
          }
          case 'structured-revisions-ids-desc': {
            const rid = paramStr(params, 0);
            return [...revisions].filter(x => x.resourceId === rid).reverse().map(x => [intVal(x.revision)]);
          }
          case 'structured-revision-source-by-content':
          case 'structured-revision-source-get':
            return [];
          case 'structured-revision-content-get': {
            const rid = paramStr(params, 0), rev = paramInt(params, 1);
            const v = revisions.find(x => x.resourceId === rid && x.revision === rev);
            return v ? [[optTextVal(v.content)]] : [];
          }
          case 'structured-history-receipt-exists': {
            const rid = paramStr(params, 0), rev = paramInt(params, 1);
            const ok = [...receipts.values()].some(r => r.resourceId === rid && r.revision === rev && (r.operation === 'write' || r.operation === 'review'));
            return [[intVal(ok ? 1 : 0)]];
          }
          case 'structured-legacy-imported':
            return [[intVal(legacyImports.has(paramStr(params, 0)) ? 1 : 0)]];
          case 'structured-legacy-has-data':
          case 'structured-legacy-touched':
            return [[intVal(0)]];
          case 'structured-legacy-profiles-list':
          case 'reading-evidence-validation-latest':
          case 'structured-evidence-paper-items':
            return [];
          case 'structured-startup-papers':
            return [...papers].map(p => [textVal(p)]);
          case 'structured-startup-global-template-count':
            return [[intVal([...resources.values()].filter(r => r.kind === 'readingTemplate' && r.paperId === null).length)]];
          default:
            throw new Error(`Unhandled read: ${id}`);
        }
      },
      async write(id: string, params: readonly DataValue[] = []): Promise<bigint> {
        switch (id) {
          case 'structured-ensure-paper-resource': {
            const rid = paramStr(params, 0), kind = paramStr(params, 1), paperId = paramStr(params, 2), title = paramStr(params, 3);
            if (![...resources.values()].some(r => r.paperId === paperId && r.kind === kind)) {
              resources.set(rid, {id: rid, kind, paperId, title, revision: 0, content: null, baseline: null, reviewed: '[]', protectedFields: '[]', templateId: null, templateRevision: null});
            }
            return 1n;
          }
          case 'structured-template-insert': {
            const rid = paramStr(params, 0), title = paramStr(params, 1);
            resources.set(rid, {id: rid, kind: 'readingTemplate', paperId: null, title, revision: 0, content: null, baseline: null, reviewed: '[]', protectedFields: '[]', templateId: null, templateRevision: null});
            return 1n;
          }
          case 'structured-creation-insert':
            creations.set(paramStr(params, 0), {resourceId: paramStr(params, 1), convId: paramOptStr(params, 2)});
            return 1n;
          case 'structured-draft-upsert': {
            const d: StoredDraft = {
              id: paramStr(params, 0), resourceId: paramStr(params, 1), scope: paramStr(params, 2), convId: paramOptStr(params, 3),
              baseRevision: paramInt(params, 4), revision: paramInt(params, 5), content: paramStr(params, 6), contentHash: paramStr(params, 7),
              sourceSnapshotId: paramOptStr(params, 8), errorsJson: paramStr(params, 9),
            };
            drafts.set(`${d.resourceId}:${d.scope}`, d);
            return 1n;
          }
          case 'structured-write-intent-insert':
            intents.set(paramStr(params, 0), {requestHash: paramStr(params, 2), draftId: paramStr(params, 3), draftRevision: paramInt(params, 4)});
            return 1n;
          case 'structured-draft-set-errors': {
            const did = paramStr(params, 0), rev = paramInt(params, 1), errs = paramStr(params, 2);
            for (const d of drafts.values()) if (d.id === did && d.revision === rev) d.errorsJson = errs;
            return 1n;
          }
          case 'structured-draft-delete': {
            const did = paramStr(params, 0), rev = paramInt(params, 1);
            for (const [k, d] of drafts.entries()) if (d.id === did && d.revision === rev) drafts.delete(k);
            return 1n;
          }
          case 'structured-update-resource': {
            const r = resources.get(paramStr(params, 0))!;
            r.revision = paramInt(params, 1);
            r.content = paramOptStr(params, 2);
            r.baseline = paramOptStr(params, 3);
            r.reviewed = paramStr(params, 4);
            r.protectedFields = paramStr(params, 5);
            r.templateId = paramOptStr(params, 6);
            r.templateRevision = paramOptInt(params, 7);
            return 1n;
          }
          case 'structured-insert-revision':
            revisions.push({
              resourceId: paramStr(params, 0), revision: paramInt(params, 1), content: paramOptStr(params, 2), baseline: paramOptStr(params, 3),
              reviewed: paramStr(params, 4), protectedFields: paramStr(params, 5), editorKind: paramStr(params, 6),
              sourceSnapshotId: paramOptStr(params, 7), templateId: paramOptStr(params, 8), templateRevision: paramOptInt(params, 9),
            });
            return 1n;
          case 'structured-update-title': {
            const r = resources.get(paramStr(params, 0))!;
            r.title = paramStr(params, 1);
            return 1n;
          }
          case 'structured-template-bind': {
            const r = resources.get(paramStr(params, 0))!;
            r.templateId = paramStr(params, 1);
            r.templateRevision = paramInt(params, 2);
            return 1n;
          }
          case 'structured-receipt-insert':
            receipts.set(paramStr(params, 0), {resourceId: paramStr(params, 1), revision: paramInt(params, 2), contentHash: paramStr(params, 3), operation: paramStr(params, 4), requestHash: paramStr(params, 5)});
            return 1n;
          case 'structured-operation-insert':
            operations.set(paramStr(params, 0), {requestHash: paramStr(params, 2), resultJson: paramStr(params, 3)});
            return 1n;
          case 'structured-legacy-mark':
            legacyImports.add(paramStr(params, 0));
            return 1n;
          case 'structured-field-sources-delete':
          case 'structured-field-sources-insert':
          case 'structured-field-sources-delete-rev':
          case 'structured-field-sources-copy-rev':
          case 'structured-revision-source-set':
            return 1n;
          default:
            throw new Error(`Unhandled write: ${id}`);
        }
      },
      async callParticipant(participant: string, action: string, args: JsonValue): Promise<JsonValue> {
        assert.equal(participant, 'core.hbs');
        const p = args as Record<string, string>;
        if (action === 'readReceipt') {
          return hbsReceipts.get(`${p.kind}:${p.resourceId}:${p.requestId}`) ?? null;
        }
        if (action === 'saveReceipt') {
          hbsReceipts.set(`${p.kind}:${p.resourceId}:${p.requestId}`, {fingerprint: p.fingerprint!, resultJson: p.resultJson!});
          return {saved: true};
        }
        if (action === 'readPreservation') {
          const entry = hbsPreservations.get(`${p.kind}:${p.resourceId}`);
          return entry ? {checkpointJson: entry.checkpointJson} : null;
        }
        if (action === 'savePreservation') {
          const prev = hbsPreservations.get(`${p.kind}:${p.resourceId}`);
          const rev = (prev?.revision ?? 0) + 1;
          hbsPreservations.set(`${p.kind}:${p.resourceId}`, {revision: rev, checkpointJson: p.checkpointJson!});
          return {revision: rev};
        }
        throw new Error(`Unexpected participant call: ${participant}.${action}`);
      },
    } as unknown as OperationContext;
  }

  return {ctx};
}

test('structured resources lifecycle: create template, write valid/invalid/conflict/replay, bind, review, history, startup', async () => {
  const handlers = createLiteratureStructuredHandlers();
  const store = createMemoryStore();
  const paperId = '11111111-1111-4111-8111-111111111111';

  // 1. Create template & idempotent replay
  const tpl = await handlers.create_runtime_structured_template!(store.ctx({title: '自定义阅读模板', requestId: 'req-create-1'})) as Record<string, unknown>;
  assert.equal(tpl.kind, 'readingTemplate');
  assert.equal(tpl.title, '自定义阅读模板');
  assert.equal(tpl.revision, 0);
  const tplReplay = await handlers.create_runtime_structured_template!(store.ctx({title: '自定义阅读模板', requestId: 'req-create-1'})) as Record<string, unknown>;
  assert.equal(tplReplay.id, tpl.id);

  // 2. Write invalid template retains draft + errors
  const badWrite = await handlers.write_runtime_structured_resource!(store.ctx({
    draft: {resourceId: tpl.id as string, expectedRevision: 0, content: '{"kind":"reading_template_v1","schemaVersion":1,"name":"","fields":[]}', requestId: 'req-bad-1', editorKind: 'human'},
  })) as Record<string, unknown>;
  assert.equal(badWrite.status, 'invalid');
  assert.ok(Array.isArray(badWrite.errors) && badWrite.errors.length > 0);
  assert.ok(badWrite.draft !== undefined);

  // 3. Write valid template publishes revision 1 & updates title
  const validTemplateJson = JSON.stringify({
    kind: 'reading_template_v1',
    schemaVersion: 1,
    name: '系统方法模板',
    fields: [
      {id: 'research_question', title: '研究问题', question: '核心问题是什么？'},
      {id: 'approach', title: '方法', question: '采用了什么方法？'},
    ],
  });
  const goodWrite = await handlers.write_runtime_structured_resource!(store.ctx({
    draft: {resourceId: tpl.id as string, expectedRevision: 0, content: validTemplateJson, requestId: 'req-good-1', editorKind: 'human'},
  })) as Record<string, unknown>;
  assert.equal(goodWrite.status, 'applied');
  assert.equal((goodWrite.resource as Record<string, unknown>).revision, 1);
  assert.equal((goodWrite.resource as Record<string, unknown>).title, '系统方法模板');

  // Replay returns same applied receipt
  const replayWrite = await handlers.write_runtime_structured_resource!(store.ctx({
    draft: {resourceId: tpl.id as string, expectedRevision: 0, content: validTemplateJson, requestId: 'req-good-1', editorKind: 'human'},
  })) as Record<string, unknown>;
  assert.deepEqual(replayWrite, goodWrite);

  // Conflict when expectedRevision is stale
  const conflictWrite = await handlers.write_runtime_structured_resource!(store.ctx({
    draft: {resourceId: tpl.id as string, expectedRevision: 0, content: validTemplateJson, requestId: 'req-conflict-1', editorKind: 'human'},
  })) as Record<string, unknown>;
  assert.equal(conflictWrite.status, 'conflict');

  // 4. List paper resources auto-ensures portrait + structuredReading
  const paperResources = await handlers.list_runtime_structured_resources!(store.ctx({paperId})) as Record<string, unknown>[];
  assert.equal(paperResources.length, 2);
  const reading = paperResources.find(r => r.kind === 'structuredReading')!;
  assert.equal(reading.revision, 0);

  // 5. Bind template to paper structuredReading
  const bound = await handlers.bind_runtime_structured_template!(store.ctx({
    draft: {paperId, templateId: tpl.id as string, templateRevision: 1, expectedRevision: 0, confirmed: true, requestId: 'req-bind-1'},
  })) as Record<string, unknown>;
  assert.equal(bound.revision, 1);
  assert.deepEqual(bound.templateRef, {resourceId: tpl.id, revision: 1});

  // 6. Agent write to template creates pending review diffs, then review keep/verify & history undo
  const agentTemplateJson = JSON.stringify({
    kind: 'reading_template_v1',
    schemaVersion: 1,
    name: '系统方法模板 v2',
    fields: [
      {id: 'research_question', title: '研究问题', question: '更新后的核心问题？'},
      {id: 'approach', title: '方法', question: '采用了什么方法？'},
    ],
  });
  const agentWrite = await handlers.write_runtime_structured_resource!(store.ctx({
    draft: {resourceId: tpl.id as string, expectedRevision: 1, content: agentTemplateJson, requestId: 'req-agent-1', editorKind: 'agent'},
  })) as Record<string, unknown>;
  assert.equal(agentWrite.status, 'applied');
  const pending = (agentWrite.resource as Record<string, unknown>).pendingFieldIds as string[];
  assert.ok(pending.includes('research_question'));

  const kept = await handlers.review_runtime_structured_resource!(store.ctx({
    draft: {resourceId: tpl.id as string, expectedRevision: 2, requestId: 'req-keep-1', action: 'keep', scope: 'all'},
  })) as Record<string, unknown>;
  assert.equal(kept.revision, 3);
  assert.deepEqual(kept.pendingFieldIds, []);

  // History undo of review revision 3 restores revision 2 state at revision 4
  const undone = await handlers.restore_runtime_structured_resource_history!(store.ctx({
    draft: {resourceId: tpl.id as string, expectedRevision: 3, operationRevision: 3, direction: 'undo', requestId: 'req-undo-1'},
  })) as Record<string, unknown>;
  assert.equal(undone.revision, 4);
  assert.ok((undone.pendingFieldIds as string[]).includes('research_question'));

  // Clear structured reading
  const cleared = await handlers.review_runtime_structured_resource!(store.ctx({
    draft: {resourceId: reading.id as string, expectedRevision: 1, requestId: 'req-clear-1', action: 'clear'},
  })) as Record<string, unknown>;
  assert.equal(cleared.revision, 2);
  assert.equal(cleared.content, null);

  // Startup import on clean DB succeeds with 0 counts
  const startup = await handlers.import_runtime_structured_startup!(store.ctx({
    draft: {presentations: [], contexts: []},
  })) as Record<string, unknown>;
  assert.deepEqual(startup.paperIds, []);
  assert.equal(startup.importedPaperCount, 0);

  // Unknown resource returns not_found
  await assert.rejects(
    () => handlers.get_runtime_structured_resource!(store.ctx({resourceId: 'missing-id'})),
    (err: unknown) => err instanceof BackendFailure && err.code === 'not_found',
  );

  // 7. Structured HBS read / commit / idempotent replay / preservation via core.hbs
  const hbsBefore = await handlers.read_runtime_structured_hbs!(store.ctx({resourceId: tpl.id as string})) as {version: number; saved: JsonValue; baseline: JsonValue};
  assert.equal(hbsBefore.version, 4);
  const hbsCommit = await handlers.commit_runtime_structured_hbs!(store.ctx({
    resourceId: tpl.id as string,
    request: {id: 'hbs-req-1', expectedVersion: 4, saved: hbsBefore.saved, baseline: hbsBefore.saved},
  })) as {type: string; snapshot: {version: number; saved: JsonValue; baseline: JsonValue}};
  assert.equal(hbsCommit.type, 'receipt');
  assert.equal(hbsCommit.snapshot.version, 5);
  const hbsReplay = await handlers.commit_runtime_structured_hbs!(store.ctx({
    resourceId: tpl.id as string,
    request: {id: 'hbs-req-1', expectedVersion: 4, saved: hbsBefore.saved, baseline: hbsBefore.saved},
  }));
  assert.deepEqual(hbsReplay, hbsCommit);
  const pres = {
    format: 1,
    kind: 'structured',
    observed: hbsCommit.snapshot,
    content: hbsCommit.snapshot.saved,
    ancestor: hbsCommit.snapshot.saved,
    baselineAncestor: hbsCommit.snapshot.baseline,
    ordinary: [],
  };
  const savedPres = await handlers.save_runtime_structured_hbs_preservation!(store.ctx({resourceId: tpl.id as string, checkpoint: pres})) as {revision: number};
  assert.equal(savedPres.revision, 1);
  const readPres = await handlers.read_runtime_structured_hbs_preservation!(store.ctx({resourceId: tpl.id as string}));
  assert.deepEqual(readPres, pres);
});
