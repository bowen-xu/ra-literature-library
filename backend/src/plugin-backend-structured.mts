import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {
  BackendFailure,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {
  asArray,
  asObject,
  asString,
  attachLatestDraft,
  canonicalJson,
  contentFields,
  ensurePaperResources,
  fieldOf,
  findByPaper,
  getDraft,
  getFieldSources,
  getHeader,
  getResource,
  getVersion,
  hasLegacyData,
  importLegacyCatalog,
  importLegacyPaper,
  intParam,
  isLegacyImported,
  listResources,
  loadExplicitEvidence,
  markLegacyImported,
  markNoLegacy,
  nullableTextParam,
  parseJson,
  pendingFields,
  persistRevision,
  reframeResource,
  remapKeys,
  replaceContentFields,
  requireLegacyImported,
  requireLegacyUntouched,
  rowBool,
  rowInt,
  rowOptText,
  rowText,
  selectUnreviewedFields,
  serializeResource,
  serializeWriteResult,
  sha256,
  sortedStrings,
  textParam,
  validateStructuredContent,
  type LegacyPresentation,
  type StructuredDraft,
  type StructuredReceipt,
  type StructuredResourceRecord,
  type StructuredWriteResultRecord,
  type ValidationIssue,
} from './plugin-backend-structured-core.mts';

export const LITERATURE_STRUCTURED_RESOURCES_CAPABILITY = 'literature.structured-resources';

function requireObject(value: JsonValue | undefined, message: string): Record<string, JsonValue> {
  const obj = asObject(value);
  if (obj === null) throw new BackendFailure('invalid_input', message);
  return obj;
}

function requireString(obj: Record<string, JsonValue>, key: string, message: string): string {
  const value = obj[key];
  if (typeof value !== 'string') throw new BackendFailure('invalid_input', message);
  return value;
}

function optionalString(obj: Record<string, JsonValue>, key: string, message: string): string | null {
  const value = obj[key];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new BackendFailure('invalid_input', message);
  return value;
}

function requireNonNegInt(obj: Record<string, JsonValue>, key: string, message: string): number {
  const value = obj[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new BackendFailure('invalid_input', message);
  }
  return value;
}

function optionalNonNegInt(obj: Record<string, JsonValue>, key: string, message: string): number | null {
  const value = obj[key];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new BackendFailure('invalid_input', message);
  }
  return value;
}

function optionalStringList(obj: Record<string, JsonValue>, key: string, message: string): string[] | null {
  const value = obj[key];
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw new BackendFailure('invalid_input', message);
  }
  return value as string[];
}

function parsePresentation(value: JsonValue | undefined): LegacyPresentation | null {
  if (value === undefined || value === null) return null;
  const obj = requireObject(value, '旧展示配置无效');
  const rawFields = asArray(obj.fields);
  const rawHidden = asArray(obj.hiddenUnitIds);
  if (rawFields === null || rawHidden === null || rawHidden.some(id => typeof id !== 'string')) {
    throw new BackendFailure('invalid_input', '旧展示配置字段无效');
  }
  const fields = rawFields.map(item => {
    const f = requireObject(item, '旧展示字段配置无效');
    return {
      candidateId: requireString(f, 'candidateId', '旧展示候选标识无效'),
      fieldId: requireString(f, 'fieldId', '旧展示字段标识无效'),
    };
  });
  return {fields, hiddenUnitIds: rawHidden as string[]};
}

async function getReceipt(context: OperationContext, requestId: string, requestHash: string): Promise<StructuredReceipt | null> {
  const rows = await context.read('structured-receipt-get', [textParam(requestId)]);
  if (rows.length === 0) return null;
  const row = rows[0]!;
  if (rowText(row, 3, 'receipt') !== requestHash) {
    throw new BackendFailure('invalid_input', '请求身份已用于不同内容');
  }
  return {
    requestId,
    resourceId: rowText(row, 0, 'receipt'),
    revision: rowInt(row, 1, 'receipt'),
    contentHash: rowText(row, 2, 'receipt'),
  };
}

async function saveReceipt(
  context: OperationContext,
  receipt: StructuredReceipt,
  operation: string,
  requestHash: string,
  conversationId: string | null,
  submissionId: string | null,
): Promise<void> {
  await context.write('structured-receipt-insert', [
    textParam(receipt.requestId),
    textParam(receipt.resourceId),
    intParam(receipt.revision),
    textParam(receipt.contentHash),
    textParam(operation),
    textParam(requestHash),
    nullableTextParam(conversationId),
    nullableTextParam(submissionId),
  ]);
}

async function getPriorOperation(context: OperationContext, requestId: string, fingerprint: string): Promise<JsonValue | null> {
  const rows = await context.read('structured-operation-get', [textParam(requestId)]);
  if (rows.length === 0) return null;
  const row = rows[0]!;
  if (rowText(row, 0, 'operation') !== fingerprint) {
    throw new BackendFailure('invalid_input', '请求身份已用于不同操作');
  }
  return parseJson(rowText(row, 1, 'operation'));
}

async function saveOperation(
  context: OperationContext,
  requestId: string,
  resourceId: string,
  fingerprint: string,
  result: JsonValue,
  conversationId: string | null,
  submissionId: string | null,
): Promise<void> {
  await context.write('structured-operation-insert', [
    textParam(requestId),
    textParam(resourceId),
    textParam(fingerprint),
    textParam(canonicalJson(result)),
    nullableTextParam(conversationId),
    nullableTextParam(submissionId),
  ]);
}

async function readProtectedFields(context: OperationContext, resourceId: string): Promise<string[]> {
  const rows = await context.read('structured-get-protected-fields', [textParam(resourceId)]);
  if (rows.length === 0) return [];
  const parsed = parseJson(rowText(rows[0]!, 0, 'protected-fields'));
  return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
}

async function readRevisionProtectedFields(context: OperationContext, resourceId: string, revision: number): Promise<string[]> {
  if (revision === 0) return [];
  const rows = await context.read('structured-get-revision-protected-fields', [textParam(resourceId), intParam(revision)]);
  if (rows.length === 0) return [];
  const parsed = parseJson(rowText(rows[0]!, 0, 'rev-protected-fields'));
  return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
}

async function versionOrZero(context: OperationContext, resourceId: string, revision: number): Promise<StructuredResourceRecord> {
  if (revision > 0) return getVersion(context, resourceId, revision);
  const header = await getHeader(context, resourceId);
  header.revision = 0;
  return header;
}

async function sameState(context: OperationContext, left: StructuredResourceRecord, right: StructuredResourceRecord): Promise<boolean> {
  if (
    !isDeepStrictEqual(left.content, right.content)
    || !isDeepStrictEqual(left.reviewBaseline, right.reviewBaseline)
    || !isDeepStrictEqual(left.reviewedFieldIds, right.reviewedFieldIds)
    || canonicalJson(left.templateRef as unknown as JsonValue) !== canonicalJson(right.templateRef as unknown as JsonValue)
    || !isDeepStrictEqual(await readRevisionProtectedFields(context, left.id, left.revision), await readRevisionProtectedFields(context, right.id, right.revision))
  ) {
    return false;
  }
  for (const fieldId of contentFields(left.content).keys()) {
    const a = await getFieldSources(context, left.id, left.revision, fieldId);
    const b = await getFieldSources(context, right.id, right.revision, fieldId);
    if (!isDeepStrictEqual(a, b)) return false;
  }
  return true;
}

export function createLiteratureStructuredHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async list_runtime_structured_resources(context) {
      const payload = context.payload;
      const record = payload === undefined || payload === null ? {} : requireObject(payload, '结构化资源列表参数无效');
      const paperId = optionalString(record, 'paperId', '文献标识无效');
      if (paperId !== null) await ensurePaperResources(context, paperId);
      const resources = await listResources(context, paperId);
      for (const resource of resources) await attachLatestDraft(context, resource);
      return resources.map(serializeResource);
    },

    async get_runtime_structured_resource(context) {
      const payload = context.payload;
      const record = requireObject(payload, '结构化资源查询参数无效');
      const resourceId = requireString(record, 'resourceId', '结构化资源标识无效');
      const resource = await getResource(context, resourceId);
      await attachLatestDraft(context, resource);
      return serializeResource(resource);
    },

    async get_runtime_structured_resource_version(context) {
      const payload = context.payload;
      const record = requireObject(payload, '结构化资源版本查询参数无效');
      const resourceId = requireString(record, 'resourceId', '结构化资源标识无效');
      const revision = requireNonNegInt(record, 'revision', '结构化资源版本号无效');
      const resource = await getVersion(context, resourceId, revision);
      return serializeResource(resource);
    },

    async get_runtime_structured_resource_sources(context) {
      const payload = context.payload;
      const record = requireObject(payload, '结构化资源来源查询参数无效');
      const resourceId = requireString(record, 'resourceId', '结构化资源标识无效');
      const resource = await getResource(context, resourceId);
      if (resource.paperId === null) return [];
      const output = new Map<string, [Record<string, JsonValue>, Set<string>]>();
      for (const [fieldId, value] of contentFields(resource.content)) {
        const sources = await getFieldSources(context, resource.id, resource.revision, fieldId);
        const raw = canonicalJson(value);
        for (const source of sources) {
          const items = await loadExplicitEvidence(context, resource.paperId, source);
          for (const item of items) {
            if (!raw.includes(`"${item.citationKey}"`)) continue;
            const key = `${source}:${item.id}`;
            if (!output.has(key)) {
              output.set(key, [{
                id: item.id,
                citationKey: item.citationKey,
                ordinal: item.ordinal,
                anchorId: item.anchorId,
                paperId: item.paperId,
                paperTitle: item.paperTitle,
                attachmentId: item.attachmentId,
                contentSha256: item.contentSha256,
                pageIndex: item.pageIndex,
                ...(item.pageLabel !== null ? {pageLabel: item.pageLabel} : {}),
                quoteExact: item.quoteExact,
                quotePrefix: item.quotePrefix,
                quoteSuffix: item.quoteSuffix,
                contextText: item.contextText,
                relationKind: item.relationKind,
                validationStatus: item.validationStatus,
                currentAnchorStatus: item.currentAnchorStatus,
                createdAt: item.createdAt,
              }, new Set()]);
            }
            output.get(key)![1].add(fieldId);
          }
        }
      }
      return sortedStrings(output.keys()).map(key => {
        const [item, fields] = output.get(key)!;
        return {...item, fieldIds: sortedStrings(fields)};
      });
    },

    async create_runtime_structured_template(context) {
      const payload = context.payload;
      const record = requireObject(payload, '模板创建参数无效');
      const title = requireString(record, 'title', '模板名称无效');
      const requestId = requireString(record, 'requestId', '创建请求标识无效');
      const conversationId = optionalString(record, 'conversationId', '对话标识无效');
      if (title.trim() === '' || [...title].length > 120 || requestId.trim() === '' || Buffer.byteLength(requestId) > 200) {
        throw new BackendFailure('invalid_input', '模板名称或创建请求无效');
      }
      const priorRows = await context.read('structured-creation-get', [textParam(requestId)]);
      if (priorRows.length > 0) {
        const priorResourceId = rowText(priorRows[0]!, 0, 'creation');
        const priorConv = rowOptText(priorRows[0]!, 1, 'creation');
        if (priorConv !== conversationId) throw new BackendFailure('invalid_input', '创建请求不属于当前对话');
        return serializeResource(await getHeader(context, priorResourceId));
      }
      const id = randomUUID();
      await context.write('structured-template-insert', [textParam(id), textParam(title.trim())]);
      await context.write('structured-creation-insert', [textParam(requestId), textParam(id), nullableTextParam(conversationId)]);
      return serializeResource(await getHeader(context, id));
    },

    async write_runtime_structured_resource(context) {
      const payload = context.payload;
      const record = requireObject(payload, '结构化资源写入参数无效');
      const draftObj = asObject(record.draft) ?? record;
      const resourceId = requireString(draftObj, 'resourceId', '结构化资源标识无效');
      const expectedRevision = requireNonNegInt(draftObj, 'expectedRevision', '预期版本号无效');
      const content = requireString(draftObj, 'content', '写入正文无效');
      const requestId = requireString(draftObj, 'requestId', '写入请求标识无效');
      const conversationId = optionalString(draftObj, 'conversationId', '对话标识无效');
      const expectedDraftRevision = optionalNonNegInt(draftObj, 'expectedDraftRevision', '预期草稿版本无效');
      const sourceSnapshotId = optionalString(draftObj, 'sourceSnapshotId', '来源快照标识无效');
      const submissionId = optionalString(draftObj, 'submissionId', '提交标识无效');
      const editorKind = optionalString(draftObj, 'editorKind', '编辑者类型无效') ?? 'human';

      if (requestId.trim() === '' || Buffer.byteLength(requestId) > 200 || Buffer.byteLength(content) > 8 * 1024 * 1024 || !['human', 'agent', 'migration'].includes(editorKind)) {
        throw new BackendFailure('invalid_input', '写入请求身份、来源或容量无效');
      }

      const normalizedInput: JsonValue = {
        resourceId,
        expectedRevision,
        content,
        requestId,
        conversationId,
        expectedDraftRevision,
        sourceSnapshotId,
        submissionId,
        editorKind,
      };
      const fingerprint = sha256(canonicalJson(normalizedInput));

      // Replay already-settled operation or receipt
      const priorOp = await getPriorOperation(context, requestId, fingerprint);
      if (priorOp !== null) return priorOp;
      const savedReceipt = await getReceipt(context, requestId, fingerprint);
      if (savedReceipt !== null) {
        const res = await getResource(context, savedReceipt.resourceId);
        return serializeWriteResult({status: 'applied', resource: res, draft: null, errors: [], receipt: savedReceipt});
      }

      // Stage draft (write-ahead semantics inside this atomic write transaction)
      const resource = await getResource(context, resourceId);
      const oldDraft = await getDraft(context, resource.id, conversationId);
      const scope = conversationId ?? 'human';
      const priorIntentRows = await context.read('structured-write-intent-get', [textParam(requestId)]);
      let staged: StructuredDraft;
      if (priorIntentRows.length > 0) {
        const priorHash = rowText(priorIntentRows[0]!, 0, 'intent');
        const priorDraftId = rowText(priorIntentRows[0]!, 1, 'intent');
        const priorDraftRev = rowInt(priorIntentRows[0]!, 2, 'intent');
        if (priorHash !== fingerprint) throw new BackendFailure('invalid_input', '请求身份已用于不同内容');
        if (oldDraft === null || oldDraft.id !== priorDraftId || oldDraft.revision !== priorDraftRev) {
          throw new BackendFailure('revision_conflict', '资源或草稿版本已变化，请重新读取后修改');
        }
        staged = oldDraft;
      } else {
        if (expectedDraftRevision !== null && oldDraft?.revision !== expectedDraftRevision) {
          throw new BackendFailure('revision_conflict', '资源或草稿版本已变化，请重新读取后修改');
        }
        const pendingSourceRows = await context.read('structured-draft-source-by-scope', [textParam(resource.id), textParam(scope)]);
        const pendingSource = pendingSourceRows.length > 0 ? rowOptText(pendingSourceRows[0]!, 0, 'draft-source') : null;
        const unchanged = oldDraft !== null
          && oldDraft.content === content
          && oldDraft.baseRevision === expectedRevision
          && (sourceSnapshotId === null || sourceSnapshotId === pendingSource);
        staged = {
          id: oldDraft?.id ?? randomUUID(),
          resourceId: resource.id,
          baseRevision: expectedRevision,
          revision: oldDraft === null ? 1 : unchanged ? oldDraft.revision : oldDraft.revision + 1,
          content,
          contentHash: sha256(content),
          creatorConversationId: conversationId,
          errors: [],
        };
        await context.write('structured-draft-upsert', [
          textParam(staged.id),
          textParam(resource.id),
          textParam(scope),
          nullableTextParam(conversationId),
          intParam(staged.baseRevision),
          intParam(staged.revision),
          textParam(staged.content),
          textParam(staged.contentHash),
          nullableTextParam(sourceSnapshotId ?? pendingSource),
          textParam('[]'),
        ]);
        await context.write('structured-write-intent-insert', [
          textParam(requestId),
          textParam(resource.id),
          textParam(fingerprint),
          textParam(staged.id),
          intParam(staged.revision),
          textParam(scope),
        ]);
      }

      const draftSourceRows = await context.read('structured-draft-source-by-id-rev', [textParam(staged.id), intParam(staged.revision)]);
      const draftSource = draftSourceRows.length > 0 ? rowOptText(draftSourceRows[0]!, 0, 'draft-source-rev') : null;

      let legacyRequired = false;
      if (resource.paperId !== null) {
        try {
          await requireLegacyImported(context, resource.paperId);
        } catch (cause) {
          if (cause instanceof BackendFailure && cause.code === 'legacy_import_required') legacyRequired = true;
          else throw cause;
        }
      }

      let status: 'applied' | 'invalid' | 'conflict';
      let validatedValue: JsonValue = null;
      let errors: ValidationIssue[] = [];

      if (legacyRequired) {
        errors = [{path: '$', code: 'legacy_import_required', message: '旧文献内容尚未迁移，请先完成启动数据迁移后重试；编辑草稿已保留'}];
        status = 'invalid';
      } else if (resource.revision !== expectedRevision) {
        errors = [{path: '$', code: 'revision_conflict', message: `正式内容已更新到版本${resource.revision}；草稿已保留`}];
        status = 'conflict';
      } else {
        const checked = await validateStructuredContent(context, resource, content, draftSource, editorKind === 'human', true);
        if (checked.ok) {
          status = 'applied';
          validatedValue = checked.value;
        } else {
          status = 'invalid';
          errors = checked.issues;
        }
      }

      staged.errors = errors;
      await context.write('structured-draft-set-errors', [textParam(staged.id), intParam(staged.revision), textParam(canonicalJson(errors as unknown as JsonValue))]);

      if (status !== 'applied') {
        resource.draft = structuredClone(staged);
        const result = serializeWriteResult({status, resource, draft: staged, errors, receipt: null});
        await saveOperation(context, requestId, resource.id, fingerprint, result, conversationId, submissionId);
        return result;
      }

      if (resource.paperId !== null) await markNoLegacy(context, resource.paperId);
      const previousContent = structuredClone(resource.content);
      const previousPending = [...resource.pendingFieldIds];
      resource.content = validatedValue;
      const changed = pendingFields(resource.content, previousContent);
      const protectedSet = new Set(await readProtectedFields(context, resource.id));
      for (const fid of resource.reviewedFieldIds) if (changed.includes(fid)) protectedSet.add(fid);
      resource.reviewedFieldIds = resource.reviewedFieldIds.filter(fid => !changed.includes(fid));
      resource.revision += 1;
      if (editorKind === 'human') {
        if (previousPending.length === 0) {
          resource.reviewBaseline = structuredClone(resource.content);
        } else {
          resource.reviewBaseline = replaceContentFields(
            resource.reviewBaseline,
            resource.content,
            changed.filter(fid => !previousPending.includes(fid)),
            true,
          );
        }
      }
      resource.pendingFieldIds = pendingFields(resource.content, resource.reviewBaseline);
      const protection = sortedStrings([...protectedSet].filter(fid => resource.pendingFieldIds.includes(fid)));
      const srcRows = await context.read('structured-draft-source-by-id', [textParam(staged.id)]);
      const srcSnapshot = srcRows.length > 0 ? rowOptText(srcRows[0]!, 0, 'draft-src') : null;
      await persistRevision(context, resource, editorKind, srcSnapshot, protection);
      const newName = resource.content === null ? null : asString(fieldOf(resource.content, 'name'));
      if (newName !== null) {
        await context.write('structured-update-title', [textParam(resource.id), textParam(newName)]);
        resource.title = newName;
      }
      const receipt: StructuredReceipt = {
        requestId,
        resourceId: resource.id,
        revision: resource.revision,
        contentHash: sha256(canonicalJson(resource.content)),
      };
      await saveReceipt(context, receipt, 'write', fingerprint, conversationId, submissionId);
      await context.write('structured-draft-delete', [textParam(staged.id), intParam(staged.revision)]);
      resource.draft = null;
      const result = serializeWriteResult({status: 'applied', resource, draft: null, errors: [], receipt});
      await saveOperation(context, requestId, resource.id, fingerprint, result, conversationId, submissionId);
      return result;
    },

    async review_runtime_structured_resource(context) {
      const payload = context.payload;
      const record = requireObject(payload, '结构化资源审阅参数无效');
      const draftObj = asObject(record.draft) ?? record;
      const resourceId = requireString(draftObj, 'resourceId', '结构化资源标识无效');
      const expectedRevision = requireNonNegInt(draftObj, 'expectedRevision', '预期版本号无效');
      const requestId = requireString(draftObj, 'requestId', '审阅请求标识无效');
      const action = requireString(draftObj, 'action', '审阅动作无效');
      const fieldIds = optionalStringList(draftObj, 'fieldIds', '审阅字段列表无效');
      const scope = optionalString(draftObj, 'scope', '审阅范围无效');

      if (!['keep', 'undo', 'undoGeneration', 'verify', 'resetVerification', 'clear'].includes(action) || (scope !== null && scope !== 'all' && scope !== 'unreviewed')) {
        throw new BackendFailure('invalid_input', '未知审阅操作');
      }
      const fingerprint = sha256(canonicalJson({resourceId, expectedRevision, requestId, action, fieldIds, scope}));
      const priorReceipt = await getReceipt(context, requestId, fingerprint);
      if (priorReceipt !== null) {
        return serializeResource(await getResource(context, priorReceipt.resourceId));
      }

      const resource = await getResource(context, resourceId);
      if (resource.revision !== expectedRevision) {
        throw new BackendFailure('revision_conflict', '资源或草稿版本已变化，请重新读取后修改');
      }
      if (action === 'clear' && (resource.kind !== 'structuredReading' || fieldIds !== null || scope !== null)) {
        throw new BackendFailure('invalid_input', '清空操作只适用于整份结构化阅读记录');
      }
      const before = structuredClone(resource);
      let protectedFields = await readProtectedFields(context, resource.id);
      const pending = [...resource.pendingFieldIds];
      const verifying = action === 'verify' || action === 'resetVerification';
      const available = verifying ? [...contentFields(resource.content).keys()] : [...pending];
      let selected = fieldIds === null ? [...available] : [...fieldIds];
      if (selected.some(fid => !available.includes(fid))) {
        throw new BackendFailure('invalid_input', '审阅字段已变化，请重新读取');
      }
      if (scope === 'unreviewed') {
        selected = [...selectUnreviewedFields(selected, protectedFields, resource.reviewedFieldIds)];
      }

      if (action === 'clear') {
        resource.content = null;
        resource.reviewBaseline = null;
        resource.reviewedFieldIds = [];
        protectedFields = [];
      } else if (action === 'undoGeneration') {
        const revRows = await context.read('structured-revisions-ids-desc', [textParam(resource.id)]);
        let restoredClean = false;
        for (const revRow of revRows) {
          const prev = await getVersion(context, resource.id, rowInt(revRow, 0, 'rev-id'));
          if (pendingFields(prev.content, prev.reviewBaseline).length === 0) {
            resource.content = prev.content;
            resource.reviewBaseline = prev.reviewBaseline;
            resource.templateRef = prev.templateRef;
            resource.reviewedFieldIds = prev.reviewedFieldIds;
            restoredClean = true;
            break;
          }
        }
        if (!restoredClean) {
          resource.content = null;
          resource.reviewBaseline = null;
          resource.reviewedFieldIds = [];
        }
        selected = [...contentFields(resource.content).keys(), ...available];
      } else if (action === 'verify') {
        for (const fid of selected) if (!resource.reviewedFieldIds.includes(fid)) resource.reviewedFieldIds.push(fid);
      } else if (action === 'resetVerification') {
        resource.reviewedFieldIds = resource.reviewedFieldIds.filter(fid => !selected.includes(fid));
      } else if (action === 'keep') {
        resource.reviewBaseline = replaceContentFields(resource.reviewBaseline, resource.content, selected, true);
      } else if (isDeepStrictEqual([...new Set(selected)].sort(), [...new Set(pending)].sort())) {
        resource.content = structuredClone(resource.reviewBaseline);
      } else {
        resource.content = replaceContentFields(resource.content, resource.reviewBaseline, selected, false);
      }

      if (!verifying) protectedFields = protectedFields.filter(fid => !selected.includes(fid));
      if (action === 'undo' || action === 'undoGeneration') {
        if (resource.content !== null) {
          before.templateRef = structuredClone(resource.templateRef);
          const checked = await validateStructuredContent(context, before, canonicalJson(resource.content), null, true, false);
          if (!checked.ok) {
            throw new BackendFailure('invalid_input', '无法单独撤销所选部分，否则正式内容将不符合约定格式。请使用撤销快捷键回退之前的审阅操作，再使用 Undo all。');
          }
        }
        // Restore verification from history
        const currentMap = contentFields(resource.content);
        const versionRows = await context.read('structured-revisions-review-all', [textParam(resource.id)]);
        for (const fid of selected) {
          resource.reviewedFieldIds = resource.reviewedFieldIds.filter(f => f !== fid);
          if (!currentMap.has(fid)) continue;
          for (const vRow of versionRows) {
            const raw = rowOptText(vRow, 0, 'rev-review');
            const reviewed = parseJson(rowText(vRow, 1, 'rev-review'));
            const reviewedList = Array.isArray(reviewed) ? reviewed.filter((x): x is string => typeof x === 'string') : [];
            const prevMap = contentFields(raw === null ? null : parseJson(raw));
            const alias = fid.startsWith('$retained:') ? fid.slice(10) : `$retained:${fid}`;
            const key = prevMap.has(fid) && isDeepStrictEqual(prevMap.get(fid), currentMap.get(fid))
              ? fid
              : prevMap.has(alias) && isDeepStrictEqual(prevMap.get(alias), currentMap.get(fid))
                ? alias
                : null;
            if (key !== null) {
              if (reviewedList.includes(key)) resource.reviewedFieldIds.push(fid);
              break;
            }
          }
        }
      }

      resource.revision += 1;
      resource.pendingFieldIds = pendingFields(resource.content, resource.reviewBaseline);
      const newName = resource.content === null ? null : asString(fieldOf(resource.content, 'name'));
      if (resource.kind === 'readingTemplate' && newName !== null) {
        await context.write('structured-update-title', [textParam(resource.id), textParam(newName)]);
        resource.title = newName;
      }
      let restoredSource: string | null = null;
      if (action === 'undo' || action === 'undoGeneration') {
        const srcRows = await context.read('structured-revision-source-by-content', [
          textParam(resource.id),
          nullableTextParam(resource.content === null ? null : canonicalJson(resource.content)),
        ]);
        restoredSource = srcRows.length > 0 ? rowOptText(srcRows[0]!, 0, 'restored-src') : null;
      }
      await persistRevision(context, resource, 'review', restoredSource, protectedFields);
      await saveReceipt(
        context,
        {requestId, resourceId: resource.id, revision: resource.revision, contentHash: sha256(canonicalJson(resource.content))},
        'review',
        fingerprint,
        null,
        null,
      );
      return serializeResource(resource);
    },

    async restore_runtime_structured_resource_history(context) {
      const payload = context.payload;
      const record = requireObject(payload, '结构化资源历史恢复参数无效');
      const draftObj = asObject(record.draft) ?? record;
      const resourceId = requireString(draftObj, 'resourceId', '结构化资源标识无效');
      const expectedRevision = requireNonNegInt(draftObj, 'expectedRevision', '预期版本号无效');
      const operationRevision = requireNonNegInt(draftObj, 'operationRevision', '历史操作版本号无效');
      const direction = requireString(draftObj, 'direction', '历史恢复方向无效');
      const requestId = requireString(draftObj, 'requestId', '恢复请求标识无效');

      if ((direction !== 'undo' && direction !== 'redo') || operationRevision < 1) {
        throw new BackendFailure('invalid_input', '无效的阅读撤销重做操作');
      }
      const fingerprint = sha256(canonicalJson({resourceId, expectedRevision, operationRevision, direction, requestId}));
      const priorReceipt = await getReceipt(context, requestId, fingerprint);
      if (priorReceipt !== null) {
        const res = await getResource(context, priorReceipt.resourceId);
        await attachLatestDraft(context, res);
        return serializeResource(res);
      }

      const current = await getResource(context, resourceId);
      if (current.paperId !== null) await requireLegacyImported(context, current.paperId);
      if (current.revision !== expectedRevision) {
        throw new BackendFailure('revision_conflict', '资源或草稿版本已变化，请重新读取后修改');
      }
      const receiptRows = await context.read('structured-history-receipt-exists', [textParam(current.id), intParam(operationRevision)]);
      if (receiptRows.length === 0 || !rowBool(receiptRows[0]!, 0, 'history-receipt')) {
        throw new BackendFailure('invalid_input', '找不到对应的人工修改或审阅回执');
      }
      const before = await versionOrZero(context, current.id, operationRevision - 1);
      const after = await versionOrZero(context, current.id, operationRevision);
      const [expected, target] = direction === 'undo' ? [after, before] : [before, after];
      if (!await sameState(context, current, expected)) {
        throw new BackendFailure('revision_conflict', '资源或草稿版本已变化，请重新读取后修改');
      }
      if (target.content !== null) {
        const checked = await validateStructuredContent(context, target, canonicalJson(target.content), null, true, false);
        if (!checked.ok) {
          throw new BackendFailure('invalid_input', '历史正文无法通过校验，当前内容已保留');
        }
      }
      const srcRows = await context.read('structured-revision-source-get', [textParam(target.id), intParam(target.revision)]);
      const source = srcRows.length > 0 ? rowOptText(srcRows[0]!, 0, 'target-src') : null;
      const restored = structuredClone(target);
      restored.revision = current.revision + 1;
      const protection = await readRevisionProtectedFields(context, target.id, target.revision);
      await persistRevision(context, restored, 'review', source, protection);
      await context.write('structured-field-sources-delete-rev', [textParam(current.id), intParam(restored.revision)]);
      await context.write('structured-field-sources-copy-rev', [textParam(current.id), intParam(target.revision), intParam(restored.revision)]);
      await context.write('structured-revision-source-set', [textParam(current.id), intParam(restored.revision), nullableTextParam(source)]);
      await saveReceipt(
        context,
        {requestId, resourceId: restored.id, revision: restored.revision, contentHash: sha256(canonicalJson(restored.content))},
        'history',
        fingerprint,
        null,
        null,
      );
      await attachLatestDraft(context, restored);
      return serializeResource(restored);
    },

    async bind_runtime_structured_template(context) {
      const payload = context.payload;
      const record = requireObject(payload, '模板绑定参数无效');
      const draftObj = asObject(record.draft) ?? record;
      const paperId = requireString(draftObj, 'paperId', '文献标识无效');
      const templateId = requireString(draftObj, 'templateId', '模板标识无效');
      const templateRevision = requireNonNegInt(draftObj, 'templateRevision', '模板版本号无效');
      const expectedRevision = requireNonNegInt(draftObj, 'expectedRevision', '预期版本号无效');
      const confirmed = draftObj.confirmed;
      if (typeof confirmed !== 'boolean') throw new BackendFailure('invalid_input', '模板确认标志无效');
      const requestId = requireString(draftObj, 'requestId', '模板绑定请求标识无效');

      const fingerprint = sha256(canonicalJson({paperId, templateId, templateRevision, expectedRevision, confirmed, requestId}));
      const priorReceipt = await getReceipt(context, requestId, fingerprint);
      if (priorReceipt !== null) {
        return serializeResource(await getResource(context, priorReceipt.resourceId));
      }

      const template = await getVersion(context, templateId, templateRevision);
      if (template.kind !== 'readingTemplate' || template.content === null) {
        throw new BackendFailure('invalid_input', '所选模板尚无有效内容');
      }
      if (template.paperId !== null && template.paperId !== paperId) {
        throw new BackendFailure('invalid_input', '不能采用其他文献的本文模板');
      }
      const resource = await findByPaper(context, paperId, 'structuredReading');
      await requireLegacyImported(context, paperId);
      if (resource.revision !== expectedRevision) {
        throw new BackendFailure('revision_conflict', '资源或草稿版本已变化，请重新读取后修改');
      }
      if (!confirmed && (resource.templateRef !== null || resource.content !== null)) {
        throw new BackendFailure('invalid_input', '替换已有阅读内容的模板需要用户确认');
      }
      const before = structuredClone(resource);
      reframeResource(resource, template);
      resource.templateRef = {resourceId: template.id, revision: template.revision};
      if (resource.content !== null) {
        const base = structuredClone(before);
        base.templateRef = structuredClone(resource.templateRef);
        const checked = await validateStructuredContent(context, base, canonicalJson(resource.content), null, true, false);
        if (!checked.ok) {
          throw new BackendFailure('invalid_input', `采用该模板后正文不符合约定格式，正式内容和提案均已保留：${checked.issues.map(i => i.message).join('；')}`);
        }
      }
      resource.revision += 1;
      await markNoLegacy(context, paperId);
      const protectedFields = remapKeys(resource, await readProtectedFields(context, resource.id));
      await persistRevision(context, resource, 'human', null, protectedFields);
      await context.write('structured-template-bind', [textParam(resource.id), textParam(templateId), intParam(templateRevision)]);
      await saveReceipt(
        context,
        {requestId, resourceId: resource.id, revision: resource.revision, contentHash: sha256(canonicalJson(resource.content))},
        'bind',
        fingerprint,
        null,
        null,
      );
      return serializeResource(resource);
    },

    async import_runtime_structured_legacy(context) {
      const payload = context.payload;
      const record = requireObject(payload, '旧数据迁移参数无效');
      const draftObj = asObject(record.draft) ?? record;
      const catalog = draftObj.catalog === undefined ? null : draftObj.catalog;
      const paperId = optionalString(draftObj, 'paperId', '文献标识无效');
      const presentation = parsePresentation(draftObj.presentation);
      await importLegacyCatalog(context, catalog);
      if (paperId !== null) {
        await ensurePaperResources(context, paperId);
        const key = `paper:${paperId}`;
        if (!await isLegacyImported(context, key)) {
          await requireLegacyUntouched(context, paperId);
          await importLegacyPaper(context, paperId, presentation);
          await markLegacyImported(context, key);
        }
      }
      const resources = await listResources(context, paperId);
      return resources.map(serializeResource);
    },

    async import_runtime_structured_startup(context) {
      const payload = context.payload;
      const record = requireObject(payload, '启动迁移参数无效');
      const draftObj = asObject(record.draft) ?? record;
      const catalog = draftObj.catalog === undefined ? null : draftObj.catalog;
      const rawPresentations = asArray(draftObj.presentations) ?? [];
      const preferences = new Map<string, LegacyPresentation>();
      for (const item of rawPresentations) {
        const p = requireObject(item, '启动迁移文献展示偏好无效');
        const pid = requireString(p, 'paperId', '启动迁移文献标识无效');
        if (preferences.has(pid)) throw new BackendFailure('invalid_input', '启动迁移包含重复的文献展示偏好');
        const pres = parsePresentation(p.presentation);
        if (pres === null) throw new BackendFailure('invalid_input', '启动迁移文献展示偏好不能为空');
        preferences.set(pid, pres);
      }

      const beforeRows = await context.read('structured-startup-global-template-count', []);
      const beforeCount = beforeRows.length > 0 ? rowInt(beforeRows[0]!, 0, 'tpl-count') : 0;
      await importLegacyCatalog(context, catalog);
      const afterRows = await context.read('structured-startup-global-template-count', []);
      const afterCount = afterRows.length > 0 ? rowInt(afterRows[0]!, 0, 'tpl-count') : 0;
      const importedTemplateCount = Math.max(0, afterCount - beforeCount);

      const paperRows = await context.read('structured-startup-papers', []);
      const candidates = paperRows.map(row => rowText(row, 0, 'startup-paper'));
      const papers = new Set<string>();
      for (const pid of candidates) {
        if (preferences.has(pid) || await hasLegacyData(context, pid)) papers.add(pid);
      }

      let importedPaperCount = 0;
      const readyPapers: string[] = [];
      for (const pid of sortedStrings(papers)) {
        const key = `paper:${pid}`;
        const wasImported = await isLegacyImported(context, key);
        if (wasImported) {
          readyPapers.push(pid);
          continue;
        }
        await ensurePaperResources(context, pid);
        await requireLegacyUntouched(context, pid);
        const pres = preferences.get(pid) ?? null;
        preferences.delete(pid);
        await importLegacyPaper(context, pid, pres);
        await markLegacyImported(context, key);
        importedPaperCount += 1;
        readyPapers.push(pid);
      }

      return {
        paperIds: readyPapers,
        importedPaperCount,
        importedTemplateCount,
        importedContextCount: 0,
        deferredPaperIds: [],
        deferredContextIds: [],
      };
    },

    async read_runtime_structured_hbs(context) {
      const record = requireObject(context.payload, '结构化 HBS 读取参数无效');
      const resourceId = requireString(record, 'resourceId', '结构化资源标识无效');
      const resource = await getResource(context, resourceId);
      return {
        version: resource.revision,
        saved: resource.content,
        baseline: resource.reviewBaseline,
      };
    },

    async commit_runtime_structured_hbs(context) {
      const record = requireObject(context.payload, '结构化 HBS 提交参数无效');
      const resourceId = requireString(record, 'resourceId', '结构化资源标识无效');
      const req = requireObject(record.request, 'HBS 提交请求无效');
      const requestId = requireString(req, 'id', 'MODEL_INVALID_REQUEST：请求身份无效');
      const expectedVersion = requireNonNegInt(req, 'expectedVersion', 'MODEL_INVALID_REQUEST：预期版本无效');
      const saved = req.saved === undefined ? null : req.saved;
      const baseline = req.baseline === undefined ? null : req.baseline;
      if (requestId.length === 0 || Buffer.byteLength(requestId) > 256) {
        throw new BackendFailure('MODEL_INVALID_REQUEST', 'MODEL_INVALID_REQUEST：请求身份或版本无效');
      }
      const commitPayload = `{"id":${JSON.stringify(requestId)},"expectedVersion":${expectedVersion},"saved":${canonicalJson(saved)},"baseline":${canonicalJson(baseline)}}`;
      if (Buffer.byteLength(commitPayload) > 64 * 1024 * 1024) {
        throw new BackendFailure('MODEL_REQUEST_TOO_LARGE', 'MODEL_REQUEST_TOO_LARGE：请求超过容量限制');
      }
      const fingerprint = sha256(commitPayload);
      const priorRaw = await context.callParticipant('core.hbs', 'readReceipt', {
        kind: 'structured',
        resourceId,
        requestId,
      });
      if (priorRaw !== null && typeof priorRaw === 'object' && !Array.isArray(priorRaw)) {
        const prior = priorRaw as {fingerprint?: unknown; resultJson?: unknown};
        if (prior.fingerprint !== fingerprint) {
          throw new BackendFailure('MODEL_REQUEST_ID_REUSED', 'MODEL_REQUEST_ID_REUSED：请求身份不能更改内容');
        }
        if (typeof prior.resultJson !== 'string') {
          throw new BackendFailure('MODEL_STORAGE_ERROR', 'MODEL_STORAGE_ERROR：历史回执格式无效');
        }
        return parseJson(prior.resultJson);
      }

      const resource = await getResource(context, resourceId);
      const currentSnapshot: JsonValue = {
        version: resource.revision,
        saved: resource.content,
        baseline: resource.reviewBaseline,
      };
      if (resource.revision !== expectedVersion) {
        return {
          type: 'conflict',
          requestId,
          snapshot: currentSnapshot,
          code: 'MODEL_VERSION_CONFLICT',
        };
      }
      if (resource.paperId !== null) {
        try {
          await requireLegacyImported(context, resource.paperId);
        } catch (cause) {
          if (cause instanceof BackendFailure && cause.code === 'legacy_import_required') {
            throw new BackendFailure('MODEL_LEGACY_IMPORT_REQUIRED', `MODEL_LEGACY_IMPORT_REQUIRED：${cause.message}`);
          }
          throw cause;
        }
      }
      const draftRows = await context.read('structured-draft-exists', [textParam(resourceId)]);
      if (draftRows.length > 0 && rowBool(draftRows[0]!, 0, 'draft-exists')) {
        throw new BackendFailure('MODEL_DRAFT_PENDING', 'MODEL_DRAFT_PENDING：资源仍有修复草稿，请先在原草稿流程处理；正文、基线与草稿均已保留');
      }
      const savedJson = canonicalJson(saved);
      const baselineJson = canonicalJson(baseline);
      if (Buffer.byteLength(savedJson) > 8 * 1024 * 1024 || Buffer.byteLength(baselineJson) > 8 * 1024 * 1024) {
        throw new BackendFailure('MODEL_REQUEST_TOO_LARGE', 'MODEL_REQUEST_TOO_LARGE：结构化正文或基线超过容量限制');
      }
      let checkedSaved: JsonValue = null;
      if (saved !== null) {
        const checked = await validateStructuredContent(context, resource, savedJson, null, true, false);
        if (!checked.ok) {
          throw new BackendFailure('MODEL_INVALID_DOCUMENT', `MODEL_INVALID_DOCUMENT：${checked.issues.map(i => `${i.code} ${i.path} ${i.message}`).join('；')}`);
        }
        checkedSaved = checked.value;
      }
      if (baseline !== null) {
        const checked = await validateStructuredContent(context, resource, baselineJson, null, true, false);
        if (!checked.ok) {
          throw new BackendFailure('MODEL_INVALID_BASELINE', `MODEL_INVALID_BASELINE：${checked.issues.map(i => `${i.code} ${i.path} ${i.message}`).join('；')}`);
        }
      }
      const previousMap = contentFields(resource.content);
      const nextMap = contentFields(checkedSaved);
      const changed = pendingFields(checkedSaved, resource.content);
      const previouslyReviewed = [...resource.reviewedFieldIds];
      resource.reviewedFieldIds = resource.reviewedFieldIds.filter(fid => isDeepStrictEqual(previousMap.get(fid), nextMap.get(fid)));
      const beforeBaseline = contentFields(resource.reviewBaseline);
      const afterBaseline = contentFields(baseline);
      const protectedSet = new Set(
        (await readProtectedFields(context, resource.id)).filter(fid => isDeepStrictEqual(beforeBaseline.get(fid), afterBaseline.get(fid))),
      );
      for (const fid of previouslyReviewed) if (changed.includes(fid)) protectedSet.add(fid);
      resource.content = checkedSaved;
      resource.reviewBaseline = baseline;
      resource.pendingFieldIds = pendingFields(resource.content, resource.reviewBaseline);
      const nextProtected = sortedStrings([...protectedSet].filter(fid => resource.pendingFieldIds.includes(fid)));
      resource.revision += 1;
      await persistRevision(context, resource, 'human', null, nextProtected);
      const newName = resource.content === null ? null : asString(fieldOf(resource.content, 'name'));
      if (newName !== null) {
        await context.write('structured-update-title', [textParam(resource.id), textParam(newName)]);
        resource.title = newName;
      }
      const snapshot: JsonValue = {
        version: resource.revision,
        saved: resource.content,
        baseline: resource.reviewBaseline,
      };
      const receipt: JsonValue = {type: 'receipt', requestId, snapshot};
      await context.callParticipant('core.hbs', 'saveReceipt', {
        kind: 'structured',
        resourceId,
        requestId,
        fingerprint,
        resultJson: canonicalJson(receipt),
      });
      return receipt;
    },

    async read_runtime_structured_hbs_preservation(context) {
      const record = requireObject(context.payload, '结构化 HBS 保全读取参数无效');
      const resourceId = requireString(record, 'resourceId', '结构化资源标识无效');
      const resource = await getResource(context, resourceId);
      const raw = await context.callParticipant('core.hbs', 'readPreservation', {
        kind: 'structured',
        resourceId,
      });
      if (raw === null) return null;
      const obj = requireObject(raw, 'MODEL_RECOVERY_INVALID：保全回执格式无效');
      const checkpointJson = requireString(obj, 'checkpointJson', 'MODEL_RECOVERY_INVALID：保全内容缺失');
      const checkpoint = parseJson(checkpointJson);
      await validateHbsCheckpoint(context, resource, checkpoint);
      return checkpoint;
    },

    async save_runtime_structured_hbs_preservation(context) {
      const record = requireObject(context.payload, '结构化 HBS 保全写入参数无效');
      const resourceId = requireString(record, 'resourceId', '结构化资源标识无效');
      const checkpoint = record.checkpoint === undefined ? null : record.checkpoint;
      const encoded = canonicalJson(checkpoint);
      if (Buffer.byteLength(encoded) > 64 * 1024 * 1024) {
        throw new BackendFailure('MODEL_REQUEST_TOO_LARGE', 'MODEL_REQUEST_TOO_LARGE：请求超过容量限制');
      }
      const resource = await getResource(context, resourceId);
      await validateHbsCheckpoint(context, resource, checkpoint);
      return context.callParticipant('core.hbs', 'savePreservation', {
        kind: 'structured',
        resourceId,
        checkpointJson: encoded,
      });
    },

    async inspect_runtime_text_resource(context) {
      const raw = context.payload;
      const unwrapped = asObject(raw) && 'request' in (asObject(raw)!) ? asObject((asObject(raw)!).request) : asObject(raw);
      const record = unwrapped ?? requireObject(raw, '文本资源查询参数无效');
      const action = requireString(record, 'action', '查询动作无效');
      const CATALOG_PATH = 'source://agents/skills/edit-structured-resources/assets/reading';
      const CATALOG_ID = 'global-reading-templates';

      if (action === 'resolve') {
        const rawPath = requireString(record, 'path', '路径无效');
        if (rawPath === CATALOG_PATH || rawPath === `${CATALOG_PATH}/`) {
          return {kind: 'catalog', id: CATALOG_ID, ownerId: null, resourceType: 'templateCatalog', title: '全局阅读模板（新建草稿）', sourceUri: CATALOG_PATH};
        }
        if (rawPath.startsWith(`${CATALOG_PATH}/`)) {
          const rest = rawPath.slice(CATALOG_PATH.length + 1);
          if (!rest.endsWith('.json') || rest.includes('/')) throw new BackendFailure('not_found', '找不到文件对象');
          const templateId = rest.slice(0, -5);
          const header = await getHeader(context, templateId);
          if (header.kind !== 'readingTemplate' || header.paperId !== null) throw new BackendFailure('invalid_input', 'template does not belong to this catalog');
          return {kind: 'object', id: header.id, ownerId: null, resourceType: header.kind, title: header.title, sourceUri: header.sourceUri};
        }
        if (rawPath.startsWith('source://library/')) {
          const parts = rawPath.slice('source://library/'.length).split('/');
          if (parts.length !== 2 || !parts[0] || !parts[1]) throw new BackendFailure('not_found', '找不到文件对象');
          const paperId = decodeURIComponent(parts[0]), resourceId = decodeURIComponent(parts[1]);
          const header = await getHeader(context, resourceId);
          if (header.paperId !== paperId) throw new BackendFailure('invalid_input', 'structured object belongs to another paper');
          return {kind: 'object', id: header.id, ownerId: header.paperId, resourceType: header.kind, title: header.title, sourceUri: header.sourceUri};
        }
        throw new BackendFailure('not_found', '找不到文件对象');
      }

      if (action === 'list') {
        const ownerId = optionalString(record, 'ownerId', '归属标识无效');
        const items = await listResources(context, ownerId);
        return {
          items: items.map(item => ({
            id: item.id, kind: item.kind, ownerId: item.paperId, title: item.title, revision: item.revision, sourceUri: item.sourceUri,
          })),
        };
      }

      if (action === 'access') {
        const id = requireString(record, 'id', '资源标识无效');
        const conversationId = optionalString(record, 'conversationId', '对话标识无效');
        const header = await getHeader(context, id);
        let hasOwnedDraft = false;
        if (conversationId !== null) {
          const draft = await getDraft(context, id, null);
          hasOwnedDraft = draft !== null && draft.creatorConversationId === conversationId;
        }
        return {id: header.id, kind: header.kind, ownerId: header.paperId, revision: header.revision, title: header.title, sourceUri: header.sourceUri, hasOwnedDraft};
      }

      if (action === 'read') {
        const id = requireString(record, 'id', '资源标识无效');
        const saved = record.saved === true;
        const resource = await getResource(context, id);
        const draft = saved ? null : await getDraft(context, id, null);
        const text = draft !== null
          ? draft.content
          : resource.content === null ? '' : `${JSON.stringify(resource.content, null, 2)}\n`;
        const version = `structured:${resource.revision}:${draft?.id ?? ''}:${draft?.revision ?? 0}`;
        let templateRef: JsonValue = null;
        if (resource.templateRef !== null) {
          const tplHeader = await getHeader(context, resource.templateRef.resourceId);
          templateRef = {resourceId: resource.templateRef.resourceId, revision: resource.templateRef.revision, sourceUrl: tplHeader.sourceUri};
        }
        const reference = resource.kind === 'portrait' ? 'references/portrait.md'
          : resource.kind === 'structuredReading' ? 'references/reading.md' : 'references/templates.md';
        return {
          id: resource.id,
          path: resource.sourceUri,
          name: resource.title,
          text,
          version,
          metadata: {
            resourceId: resource.id,
            resourceType: resource.kind,
            savedRevision: resource.revision,
            pendingFieldIds: [...resource.pendingFieldIds],
            reviewedFieldIds: [...resource.reviewedFieldIds],
            ...(templateRef === null ? {} : {templateRef}),
            format: {
              mediaType: 'application/json',
              schemaVersion: 1,
              skillSourceId: '.agents/skills/edit-structured-resources/SKILL.md',
              reference,
              sourceInstructions: 'For new citations, read an authorized PDF using research_read_source with view=structured to obtain exact evidenceItemId values and original quotes.',
              instructions: 'Load the skill and its listed reference for the exact format. Preserve required fields and source references. Patch the candidate view.',
            },
            ...(draft === null ? {} : {draft: {id: draft.id, revision: draft.revision, baseRevision: draft.baseRevision, errors: draft.errors.map(e => ({code: e.code, path: e.path, message: e.message}))}}),
          },
        };
      }

      throw new BackendFailure('invalid_input', `不支持的文本资源查询动作：${action}`);
    },

    async write_runtime_text_resource(context) {
      const raw = context.payload;
      const unwrapped = asObject(raw) && 'request' in (asObject(raw)!) ? asObject((asObject(raw)!).request) : asObject(raw);
      const record = unwrapped ?? requireObject(raw, '文本资源写入参数无效');
      const isCreate = record.isCreate === true;
      const afterText = requireString(record, 'afterText', '写入内容无效');
      const requestId = requireString(record, 'requestId', '请求标识无效');
      const conversationId = optionalString(record, 'conversationId', '对话标识无效');
      const sourceSnapshotId = optionalString(record, 'sourceSnapshotId', '来源快照无效');
      const submissionId = optionalString(record, 'submissionId', '提交标识无效');

      const handlers = createLiteratureStructuredHandlers();
      let targetId: string;
      let expectedRevision: number;
      let expectedDraftRevision: number | null;
      if (isCreate) {
        let title = '未命名阅读模板';
        try {
          const parsed = asObject(parseJson(afterText));
          if (typeof parsed?.name === 'string' && parsed.name.trim() !== '') title = parsed.name.trim();
        } catch {}
        const created = await handlers.create_runtime_structured_template!({
          ...context,
          operation: 'create_runtime_structured_template',
          payload: {title, requestId: `create:${requestId}`, ...(conversationId === null ? {} : {conversationId})},
        });
        const createdObj = requireObject(created, '模板创建结果无效');
        targetId = requireString(createdObj, 'id', '新模板标识缺失');
        expectedRevision = 0;
        expectedDraftRevision = null;
      } else {
        targetId = requireString(record, 'targetId', '目标资源标识无效');
        expectedRevision = requireNonNegInt(record, 'expectedRevision', '预期版本号无效');
        expectedDraftRevision = optionalNonNegInt(record, 'expectedDraftRevision', '预期草稿版本无效');
      }

      const outcome = await handlers.write_runtime_structured_resource!({
        ...context,
        operation: 'write_runtime_structured_resource',
        payload: {
          draft: {
            resourceId: targetId,
            expectedRevision,
            ...(expectedDraftRevision === null ? {} : {expectedDraftRevision}),
            content: afterText,
            requestId,
            ...(conversationId === null ? {} : {conversationId}),
            ...(sourceSnapshotId === null ? {} : {sourceSnapshotId}),
            ...(submissionId === null ? {} : {submissionId}),
            editorKind: 'agent',
          },
        },
      });
      const outObj = requireObject(outcome, '结构化资源写入结果无效');
      const resObj = requireObject(outObj.resource, '结构化资源记录缺失');
      const status = outObj.status === 'applied' ? 'applied' : 'failed';
      return {
        status,
        resourceId: requireString(resObj, 'id', '资源标识缺失'),
        ownerId: optionalString(resObj, 'paperId', '归属标识无效'),
        name: requireString(resObj, 'title', '资源标题缺失'),
        sourceUrl: requireString(resObj, 'sourceUri', '资源地址缺失'),
        created: isCreate,
        feedback: {
          status: outObj.status ?? 'invalid',
          resourceId: resObj.id ?? targetId,
          sourceUrl: resObj.sourceUri ?? '',
          revision: resObj.revision ?? 0,
          draftId: asObject(outObj.draft)?.id ?? null,
          draftRevision: asObject(outObj.draft)?.revision ?? null,
          errors: Array.isArray(outObj.errors) ? outObj.errors : [],
          receipt: outObj.receipt ?? null,
          guidance: status === 'applied'
            ? 'Saved with pending review. Keep/Undo remains available.'
            : 'Draft retained. Read candidate view and patch the same source address to repair the listed errors.',
        },
        changeId: typeof asObject(outObj.receipt)?.requestId === 'string' ? (asObject(outObj.receipt)!.requestId as string) : null,
      };
    },
  };
}

async function validateHbsCheckpoint(
  context: OperationContext,
  resource: StructuredResourceRecord,
  checkpoint: JsonValue,
): Promise<void> {
  const cp = asObject(checkpoint);
  const observed = asObject(cp?.observed);
  if (
    cp === null || observed === null
    || cp.format !== 1
    || cp.kind !== 'structured'
    || typeof observed.version !== 'number' || !Number.isSafeInteger(observed.version) || observed.version < 0
    || !Array.isArray(cp.ordinary)
  ) {
    throw new BackendFailure('MODEL_RECOVERY_INVALID', 'MODEL_RECOVERY_INVALID：身份或修订无效');
  }
  const docs: JsonValue[] = [
    cp.content ?? null,
    cp.ancestor ?? null,
    cp.baselineAncestor ?? null,
    observed.saved ?? null,
    observed.baseline ?? null,
    ...(cp.reviewAncestor !== undefined ? [cp.reviewAncestor] : []),
  ];
  for (const doc of docs) {
    if (doc === null) continue;
    const checked = await validateStructuredContent(context, resource, canonicalJson(doc), null, true, false);
    if (!checked.ok) {
      throw new BackendFailure('MODEL_RECOVERY_INVALID', `MODEL_RECOVERY_INVALID：${checked.issues.map(i => `${i.code} ${i.path} ${i.message}`).join('；')}`);
    }
  }
  for (const change of cp.ordinary) {
    const ch = asObject(change);
    if (ch === null || typeof ch.id !== 'string' || !Array.isArray(ch.path) || !Array.isArray(ch.beforePath)) {
      throw new BackendFailure('MODEL_RECOVERY_INVALID', 'MODEL_RECOVERY_INVALID：普通输入投影范围无效');
    }
  }
}
