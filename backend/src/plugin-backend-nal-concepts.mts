import {createHash, randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {planCatalogQuery} from './catalog.mts';
import {prepareConcept, type ConceptDraft} from './concepts.mts';
import {
  planNalAnnotation,
  prepareNalAnnotationLink,
  type NalAnnotation,
} from './nal-annotation.mts';
import {
  mutationMessage,
  prepareConceptKind,
  prepareTransitivity,
  requireConceptDeleted,
  requireKindUsage,
  requireRelationKind,
  requireStatementDeleted,
  requireTermExists,
  validateStatementCount,
  validateStatementIdentity,
  validateTermNode,
  type NalStatement,
  type NalTerm,
} from './nal-mutation.mts';
import {readCatalogItem} from './plugin-backend-catalog.mts';
import {readConcept, readTerm} from './plugin-backend-evidence.mts';
import {snapshotJson} from './knowledge-support.mts';
import {KnowledgeConceptSerde, KnowledgeTermSerde} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/knowledge-snapshot.js';

type Row = readonly DataValue[];
type JsonObject = {readonly [key: string]: JsonValue};

const textParam = (value: string): DataValue => ({kind: 'text', value});
const optTextParam = (value: string | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'text', value};
const intParam = (value: bigint): DataValue => ({kind: 'integer', value});

const isObj = (v: JsonValue | undefined): v is JsonObject =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const reqObj = (v: JsonValue | undefined, msg: string): JsonObject => {
  if (!isObj(v)) throw new BackendFailure('invalid_input', msg);
  return v;
};
const reqStr = (r: JsonObject, k: string, msg: string): string => {
  const v = r[k]; if (typeof v !== 'string') throw new BackendFailure('invalid_input', msg); return v;
};
const optStr = (r: JsonObject, k: string, msg: string): string | null => {
  const v = r[k]; if (v === undefined || v === null) return null;
  if (typeof v !== 'string') throw new BackendFailure('invalid_input', msg); return v;
};
const rowText = (row: Row, i: number, g: string): string => {
  const v = row[i]; if (v?.kind !== 'text') throw new BackendFailure('storage_error', `数据行格式无效：${g}[${i}]`); return v.value;
};
const rowInt = (row: Row, i: number, g: string): bigint => {
  const v = row[i]; if (v?.kind !== 'integer') throw new BackendFailure('storage_error', `数据行格式无效：${g}[${i}]`); return v.value;
};
const rowBool = (rows: readonly Row[], g: string): boolean => {
  const row = rows[0]; if (row === undefined) return false; return rowInt(row, 0, g) !== 0n;
};

// --- NAL State Loader ---

interface LoadedNalState {
  readonly revision: number;
  readonly concepts: readonly {readonly id: string; readonly label: string; readonly explanation: string; readonly revision: number; readonly conceptKind: string}[];
  readonly statements: readonly NalStatement[];
  readonly annotations: readonly NalAnnotation[];
  readonly rules: readonly {readonly id: string; readonly kind: 'transitive'; readonly relationConceptId: string}[];
}

async function loadNalState(context: OperationContext): Promise<LoadedNalState> {
  const revRows = await context.read('nal-state-revision');
  const revision = revRows[0] === undefined ? 0 : Number(rowInt(revRows[0], 0, 'nal-state-revision'));
  const conceptRows = await context.read('nal-state-concepts');
  const concepts = conceptRows.map(row => ({
    id: rowText(row, 0, 'nal-state-concepts'),
    label: rowText(row, 1, 'nal-state-concepts'),
    explanation: rowText(row, 2, 'nal-state-concepts'),
    revision: Number(rowInt(row, 3, 'nal-state-concepts')),
    conceptKind: rowText(row, 4, 'nal-state-concepts'),
  }));
  const stmtRows = await context.read('nal-state-statements');
  const statements: NalStatement[] = stmtRows.map(row => ({
    id: rowText(row, 0, 'nal-state-statements'),
    subject: JSON.parse(rowText(row, 1, 'nal-state-statements')) as NalTerm,
    predicate: JSON.parse(rowText(row, 2, 'nal-state-statements')) as NalTerm,
    origin: rowText(row, 3, 'nal-state-statements'),
  }));
  const annRows = await context.read('nal-state-annotations');
  const annotations: NalAnnotation[] = annRows.map(row => ({
    id: rowText(row, 0, 'nal-state-annotations'),
    targetKind: rowText(row, 1, 'nal-state-annotations'),
    targetId: rowText(row, 2, 'nal-state-annotations'),
    notePageId: rowText(row, 3, 'nal-state-annotations'),
  }));
  const ruleRows = await context.read('nal-state-rules');
  const rules = ruleRows.map(row => {
    const relationConceptId = rowText(row, 0, 'nal-state-rules');
    return {id: `transitive:${relationConceptId}`, kind: 'transitive' as const, relationConceptId};
  });
  return {revision, concepts, statements, annotations, rules};
}

async function verifyNalTerm(context: OperationContext, term: NalTerm, depth = 0, budget = {value: 16_000}): Promise<void> {
  try {
    validateTermNode(term, depth, budget);
    if (term.kind === 'product') {
      for (const child of term.terms) await verifyNalTerm(context, child, depth + 1, budget);
      return;
    }
    const stmt = term.kind === 'concept' ? 'nal-mutation-term-active-concept' : 'nal-mutation-term-active-paper';
    const exists = rowBool(await context.read(stmt, [textParam(term.id)]), stmt);
    requireTermExists(exists);
  } catch (cause) {
    if (cause instanceof BackendFailure) throw cause;
    throw new BackendFailure('invalid_input', cause instanceof Error ? cause.message : String(cause));
  }
}

async function linkNalAnnotationInTx(
  context: OperationContext,
  annotation: NalAnnotation,
  annotations: readonly NalAnnotation[],
): Promise<void> {
  const prep = prepareNalAnnotationLink(annotation, annotations);
  if (prep.kind === 'rejectedBeforeLoad') {
    throw new BackendFailure('invalid_input', '批注标识无效');
  }
  if (prep.kind === 'afterLoadRejected') {
    throw new BackendFailure('conflict', prep.reason === 'identityConflict' ? '批注标识已被其他目标占用' : '该目标已绑定其他批注笔记');
  }
  const active = rowBool(await context.read('nal-annotation-note-active', [textParam(annotation.notePageId)]), 'nal-annotation-note-active');
  if (!active) throw new BackendFailure('not_found', '批注关联的笔记页面不存在或已被删除');
  if (prep.target.kind === 'invalidTargetKind') throw new BackendFailure('invalid_input', '批注目标类型无效');
  const conceptId = prep.target.kind === 'concept' ? prep.target.id : null;
  const statementId = prep.target.kind === 'statement' ? prep.target.id : null;
  await context.write('nal-annotation-insert', [
    textParam(annotation.id), optTextParam(conceptId), optTextParam(statementId), textParam(annotation.notePageId),
  ]);
}

function conceptRejectionMessage(reason: string): string {
  switch (reason) {
    case 'emptyNameContext': return '概念名称中的上下文段不能为空';
    case 'invalidNameLength': return '概念名称不能为空且不能超过 500 个字符';
    case 'fieldsTooLong': return '概念说明字段超过长度上限';
    case 'emptyTerm': return '首选术语不能为空';
    case 'termTooLong': return '首选术语或语言标签超过长度上限';
    case 'newExpectedRevision': return '新建概念不能携带预期版本号';
    default: return '概念参数无效';
  }
}

function renderConceptIdentity(concept: JsonObject): string {
  const preferred = concept.preferredTerm as JsonObject;
  const terms = (concept.terms as readonly JsonObject[]) ?? [];
  const aliases = [...new Set(terms.filter(t => t.id !== preferred.id).map(t => String(t.text)))]
    .sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  return JSON.stringify({
    kind: 'concept_identity_v1',
    preferred_term: String(preferred.text),
    aliases,
    label: String(concept.label),
    explanation: String(concept.explanation),
    disambiguation: String(concept.disambiguation),
    domain: String(concept.domain),
    tradition: String(concept.tradition),
    period: String(concept.period),
  });
}

export function createLiteratureNalAndConceptHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async list_runtime_trashed_literature(context) {
      const r = reqObj(context.payload, '回收站文献列表请求无效');
      const query = optStr(r, 'query', '搜索词无效');
      const plan = planCatalogQuery({kind: 'list', query});
      let ids: string[];
      if (plan.kind === 'all') {
        const rows = await context.read('catalog-list-trash-ids');
        ids = rows.map(row => rowText(row, 0, 'catalog-list-trash-ids'));
      } else if (plan.kind === 'search') {
        const primaryRows = await context.read('catalog-search-trash-fts-ids', [textParam(plan.ftsQuery)]);
        ids = primaryRows.map(row => rowText(row, 0, 'catalog-search-trash-fts-ids'));
        if (plan.year !== null) {
          const yearRows = await context.read('catalog-search-trash-year-ids', [intParam(BigInt(plan.year))]);
          for (const row of yearRows) {
            const id = rowText(row, 0, 'catalog-search-trash-year-ids');
            if (!ids.includes(id)) ids.push(id);
          }
        }
      } else {
        ids = [plan.id];
      }
      const items: JsonValue[] = [];
      for (const id of ids) {
        const item = await readCatalogItem(context, id, true);
        if (item !== null) items.push(item);
      }
      return items;
    },

    async read_runtime_nal_network(context) {
      reqObj(context.payload, '读取关系网络请求无效');
      return (await loadNalState(context)) as unknown as JsonValue;
    },

    async ensure_runtime_nal_annotation(context) {
      const r = reqObj(context.payload, '确保关系批注请求无效');
      const req = reqObj(r.request, '关系批注参数无效');
      const targetKind = reqStr(req, 'targetKind', '批注目标类型无效');
      const targetId = reqStr(req, 'targetId', '批注目标标识无效');
      const title = reqStr(req, 'title', '批注标题无效');
      const state = await loadNalState(context);
      const targetExists = targetKind === 'concept'
        ? state.concepts.some(c => c.id === targetId)
        : targetKind === 'statement'
          ? state.statements.some(s => s.id === targetId)
          : false;
      const plan = planNalAnnotation({targetKind, targetId, title}, {annotations: state.annotations, targetExists});
      if (plan === 'invalidRequest') throw new BackendFailure('invalid_input', '关系批注请求参数无效');
      if (plan === 'targetMissing') throw new BackendFailure('not_found', '关系批注目标不存在');
      if (plan.kind === 'existing') return plan.annotation as unknown as JsonValue;
      const annotationId = randomUUID();
      const pageId = randomUUID();
      await context.callParticipant('core.notes', 'createPage', {id: pageId, title: plan.title});
      const annotation: NalAnnotation = {id: annotationId, targetKind: plan.targetKind, targetId: plan.targetId, notePageId: pageId};
      await linkNalAnnotationInTx(context, annotation, state.annotations);
      await context.write('nal-annotation-revision-increment');
      return annotation as unknown as JsonValue;
    },

    async mutate_runtime_nal_network(context) {
      const r = reqObj(context.payload, '修改关系网络请求无效');
      const mutation = reqObj(r.mutation, '关系网络修改操作无效');
      const expectedRev = r.expectedRevision;
      if (typeof expectedRev !== 'number' || !Number.isSafeInteger(expectedRev) || expectedRev < 0) {
        throw new BackendFailure('invalid_input', '预期关系网络版本号无效');
      }
      const state = await loadNalState(context);
      if (state.revision !== expectedRev) {
        throw new BackendFailure('conflict', '关系网络已被其他操作更新，请刷新后重试', {currentRevision: state.revision});
      }
      const kind = reqStr(mutation, 'kind', '关系网络修改类型无效');
      try {
        if (kind === 'delete_concept') {
          const id = reqStr(mutation, 'id', '概念标识无效');
          const affected = await context.write('nal-concept-delete', [textParam(id)]);
          requireConceptDeleted(Number(affected));
          await context.write('nal-concept-search-delete', [textParam(id)]);
        } else if (kind === 'set_concept_kind') {
          const conceptId = reqStr(mutation, 'conceptId', '概念标识无效');
          const conceptKind = reqStr(mutation, 'conceptKind', '概念类型无效');
          await verifyNalTerm(context, {kind: 'concept', id: conceptId});
          const prep = prepareConceptKind(conceptKind);
          const used = rowBool(await context.read('nal-mutation-concept-kind-used', [textParam(conceptId)]), 'nal-mutation-concept-kind-used');
          requireKindUsage(prep.conceptKind, used);
          await context.write('nal-mutation-concept-kind-upsert', [textParam(conceptId), textParam(prep.conceptKind)]);
        } else if (kind === 'set_transitivity') {
          const relationConceptId = reqStr(mutation, 'relationConceptId', '关系概念标识无效');
          const enabled = mutation.enabled;
          if (typeof enabled !== 'boolean') throw new BackendFailure('invalid_input', '传递规则开关必须为布尔值');
          await verifyNalTerm(context, {kind: 'concept', id: relationConceptId});
          const prep = prepareTransitivity(enabled);
          const isRel = rowBool(await context.read('nal-mutation-relation-kind', [textParam(relationConceptId)]), 'nal-mutation-relation-kind');
          requireRelationKind(enabled, isRel);
          if (prep.action === 'enable') await context.write('nal-mutation-rule-insert', [textParam(relationConceptId)]);
          else await context.write('nal-mutation-rule-delete', [textParam(relationConceptId)]);
        } else if (kind === 'add_statements') {
          const rawStmts = mutation.statements;
          if (!Array.isArray(rawStmts)) throw new BackendFailure('invalid_input', '关系语句列表无效');
          validateStatementCount(rawStmts.length);
          for (const rawStmt of rawStmts) {
            const stmt = reqObj(rawStmt, '关系语句格式无效') as unknown as NalStatement;
            validateStatementIdentity(stmt);
            await verifyNalTerm(context, stmt.subject);
            await verifyNalTerm(context, stmt.predicate);
            await context.write('nal-statement-insert', [
              textParam(stmt.id),
              textParam(JSON.stringify(stmt.subject)),
              textParam(JSON.stringify(stmt.predicate)),
              textParam(stmt.origin),
            ]);
          }
        } else if (kind === 'delete_statement') {
          const id = reqStr(mutation, 'id', '语句标识无效');
          const affected = await context.write('nal-mutation-statement-delete', [textParam(id)]);
          requireStatementDeleted(Number(affected));
        } else if (kind === 'link_annotation') {
          const ann = reqObj(mutation.annotation, '关系批注格式无效');
          await linkNalAnnotationInTx(context, {
            id: reqStr(ann, 'id', '批注标识无效'),
            targetKind: reqStr(ann, 'targetKind', '批注目标类型无效'),
            targetId: reqStr(ann, 'targetId', '批注目标标识无效'),
            notePageId: reqStr(ann, 'notePageId', '批注笔记标识无效'),
          }, state.annotations);
        } else if (kind === 'unlink_annotation') {
          const id = reqStr(mutation, 'id', '批注标识无效');
          await context.write('nal-mutation-annotation-delete', [textParam(id)]);
        } else {
          throw new BackendFailure('invalid_input', `不支持的关系网络修改类型：${kind}`);
        }
      } catch (cause) {
        if (cause instanceof BackendFailure) throw cause;
        const msg = cause instanceof Error ? cause.message : mutationMessage('invalid_term_identity');
        throw new BackendFailure('invalid_input', msg);
      }
      await context.write('nal-annotation-revision-increment');
      return (await loadNalState(context)) as unknown as JsonValue;
    },

    async save_runtime_research_concept(context) {
      const r = reqObj(context.payload, '保存研究概念请求无效');
      const d = reqObj(r.draft, '研究概念草稿无效');
      const draft: ConceptDraft = {
        id: optStr(d, 'id', '概念标识无效'),
        label: reqStr(d, 'label', '概念名称无效'),
        explanation: reqStr(d, 'explanation', '概念解释无效'),
        disambiguation: optStr(d, 'disambiguation', '消歧说明无效') ?? '',
        domain: optStr(d, 'domain', '领域无效') ?? '',
        tradition: optStr(d, 'tradition', '学术传统无效') ?? '',
        period: optStr(d, 'period', '时期无效') ?? '',
        preferredTerm: reqStr(d, 'preferredTerm', '首选术语无效'),
        language: optStr(d, 'language', '语言字段无效'),
        changeReason: optStr(d, 'changeReason', '修改原因无效'),
        expectedRevision: typeof d.expectedRevision === 'number' && Number.isSafeInteger(d.expectedRevision) ? d.expectedRevision : null,
      };
      const prepared = prepareConcept({kind: 'save', draft});
      if (prepared.status === 'rejected') {
        throw new BackendFailure('invalid_input', conceptRejectionMessage(prepared.reason));
      }
      if (prepared.plan.kind !== 'save') throw new BackendFailure('invalid_input', '概念准备结果不匹配');
      const {details, term: termPlan, rules} = prepared.plan;
      if (termPlan.rejection !== null) throw new BackendFailure('invalid_input', conceptRejectionMessage(termPlan.rejection));
      const existingId = draft.id ?? null;
      if (existingId !== null && !rowBool(await context.read('concepts-name-active', [textParam(existingId)]), 'concepts-name-active')) {
        throw new BackendFailure('not_found', '找不到研究概念');
      }
      if (rowBool(await context.read('concepts-name-available', [textParam(details.label), optTextParam(existingId)]), 'concepts-name-available')) {
        throw new BackendFailure('conflict', '已存在同名研究概念');
      }
      // Ensure preferred term
      const termRows = await context.read('concepts-term-lookup', [textParam(termPlan.normalizedText), textParam(termPlan.language)]);
      let termId: string;
      if (termRows[0] !== undefined) {
        termId = rowText(termRows[0], 0, 'concepts-term-lookup');
      } else {
        termId = randomUUID();
        await context.write('concepts-term-insert', [
          textParam(termId), textParam(termPlan.text), textParam(termPlan.normalizedText),
          textParam(termPlan.language), textParam(rules.provenanceKind),
        ]);
        const createdTerm = await readTerm(context, termId);
        await context.write('concepts-revision-insert', [
          textParam(randomUUID()), textParam(rules.termObjectKind), textParam(termId),
          intParam(BigInt(rules.initialRevision)), textParam(snapshotJson(KnowledgeTermSerde.shape, createdTerm)),
          textParam(rules.editorKind), textParam(rules.termReason),
        ]);
      }

      let conceptId: string;
      if (existingId !== null) {
        if (rowBool(await context.read('concepts-merged', [textParam(existingId)]), 'concepts-merged')) {
          throw new BackendFailure('conflict', '该概念已被合并，请编辑规范概念');
        }
        const revRows = await context.read('concepts-current-revision', [textParam(existingId)]);
        const currentRev = revRows[0] === undefined ? -1 : Number(rowInt(revRows[0], 0, 'concepts-current-revision'));
        if (draft.expectedRevision !== currentRev) {
          throw new BackendFailure('conflict', '概念已被其他操作修改，请刷新后重试', {currentRevision: currentRev});
        }
        await context.write('concepts-alias-update', [textParam(existingId), textParam(termId)]);
        await context.write('concepts-preferred-upsert', [textParam(existingId), textParam(termId)]);
        await context.write('concepts-update', [
          textParam(existingId), textParam(details.label), textParam(details.explanation),
          textParam(details.disambiguation), textParam(details.domain), textParam(details.tradition),
          textParam(details.period), intParam(BigInt(currentRev + 1)),
        ]);
        conceptId = existingId;
      } else {
        if (rules.newExpectedRejection !== null) {
          throw new BackendFailure('invalid_input', conceptRejectionMessage(rules.newExpectedRejection));
        }
        conceptId = randomUUID();
        await context.write('concepts-insert', [
          textParam(conceptId), textParam(details.label), textParam(details.explanation),
          textParam(details.disambiguation), textParam(details.domain), textParam(details.tradition),
          textParam(details.period), textParam(rules.provenanceKind),
        ]);
        await context.write('concepts-preferred-insert', [textParam(conceptId), textParam(termId)]);
      }

      const actual = await readConcept(context, conceptId) as JsonObject;
      await context.write('concepts-revision-insert', [
        textParam(randomUUID()), textParam(rules.conceptObjectKind), textParam(conceptId),
        intParam(BigInt(Number(actual.revision))), textParam(snapshotJson(KnowledgeConceptSerde.shape, actual)),
        textParam(rules.editorKind), textParam(rules.conceptReason),
      ]);
      const renderedText = renderConceptIdentity(actual);
      const inputSha256 = createHash('sha256').update(renderedText).digest('hex');
      const preferredTerm = actual.preferredTerm as JsonObject;
      await context.callParticipant('core.ai', 'indexRepresentation', {
        subjectKind: 'concept',
        subjectId: conceptId,
        subjectRevision: Number(actual.revision),
        representationKind: 'concept_identity',
        namespace: 'accepted_concepts',
        language: String(preferredTerm.language ?? ''),
        renderVersion: 'concept-identity-v1',
        renderedText,
        inputSha256,
        instructionSetVersion: 'concept-identity-v1',
        dimension: 1024,
      });
      return actual;
    },
  };
}
