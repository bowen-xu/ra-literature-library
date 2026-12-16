import {randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {prepareCatalogSave, type CatalogCreator, type CatalogDraft} from './catalog-save.mts';
import {
  confirmMetadataFields,
  diffMetadata,
  draftValues,
  metadataDerivationPolicy,
  metadataUpdateSources,
  patchFromDraft,
  prepareMetadataPatch,
  type DeferredMetadataPatch,
  type MetadataFieldDecision,
  type MetadataItem,
  type MetadataPatch,
  type MetadataProvenance,
  type MetadataRejection,
} from './metadata.mts';
import {
  decodeCatalogDraft,
  persistCatalogPlan,
  prepareDoiField,
  readCatalogItem,
} from './plugin-backend-catalog.mts';

type Row = readonly DataValue[];

const textParam = (value: string): DataValue => ({kind: 'text', value});
const optTextParam = (value: string | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'text', value};
const intParam = (value: bigint): DataValue => ({kind: 'integer', value});
const optIntParam = (value: number | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'integer', value: BigInt(value)};
const realParam = (value: number): DataValue => ({kind: 'real', value});

const isRecord = (v: JsonValue | undefined): v is {readonly [key: string]: JsonValue} =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const reqObj = (v: JsonValue | undefined, msg: string): {readonly [key: string]: JsonValue} => {
  if (!isRecord(v)) throw new BackendFailure('invalid_input', msg);
  return v;
};
const reqStr = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): string => {
  const v = r[k]; if (typeof v !== 'string') throw new BackendFailure('invalid_input', msg); return v;
};
const reqStrArr = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): readonly string[] => {
  const v = r[k]; if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) throw new BackendFailure('invalid_input', msg);
  return v as readonly string[];
};
const shapeErr = (detail: string): BackendFailure => new BackendFailure('storage_error', `元数据行格式无效：${detail}`);
const rowText = (row: Row, i: number, g: string): string => {const v = row[i]; if (v?.kind !== 'text') throw shapeErr(`${g}[${i}]`); return v.value;};
const rowOptText = (row: Row, i: number, g: string): string | null => {const v = row[i]; if (v?.kind === 'null') return null; if (v?.kind !== 'text') throw shapeErr(`${g}[${i}]`); return v.value;};
const rowInt = (row: Row, i: number, g: string): bigint => {const v = row[i]; if (v?.kind !== 'integer') throw shapeErr(`${g}[${i}]`); return v.value;};

function metadataRejectionError(error: MetadataRejection): BackendFailure {
  if (error.kind === 'notFound') return new BackendFailure('not_found', '找不到文献或附件');
  if (error.kind === 'emptyTitle') return new BackendFailure('invalid_input', '标题不能为空');
  if (error.kind === 'unsupportedType') return new BackendFailure('invalid_input', `不支持的文献类型：${error.itemType}`);
  return new BackendFailure('invalid_input', error.reason);
}

function decodePatch(raw: JsonValue | undefined): MetadataPatch {
  const r = reqObj(raw, '元数据字段补丁无效');
  const fieldName = reqStr(r, 'fieldName', '字段名称无效');
  if (fieldName === 'issuedYear') {
    const v = r.value;
    if (v === null || v === undefined) return {fieldName, value: null};
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < -2147483648 || v > 2147483647) {
      throw new BackendFailure('invalid_input', '年份无效');
    }
    return {fieldName, value: v};
  }
  if (fieldName === 'creators') {
    if (!Array.isArray(r.value)) throw new BackendFailure('invalid_input', '作者列表无效');
    const creators: CatalogCreator[] = r.value.map(entry => {
      const o = reqObj(entry, '作者条目无效');
      return {
        familyName: reqStr(o, 'familyName', '姓氏无效'),
        givenName: reqStr(o, 'givenName', '名字无效'),
        literalName: reqStr(o, 'literalName', '机构署名无效'),
        role: reqStr(o, 'role', '作者角色无效'),
      };
    });
    return {fieldName, value: creators};
  }
  if (fieldName === 'tags') return {fieldName, value: reqStrArr(r, 'value', '标签列表无效')};
  const scalarFields = new Set(['itemType', 'title', 'abstractText', 'containerTitle', 'conferenceName', 'proceedingsTitle', 'place', 'volume', 'issue', 'pages', 'doi', 'url', 'language', 'bibtexKey']);
  if (!scalarFields.has(fieldName)) throw new BackendFailure('invalid_input', `不支持的元数据字段：${fieldName}`);
  return {fieldName, value: reqStr(r, 'value', '字段值无效')} as MetadataPatch;
}

const SCALAR_PATCH_STATEMENTS: Readonly<Record<string, string>> = {
  itemType: 'metadata-patch-item-type',
  title: 'metadata-patch-title',
  abstractText: 'metadata-patch-abstract-text',
  issuedYear: 'metadata-patch-issued-year',
  containerTitle: 'metadata-patch-container-title',
  conferenceName: 'metadata-patch-conference-name',
  proceedingsTitle: 'metadata-patch-proceedings-title',
  place: 'metadata-patch-place',
  volume: 'metadata-patch-volume',
  issue: 'metadata-patch-issue',
  pages: 'metadata-patch-pages',
  url: 'metadata-patch-url',
  language: 'metadata-patch-language',
  bibtexKey: 'metadata-patch-bibtex-key',
};

async function applyPreparedPatch(context: OperationContext, itemId: string, prepared: DeferredMetadataPatch): Promise<void> {
  if (prepared.status === 'rejected') throw metadataRejectionError(prepared.error);
  const patch = prepared.patch;
  const scalarStmt = SCALAR_PATCH_STATEMENTS[patch.fieldName];
  if (scalarStmt !== undefined) {
    const param = patch.fieldName === 'issuedYear' ? optIntParam(patch.value) : textParam(patch.value as string);
    await context.write(scalarStmt, [textParam(itemId), param]);
    return;
  }
  if (patch.fieldName === 'creators') {
    await context.write('catalog-save-creators-delete', [textParam(itemId)]);
    for (const [position, creator] of patch.value.entries()) {
      const creatorId = randomUUID();
      await context.write('catalog-save-creator-insert', [
        textParam(creatorId), textParam(creator.familyName), textParam(creator.givenName), textParam(creator.literalName),
      ]);
      await context.write('catalog-save-item-creator-insert', [
        textParam(itemId), textParam(creatorId), textParam(creator.role), intParam(BigInt(position)),
      ]);
    }
    return;
  }
  if (patch.fieldName === 'doi') {
    await context.write('catalog-save-doi-delete', [textParam(itemId)]);
    if (prepared.doi !== null) {
      await context.write('catalog-save-doi-insert', [
        textParam(randomUUID()), textParam(itemId), textParam(prepared.doi.normalized), textParam(prepared.doi.display),
      ]);
    }
    return;
  }
  if (patch.fieldName === 'tags') {
    await context.write('catalog-save-tags-delete', [textParam(itemId)]);
    if (patch.value.length > 0) {
      await context.callParticipant('core.tags', 'ensure', {names: [...patch.value]});
      for (const tag of patch.value) {
        await context.write('catalog-save-item-tag-insert', [textParam(itemId), textParam(tag)]);
      }
    }
  }
}

async function upsertProvenance(context: OperationContext, itemId: string, fieldName: string, prov: MetadataProvenance): Promise<void> {
  await context.write('metadata-provenance-upsert', [
    textParam(itemId), textParam(fieldName), textParam(prov.sourceKind),
    optTextParam(prov.sourceReference), intParam(prov.confirmedByUser ? 1n : 0n),
  ]);
}

async function refreshMetadataDerivations(context: OperationContext, itemId: string): Promise<void> {
  const policy = metadataDerivationPolicy();
  await context.write('catalog-save-search-delete', [textParam(itemId)]);
  await context.write('catalog-save-search-insert', [textParam(itemId)]);
  const rows = await context.read('metadata-derivation-title-year', [textParam(itemId)]);
  const row = rows[0];
  if (row === undefined) throw shapeErr('metadata-derivation-title-year');
  const title = rowText(row, 0, 'metadata-derivation-title-year');
  const yearParam = row[1]!;
  const doiCandidates = await context.read('catalog-save-duplicate-doi-ids', [textParam(itemId)]);
  for (const cand of doiCandidates) {
    await context.write('catalog-save-duplicate-insert', [
      textParam(randomUUID()), textParam(itemId), textParam(rowText(cand, 0, 'duplicate-doi')),
      textParam(policy.doiReason), realParam(policy.doiConfidence),
    ]);
  }
  const titleCandidates = await context.read('catalog-save-duplicate-title-ids', [
    textParam(itemId), textParam(title.toLowerCase()), yearParam,
  ]);
  for (const cand of titleCandidates) {
    await context.write('catalog-save-duplicate-insert', [
      textParam(randomUUID()), textParam(itemId), textParam(rowText(cand, 0, 'duplicate-title')),
      textParam(policy.titleReason), realParam(policy.titleConfidence),
    ]);
  }
}

async function finishCandidate(context: OperationContext, candidateId: string, itemId: string, importResultId: string | null): Promise<void> {
  await context.write('metadata-candidate-applied', [textParam(candidateId)]);
  if (importResultId !== null) {
    await context.write('metadata-result-imported', [textParam(importResultId), textParam(itemId)]);
    await context.write('metadata-job-completed', [textParam(importResultId)]);
  }
}

async function requireCatalogItem(context: OperationContext, itemId: string): Promise<JsonValue> {
  const item = await readCatalogItem(context, itemId, false);
  if (item === null) throw new BackendFailure('not_found', '找不到文献或附件');
  return item;
}

export function createLiteratureMetadataHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async read_runtime_attachment(context) {
      const r = reqObj(context.payload, '附件读取请求无效');
      const attachmentId = reqStr(r, 'attachmentId', '附件标识无效');
      const rows = await context.read('attachment-content-sha', [textParam(attachmentId)]);
      const row = rows[0];
      if (row === undefined) throw new BackendFailure('not_found', '找不到文献或附件');
      const sha256 = rowText(row, 0, 'attachment-content-sha');
      try {
        const opened = await context.callParticipant('core.content-objects', 'openBinaryResult', {sha256});
        if (isRecord(opened) && typeof opened.__coreBinaryResultToken === 'string') {
          return opened;
        }
      } catch (cause) {
        const code = cause !== null && typeof cause === 'object' && 'code' in cause ? String(cause.code) : '';
        if (code !== 'plugin_participant_action_unavailable') throw cause;
      }
      const read = await context.callParticipant('core.content-objects', 'readBytes', {sha256});
      if (!isRecord(read) || typeof read.bytesBase64 !== 'string') {
        throw new BackendFailure('storage_error', '附件内容对象读取失败');
      }
      return Array.from(Buffer.from(read.bytesBase64, 'base64'));
    },

    async remove_runtime_literature_attachment(context) {
      const r = reqObj(context.payload, '附件删除请求无效');
      const itemId = reqStr(r, 'itemId', '文献标识无效');
      const attachmentId = reqStr(r, 'attachmentId', '附件标识无效');
      const headerRows = await context.read('attachment-remove-header', [textParam(itemId), textParam(attachmentId)]);
      const header = headerRows[0];
      if (header === undefined) throw new BackendFailure('not_found', '找不到文献或附件');
      const sha256 = rowText(header, 0, 'attachment-remove-header');
      const citedRows = await context.read('attachment-remove-referred-evidence', [textParam(attachmentId)]);
      if (citedRows[0] !== undefined && rowInt(citedRows[0], 0, 'referred-evidence') !== 0n) {
        throw new BackendFailure('attachment_in_use', '附件仍被已保存的研究上下文或证据引用，无法删除；原记录和文件均保留');
      }
      await context.callParticipant('core.docling', 'forgetAttachmentParses', {attachmentId});
      await context.write('attachment-remove-detach-captures', [textParam(attachmentId)]);
      await context.write('attachment-remove-delete', [textParam(attachmentId), textParam(itemId)]);
      await context.write('attachment-remove-fts', [textParam(itemId)]);
      const objectStat = await context.callParticipant('core.content-objects', 'stat', {sha256});
      if (objectStat !== null) {
        await context.callParticipant('core.content-objects', 'markGcCandidate', {sha256, reason: 'live_reference_removed'});
      }
      return {fileStatus: objectStat === null ? 'missing' : 'retained', warning: null};
    },

    async apply_runtime_literature_metadata(context) {
      const r = reqObj(context.payload, '元数据操作请求无效');
      const req = reqObj(r.request, '元数据操作参数无效');
      const kind = reqStr(req, 'kind', '元数据操作类型无效');
      if (kind === 'update') {
        const itemId = reqStr(req, 'itemId', '文献标识无效');
        await requireCatalogItem(context, itemId);
        const patch = decodePatch(req.patch);
        const doi = patch.fieldName === 'doi' ? prepareDoiField(patch.value) : null;
        const prepared = prepareMetadataPatch(patch, doi);
        const provRows = await context.read('metadata-provenance-confirmed', [textParam(itemId), textParam(patch.fieldName)]);
        const unconfirmed = provRows[0] !== undefined && rowInt(provRows[0], 0, 'provenance-confirmed') === 0n;
        const sources = metadataUpdateSources();
        await applyPreparedPatch(context, itemId, prepared);
        await context.write('metadata-item-timestamp', [textParam(itemId)]);
        await upsertProvenance(context, itemId, patch.fieldName, unconfirmed ? sources.unconfirmed : sources.otherwise);
        await refreshMetadataDerivations(context, itemId);
        return {kind: 'item', item: await requireCatalogItem(context, itemId)};
      }
      if (kind === 'confirm') {
        const itemId = reqStr(req, 'itemId', '文献标识无效');
        await requireCatalogItem(context, itemId);
        const confirmed = confirmMetadataFields(reqStrArr(req, 'fieldNames', '确认字段列表无效'));
        if (!Array.isArray(confirmed)) throw metadataRejectionError(confirmed as MetadataRejection);
        for (const fieldName of confirmed) {
          const changed = await context.write('metadata-confirm-field', [textParam(itemId), textParam(fieldName)]);
          if (changed === 0n) throw new BackendFailure('invalid_input', `字段 ${fieldName} 没有可确认的来源`);
        }
        return {kind: 'item', item: await requireCatalogItem(context, itemId)};
      }
      if (kind === 'reject') {
        const candidateId = reqStr(req, 'candidateId', '候选标识无效');
        const importResRows = await context.read('metadata-reject-import-result', [textParam(candidateId)]);
        const importResultId = importResRows[0] === undefined ? null : rowOptText(importResRows[0], 0, 'reject-import-result');
        const affected = await context.write('metadata-candidate-rejected', [textParam(candidateId)]);
        if (affected === 0n) throw new BackendFailure('not_found', '找不到文献或附件');
        if (importResultId !== null) {
          await context.write('metadata-result-cancelled', [textParam(importResultId)]);
          await context.write('metadata-job-cancelled', [textParam(importResultId)]);
        }
        return {kind: 'done'};
      }
      if (kind === 'fullApply' || kind === 'fieldsApply') {
        const candidateId = reqStr(req, 'candidateId', '候选标识无效');
        const headerRows = await context.read('metadata-candidate-header', [textParam(candidateId)]);
        const header = headerRows[0];
        if (header === undefined) throw new BackendFailure('not_found', '找不到文献或附件');
        const candidateDraft = decodeCatalogDraft(JSON.parse(rowText(header, 0, 'candidate-header')) as JsonValue);
        const headerItemId = rowOptText(header, 1, 'candidate-header');
        const sourceKind = rowText(header, 2, 'candidate-header');
        const sourceReference = rowOptText(header, 3, 'candidate-header');
        const importResultId = rowOptText(header, 4, 'candidate-header');
        if (kind === 'fullApply') {
          const userDraft = decodeCatalogDraft(req.draft);
          const mergedDraft: CatalogDraft = {...userDraft, id: headerItemId, sourceKind};
          const userDoi = prepareDoiField(mergedDraft.doi);
          const candidateDoi = prepareDoiField(candidateDraft.doi);
          const saved = prepareCatalogSave({draft: mergedDraft, doi: userDoi});
          if (saved.kind === 'rejected') {
            throw new BackendFailure('invalid_input', saved.reason.kind === 'emptyTitle' ? '标题不能为空' : `不支持的文献类型：${saved.reason.itemType}`);
          }
          const itemId = await persistCatalogPlan(context, saved.plan);
          const candValues = draftValues(candidateDraft, candidateDoi.normalized);
          for (const [fieldName, fieldValue] of draftValues(mergedDraft, userDoi.normalized)) {
            const matched = fieldValue === (candValues.find(([n]) => n === fieldName)?.[1] ?? '');
            await context.write('metadata-candidate-provenance-upsert', [
              textParam(itemId), textParam(fieldName), textParam(matched ? sourceKind : 'user'), optTextParam(sourceReference),
            ]);
          }
          await finishCandidate(context, candidateId, itemId, importResultId);
          return {kind: 'item', item: await requireCatalogItem(context, itemId)};
        }
        if (headerItemId === null) throw new BackendFailure('invalid_input', '候选未绑定到已有文献');
        const currentItem = await requireCatalogItem(context, headerItemId) as unknown as MetadataItem;
        const candidateTrust = reqStr(req, 'candidateTrust', '候选可信度无效');
        const rawDecisions = req.decisions;
        if (!Array.isArray(rawDecisions)) throw new BackendFailure('invalid_input', '字段审阅决定无效');
        const decisions: MetadataFieldDecision[] = rawDecisions.map(entry => {
          const o = reqObj(entry, '字段审阅决定无效');
          const choice = reqStr(o, 'choice', '选择无效');
          if (choice !== 'candidate' && choice !== 'current') throw new BackendFailure('invalid_input', '选择无效');
          return {fieldName: reqStr(o, 'fieldName', '字段名称无效'), choice};
        });
        const curDoi = prepareDoiField(currentItem.doi);
        const candDoi = prepareDoiField(candidateDraft.doi);
        const expected = diffMetadata(currentItem, candidateDraft, curDoi.normalized, candDoi.normalized).map(d => d.fieldName).sort();
        const reviewed = decisions.map(d => d.fieldName).sort();
        if (new Set(reviewed).size !== reviewed.length || reviewed.length !== expected.length || reviewed.some((f, i) => f !== expected[i])) {
          throw new BackendFailure('invalid_input', '必须审阅候选中的全部差异字段');
        }
        for (const decision of decisions) {
          if (decision.choice === 'candidate') {
            const patchOrRej = patchFromDraft(decision.fieldName, candidateDraft);
            if ('kind' in patchOrRej) throw metadataRejectionError(patchOrRej);
            const prepared = prepareMetadataPatch(patchOrRej, patchOrRej.fieldName === 'doi' ? candDoi : null);
            await applyPreparedPatch(context, headerItemId, prepared);
            await upsertProvenance(context, headerItemId, decision.fieldName, {
              sourceKind, sourceReference, confirmedByUser: candidateTrust === 'trusted',
            });
          } else {
            const changed = await context.write('metadata-confirm-current-field', [textParam(headerItemId), textParam(decision.fieldName)]);
            if (changed === 0n) {
              await upsertProvenance(context, headerItemId, decision.fieldName, {sourceKind: 'user', sourceReference: null, confirmedByUser: true});
            }
          }
        }
        await context.write('metadata-item-timestamp', [textParam(headerItemId)]);
        await refreshMetadataDerivations(context, headerItemId);
        await finishCandidate(context, candidateId, headerItemId, importResultId);
        return {kind: 'item', item: await requireCatalogItem(context, headerItemId)};
      }
      throw new BackendFailure('invalid_input', `不支持的元数据操作：${kind}`);
    },
  };
}
