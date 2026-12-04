import {createHash, randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {normalizeDetails, prepareTerm, validateDetails, type ConceptDetails} from './concepts.mts';
import type {NalStatement, NalTerm} from './nal-mutation.mts';
import {readConcept, readTerm} from './plugin-backend-evidence.mts';
import {snapshotJson} from './knowledge-support.mts';
import {ConceptSerde, TermSerde} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/concepts.js';
import {DefinitionClaimSerde, TermUsageSerde} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/knowledge-promotion/models.js';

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
const rowOptText = (row: Row, i: number, g: string): string | null => {
  const v = row[i]; if (v?.kind === 'null') return null;
  if (v?.kind !== 'text') throw new BackendFailure('storage_error', `数据行格式无效：${g}[${i}]`); return v.value;
};
const rowInt = (row: Row, i: number, g: string): bigint => {
  const v = row[i]; if (v?.kind !== 'integer') throw new BackendFailure('storage_error', `数据行格式无效：${g}[${i}]`); return v.value;
};
const rowBool = (rows: readonly Row[], g: string): boolean => {
  const row = rows[0]; if (row === undefined) return false; return rowInt(row, 0, g) !== 0n;
};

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

/** Registers a concept's identity representation for semantic indexing, as
 * the original concept policy does after a concept is written. */
export async function indexConceptSemantic(context: OperationContext, concept: JsonObject): Promise<void> {
  const renderedText = renderConceptIdentity(concept);
  const inputSha256 = createHash('sha256').update(renderedText).digest('hex');
  const preferredTerm = concept.preferredTerm as JsonObject;
  await context.callParticipant('core.ai', 'indexRepresentation', {
    subjectKind: 'concept',
    subjectId: String(concept.id),
    subjectRevision: Number(concept.revision),
    representationKind: 'concept_identity',
    namespace: 'accepted_concepts',
    language: String(preferredTerm.language ?? ''),
    renderVersion: 'concept-identity-v1',
    renderedText,
    inputSha256,
    instructionSetVersion: 'concept-identity-v1',
    dimension: 1024,
  });
}

function termReferencesPaper(term: NalTerm, paperId: string): boolean {
  if (term.kind === 'paper') return term.id === paperId;
  if (term.kind === 'product') return term.terms.some(child => termReferencesPaper(child, paperId));
  return false;
}

function replacePaperInTerm(term: NalTerm, fromId: string, toId: string): NalTerm {
  if (term.kind === 'paper') return term.id === fromId ? {kind: 'paper', id: toId} : term;
  if (term.kind === 'product') return {kind: 'product', terms: term.terms.map(child => replacePaperInTerm(child, fromId, toId))};
  return term;
}

interface NalAnnotationRow {readonly id: string; readonly targetKind: string; readonly targetId: string; readonly notePageId: string}

async function loadNalScopeForPaper(context: OperationContext, paperId: string): Promise<{readonly statements: NalStatement[]; readonly annotations: NalAnnotationRow[]}> {
  const stmtRows = await context.read('nal-state-statements');
  const statements: NalStatement[] = stmtRows
    .map(row => ({
      id: rowText(row, 0, 'nal-state-statements'),
      subject: JSON.parse(rowText(row, 1, 'nal-state-statements')) as NalTerm,
      predicate: JSON.parse(rowText(row, 2, 'nal-state-statements')) as NalTerm,
      origin: rowText(row, 3, 'nal-state-statements'),
    }))
    .filter(s => termReferencesPaper(s.subject, paperId) || termReferencesPaper(s.predicate, paperId));
  const stmtIds = new Set(statements.map(s => s.id));
  const annRows = await context.read('nal-state-annotations');
  const annotations: NalAnnotationRow[] = annRows
    .map(row => ({
      id: rowText(row, 0, 'nal-state-annotations'),
      targetKind: rowText(row, 1, 'nal-state-annotations'),
      targetId: rowText(row, 2, 'nal-state-annotations'),
      notePageId: rowText(row, 3, 'nal-state-annotations'),
    }))
    .filter(a => a.targetKind === 'statement' && stmtIds.has(a.targetId));
  return {statements, annotations};
}

interface MergeSnapshot {
  readonly classification: {
    readonly nal: {
      readonly before: readonly NalStatement[];
      readonly after: readonly NalStatement[];
      readonly before_annotations: readonly NalAnnotationRow[];
      readonly after_annotations: readonly NalAnnotationRow[];
    } | null;
    readonly beforeMemberships: readonly {readonly itemId: string; readonly collectionId: string}[];
    readonly beforeAssignments: readonly {readonly itemId: string; readonly relationId: string}[];
    readonly afterMemberships: readonly {readonly itemId: string; readonly collectionId: string}[];
    readonly afterAssignments: readonly {readonly itemId: string; readonly relationId: string}[];
  } | null;
  readonly candidateId: string;
  readonly attachmentIds: readonly string[];
  readonly identifierIds: readonly string[];
  readonly anchorIds: readonly string[];
  readonly addedProjectIds: readonly string[];
  readonly addedTagIds: readonly string[];
  readonly addedProvenanceFields: readonly string[];
  readonly createdReadingState: boolean;
  readonly mergedArchivedAt: string | null;
}

export function createLiteratureMergeAndCaptureHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async capture_runtime_research_concept_usage(context) {
      const r = reqObj(context.payload, '概念用法摘录请求无效');
      const d = reqObj(r.draft, '概念用法草稿无效');
      const anchorId = reqStr(d, 'anchorId', '原文锚点标识无效').trim();
      const termText = reqStr(d, 'termText', '术语文本无效');
      const language = optStr(d, 'language', '语言标签无效') ?? '';
      const rawUsageText = optStr(d, 'usageText', '用法文本无效');
      const resolution = reqObj(d.resolution, '概念归属决议无效');
      const resKind = reqStr(resolution, 'kind', '概念归属决议类型无效');

      const anchorRows = await context.read('concept-capture-anchor-quote', [textParam(anchorId)]);
      const anchorRow = anchorRows[0];
      if (anchorRow === undefined) throw new BackendFailure('not_found', '找不到原文锚点');
      const anchorQuote = rowText(anchorRow, 0, 'concept-capture-anchor-quote');
      const usageText = (rawUsageText !== null && rawUsageText.trim().length > 0 ? rawUsageText : anchorQuote).trim();
      if (usageText.length === 0) throw new BackendFailure('invalid_input', '术语用法上下文不能为空');

      const termPlan = prepareTerm(termText, language);
      if (termPlan.rejection !== null) throw new BackendFailure('invalid_input', '首选术语无效或过长');
      const termLookup = await context.read('concepts-term-lookup', [textParam(termPlan.normalizedText), textParam(termPlan.language)]);
      let termId: string;
      if (termLookup[0] !== undefined) {
        termId = rowText(termLookup[0], 0, 'concepts-term-lookup');
      } else {
        termId = randomUUID();
        await context.write('concepts-term-insert', [
          textParam(termId), textParam(termPlan.text), textParam(termPlan.normalizedText),
          textParam(termPlan.language), textParam('human_original'),
        ]);
        const createdTerm = await readTerm(context, termId);
        await context.write('concepts-revision-insert', [
          textParam(randomUUID()), textParam('term'), textParam(termId),
          intParam(1n), textParam(snapshotJson(TermSerde.shape, createdTerm)), textParam('human'), textParam('manual_create'),
        ]);
      }

      let conceptId: string | null = null;
      let definitionStatement: string | null = null;
      if (resKind === 'create_new') {
        const cObj = reqObj(resolution.concept, '新建概念字段无效');
        const details: ConceptDetails = {
          label: reqStr(cObj, 'label', '概念名称无效'),
          explanation: optStr(cObj, 'explanation', '概念解释无效') ?? '',
          disambiguation: optStr(cObj, 'disambiguation', '消歧说明无效') ?? '',
          domain: optStr(cObj, 'domain', '领域无效') ?? '',
          tradition: optStr(cObj, 'tradition', '学术传统无效') ?? '',
          period: optStr(cObj, 'period', '时期无效') ?? '',
          changeReason: optStr(cObj, 'changeReason', '修改原因无效'),
        };
        if (validateDetails(details) !== null) throw new BackendFailure('invalid_input', '新建概念字段无效');
        const norm = normalizeDetails(details);
        if (rowBool(await context.read('concepts-name-available', [textParam(norm.label), optTextParam(null)]), 'concepts-name-available')) {
          throw new BackendFailure('conflict', '已存在同名研究概念');
        }
        conceptId = randomUUID();
        await context.write('concepts-insert', [
          textParam(conceptId), textParam(norm.label), textParam(norm.explanation), textParam(norm.disambiguation),
          textParam(norm.domain), textParam(norm.tradition), textParam(norm.period), textParam('human_original'),
        ]);
        await context.write('concepts-preferred-insert', [textParam(conceptId), textParam(termId)]);
        const actualConcept = await readConcept(context, conceptId) as JsonObject;
        await context.write('concepts-revision-insert', [
          textParam(randomUUID()), textParam('concept'), textParam(conceptId), intParam(1n),
          textParam(snapshotJson(ConceptSerde.shape, actualConcept)), textParam('human'), textParam(norm.changeReason ?? 'selection_capture'),
        ]);
        await indexConceptSemantic(context, actualConcept);
        definitionStatement = optStr(resolution, 'definitionStatement', '定义陈述无效');
      } else if (resKind === 'link_existing') {
        let targetId = reqStr(resolution, 'conceptId', '目标概念标识无效').trim();
        for (let hops = 0; hops < 8; hops += 1) {
          const canon = await context.read('kp-canonical-concept', [textParam(targetId)]);
          if (canon[0] === undefined) break;
          targetId = rowText(canon[0], 0, 'kp-canonical-concept');
        }
        if (!rowBool(await context.read('concepts-name-active', [textParam(targetId)]), 'concepts-name-active')) {
          throw new BackendFailure('not_found', '找不到研究概念');
        }
        conceptId = targetId;
        const inserted = await context.write('kp-alias-insert', [textParam(conceptId), textParam(termId)]);
        if (inserted > 0n) {
          await context.write('kp-concept-revision-update', [textParam(conceptId)]);
          const updatedConcept = await readConcept(context, conceptId) as JsonObject;
          await context.write('concepts-revision-insert', [
            textParam(randomUUID()), textParam('concept'), textParam(conceptId),
            intParam(BigInt(Number(updatedConcept.revision))), textParam(snapshotJson(ConceptSerde.shape, updatedConcept)),
            textParam('human'), textParam('selection_capture_alias'),
          ]);
          await indexConceptSemantic(context, updatedConcept);
        }
        definitionStatement = optStr(resolution, 'definitionStatement', '定义陈述无效');
      } else if (resKind !== 'unresolved') {
        throw new BackendFailure('invalid_input', `不支持的概念决议类型：${resKind}`);
      }

      let definitionClaim: JsonValue = null;
      if (conceptId !== null && definitionStatement !== null && definitionStatement.trim().length > 0) {
        const defId = randomUUID();
        await context.write('kp-definition-insert', [
          textParam(defId), textParam(conceptId), textParam(definitionStatement.trim()), textParam(''), textParam('human_original'),
        ]);
        await context.write('kp-definition-evidence-insert', [textParam(randomUUID()), textParam(defId), textParam(anchorId)]);
        const defRows = await context.read('kp-definition-read', [textParam(defId)]);
        const dr = defRows[0]!;
        definitionClaim = {
          id: rowText(dr, 0, 'kp-definition-read'),
          conceptId: rowText(dr, 1, 'kp-definition-read'),
          statement: rowText(dr, 2, 'kp-definition-read'),
          scopeNote: rowText(dr, 3, 'kp-definition-read'),
          provenanceKind: rowText(dr, 4, 'kp-definition-read'),
          epistemicRole: rowText(dr, 5, 'kp-definition-read'),
          revision: Number(rowInt(dr, 6, 'kp-definition-read')),
          evidenceCount: Number(rowInt(dr, 7, 'kp-definition-read')),
          createdAt: rowText(dr, 8, 'kp-definition-read'),
          updatedAt: rowText(dr, 9, 'kp-definition-read'),
        };
        await context.write('concepts-revision-insert', [
          textParam(randomUUID()), textParam('definition_claim'), textParam(defId), intParam(1n),
          textParam(snapshotJson(DefinitionClaimSerde.shape, definitionClaim)), textParam('human'), textParam('selection_capture'),
        ]);
      }

      const existingUsage = await context.read('kp-term-usage-lookup', [textParam(termId), textParam(anchorId), optTextParam(conceptId)]);
      let usageId: string;
      if (existingUsage[0] !== undefined) {
        usageId = rowText(existingUsage[0], 0, 'kp-term-usage-lookup');
      } else {
        usageId = randomUUID();
        await context.write('kp-term-usage-insert', [
          textParam(usageId), textParam(termId), optTextParam(conceptId),
          textParam(anchorId), textParam(usageText), textParam('human_original'),
        ]);
      }
      const usageRows = await context.read('kp-term-usage-read', [textParam(usageId)]);
      const ur = usageRows[0]!;
      const usage: JsonValue = {
        id: rowText(ur, 0, 'kp-term-usage-read'),
        termId: rowText(ur, 1, 'kp-term-usage-read'),
        conceptId: rowOptText(ur, 2, 'kp-term-usage-read'),
        anchorId: rowText(ur, 3, 'kp-term-usage-read'),
        paperId: rowText(ur, 4, 'kp-term-usage-read'),
        paperTitle: rowText(ur, 5, 'kp-term-usage-read'),
        attachmentId: rowOptText(ur, 6, 'kp-term-usage-read'),
        contentSha256: rowOptText(ur, 7, 'kp-term-usage-read'),
        pageIndex: Number(rowInt(ur, 8, 'kp-term-usage-read')),
        pageLabel: rowOptText(ur, 9, 'kp-term-usage-read'),
        quoteExact: rowText(ur, 10, 'kp-term-usage-read'),
        usageText: rowText(ur, 11, 'kp-term-usage-read'),
        provenanceKind: rowText(ur, 12, 'kp-term-usage-read'),
        revision: Number(rowInt(ur, 13, 'kp-term-usage-read')),
        createdAt: rowText(ur, 14, 'kp-term-usage-read'),
        updatedAt: rowText(ur, 15, 'kp-term-usage-read'),
      };
      if (existingUsage[0] === undefined) {
        // The stored snapshot is the original contract's term usage: its term is the term object,
        // and an absent concept or page label is omitted rather than stored as null.
        const usageTerm = await readTerm(context, termId);
        await context.write('concepts-revision-insert', [
          textParam(randomUUID()), textParam('term_usage'), textParam(usageId), intParam(1n),
          textParam(snapshotJson(TermUsageSerde.shape, {
            id: rowText(ur, 0, 'kp-term-usage-read'), term: usageTerm, conceptId: rowOptText(ur, 2, 'kp-term-usage-read'),
            anchorId: rowText(ur, 3, 'kp-term-usage-read'), paperId: rowText(ur, 4, 'kp-term-usage-read'), paperTitle: rowText(ur, 5, 'kp-term-usage-read'),
            attachmentId: rowText(ur, 6, 'kp-term-usage-read'), contentSha256: rowText(ur, 7, 'kp-term-usage-read'), pageIndex: Number(rowInt(ur, 8, 'kp-term-usage-read')),
            pageLabel: rowOptText(ur, 9, 'kp-term-usage-read'), quoteExact: rowText(ur, 10, 'kp-term-usage-read'), usageText: rowText(ur, 11, 'kp-term-usage-read'),
            provenanceKind: rowText(ur, 12, 'kp-term-usage-read'), revision: Number(rowInt(ur, 13, 'kp-term-usage-read')),
            createdAt: rowText(ur, 14, 'kp-term-usage-read'), updatedAt: rowText(ur, 15, 'kp-term-usage-read'),
          })),
          textParam('human'), textParam('selection_capture'),
        ]);
      }

      const term = await readTerm(context, termId);
      const concept = conceptId === null ? null : await readConcept(context, conceptId);
      return {term, concept, usage, definitionClaim};
    },

    async merge_runtime_duplicate_candidate(context) {
      const r = reqObj(context.payload, '合并重复文献请求无效');
      const candidateId = reqStr(r, 'candidateId', '候选标识无效').trim();
      const survivor = reqStr(r, 'survivorItemId', '保留文献标识无效').trim();
      const headerRows = await context.read('dup-merge-header', [textParam(candidateId)]);
      const header = headerRows[0];
      if (header === undefined) throw new BackendFailure('not_found', '找不到未处理的重复候选记录');
      const leftId = rowText(header, 0, 'dup-merge-header');
      const rightId = rowText(header, 1, 'dup-merge-header');
      if (survivor !== leftId && survivor !== rightId) {
        throw new BackendFailure('invalid_input', '保留文献不属于该重复候选对');
      }
      const source = survivor === leftId ? rightId : leftId;

      const archRows = await context.read('dup-merge-archived-at', [textParam(source)]);
      const mergedArchivedAt = archRows[0] === undefined ? null : rowOptText(archRows[0], 0, 'dup-merge-archived-at');
      const attachmentIds = (await context.read('dup-merge-attachments', [textParam(source)])).map(row => rowText(row, 0, 'dup-merge-attachments'));
      const identifierIds = (await context.read('dup-merge-identifiers', [textParam(source)])).map(row => rowText(row, 0, 'dup-merge-identifiers'));
      const anchorIds = (await context.read('dup-merge-anchors', [textParam(source)])).map(row => rowText(row, 0, 'dup-merge-anchors'));
      const addedProjectIds = (await context.read('dup-merge-added-projects', [textParam(source), textParam(survivor)])).map(row => rowText(row, 0, 'dup-merge-added-projects'));
      const addedTagIds = (await context.read('dup-merge-added-tags', [textParam(source), textParam(survivor)])).map(row => rowText(row, 0, 'dup-merge-added-tags'));
      const addedProvenanceFields = (await context.read('dup-merge-added-provenance', [textParam(source), textParam(survivor)])).map(row => rowText(row, 0, 'dup-merge-added-provenance'));

      for (const projectId of addedProjectIds) {
        await context.callParticipant('core.project-members', 'attach', {projectId, itemId: survivor});
      }
      for (const tagId of addedTagIds) {
        await context.write('dup-merge-insert-tag', [textParam(survivor), textParam(tagId)]);
      }
      for (const field of addedProvenanceFields) {
        await context.write('dup-merge-insert-provenance', [textParam(source), textParam(survivor), textParam(field)]);
      }
      await context.write('dup-merge-move-reading-states', [textParam(source), textParam(survivor)]);
      await context.write('dup-merge-move-attachments', [textParam(source), textParam(survivor)]);
      await context.write('dup-merge-move-identifiers', [textParam(source), textParam(survivor)]);
      await context.write('dup-merge-move-anchors', [textParam(source), textParam(survivor)]);
      await context.write('dup-merge-move-reading-sources', [textParam(survivor), textParam(JSON.stringify(anchorIds))]);

      // NAL + collection classification merge snapshot
      const beforeNal = await loadNalScopeForPaper(context, survivor);
      const sourceNal = await loadNalScopeForPaper(context, source);
      for (const stmt of sourceNal.statements) {
        const subjectJson = JSON.stringify(replacePaperInTerm(stmt.subject, source, survivor));
        const predicateJson = JSON.stringify(replacePaperInTerm(stmt.predicate, source, survivor));
        await context.write('nal-statement-insert', [textParam(randomUUID()), textParam(subjectJson), textParam(predicateJson), textParam(stmt.origin)]);
        const targetRows = await context.read('dup-merge-nal-target', [textParam(subjectJson), textParam(predicateJson)]);
        const targetStmtId = targetRows[0] === undefined ? null : rowText(targetRows[0], 0, 'dup-merge-nal-target');
        if (targetStmtId !== null) {
          for (const ann of sourceNal.annotations.filter(a => a.targetId === stmt.id)) {
            await context.write('dup-merge-insert-annotation', [textParam(randomUUID()), textParam(targetStmtId), textParam(ann.notePageId)]);
          }
        }
      }
      const afterNal = await loadNalScopeForPaper(context, survivor);
      await context.write('nal-annotation-revision-increment');

      const beforeMemberships = (await context.read('dup-undo-collection-memberships'))
        .map(row => ({itemId: rowText(row, 0, 'memberships'), collectionId: rowText(row, 1, 'memberships')}))
        .filter(m => m.itemId === survivor);
      const beforeAssignments = (await context.read('dup-undo-collection-assignments'))
        .map(row => ({itemId: rowText(row, 0, 'assignments'), relationId: rowText(row, 1, 'assignments')}))
        .filter(a => a.itemId === survivor);
      await context.write('dup-merge-copy-memberships', [textParam(survivor), textParam(source)]);
      await context.write('dup-merge-copy-assignments', [textParam(survivor), textParam(source)]);
      await context.write('dup-undo-increment-collection-revision');
      const afterMemberships = (await context.read('dup-undo-collection-memberships'))
        .map(row => ({itemId: rowText(row, 0, 'memberships'), collectionId: rowText(row, 1, 'memberships')}))
        .filter(m => m.itemId === survivor);
      const afterAssignments = (await context.read('dup-undo-collection-assignments'))
        .map(row => ({itemId: rowText(row, 0, 'assignments'), relationId: rowText(row, 1, 'assignments')}))
        .filter(a => a.itemId === survivor);

      await context.write('dup-merge-archive-source', [textParam(source)]);
      await context.write('dup-merge-mark-candidate', [textParam(candidateId)]);
      await context.write('catalog-save-search-delete', [textParam(source)]);
      await context.write('catalog-save-search-delete', [textParam(survivor)]);
      await context.write('catalog-save-search-insert', [textParam(survivor)]);

      const titleRows = await context.read('dup-merge-titles', [textParam(survivor), textParam(source)]);
      const survivorTitle = rowText(titleRows[0]!, 0, 'dup-merge-titles');
      const mergedTitle = rowText(titleRows[0]!, 1, 'dup-merge-titles');
      const tsRows = await context.read('dup-merge-timestamp');
      const createdAt = rowText(tsRows[0]!, 0, 'dup-merge-timestamp');
      const operationId = randomUUID();
      const snapshot: MergeSnapshot = {
        classification: {
          nal: {before: beforeNal.statements, after: afterNal.statements, before_annotations: beforeNal.annotations, after_annotations: afterNal.annotations},
          beforeMemberships, beforeAssignments, afterMemberships, afterAssignments,
        },
        candidateId, attachmentIds, identifierIds, anchorIds,
        addedProjectIds, addedTagIds, addedProvenanceFields,
        createdReadingState: false, mergedArchivedAt,
      };
      await context.write('dup-merge-history-insert', [
        textParam(operationId), textParam(survivor), textParam(source),
        textParam(JSON.stringify(snapshot)), textParam(createdAt),
      ]);
      return {id: operationId, survivorItemId: survivor, survivorTitle, mergedItemId: source, mergedTitle, state: 'applied', createdAt};
    },

    async undo_runtime_merge_operation(context) {
      const r = reqObj(context.payload, '撤销合并请求无效');
      const operationId = reqStr(r, 'operationId', '合并操作标识无效').trim();
      const rows = await context.read('dup-undo-header', [textParam(operationId)]);
      const row = rows[0];
      if (row === undefined) throw new BackendFailure('not_found', '找不到可撤销的合并操作');
      const survivor = rowText(row, 0, 'dup-undo-header');
      const merged = rowText(row, 1, 'dup-undo-header');
      const snapshot = JSON.parse(rowText(row, 2, 'dup-undo-header')) as MergeSnapshot;

      if (snapshot.classification !== null) {
        const cls = snapshot.classification;
        if (cls.nal !== null) {
          const beforeStmtIds = new Set(cls.nal.before.map(s => s.id));
          const beforeAnnIds = new Set(cls.nal.before_annotations.map(a => a.id));
          for (const ann of cls.nal.after_annotations) {
            if (!beforeAnnIds.has(ann.id)) await context.write('dup-undo-delete-annotation', [textParam(ann.id)]);
          }
          for (const stmt of cls.nal.after) {
            if (!beforeStmtIds.has(stmt.id)) await context.write('dup-undo-delete-statement', [textParam(stmt.id)]);
          }
          await context.write('nal-annotation-revision-increment');
        }
        const beforeMemKeys = new Set(cls.beforeMemberships.map(m => `${m.itemId}\0${m.collectionId}`));
        const beforeAssKeys = new Set(cls.beforeAssignments.map(a => `${a.itemId}\0${a.relationId}`));
        for (const m of cls.afterMemberships) {
          if (!beforeMemKeys.has(`${m.itemId}\0${m.collectionId}`)) {
            await context.write('dup-undo-delete-membership', [textParam(m.itemId), textParam(m.collectionId)]);
          }
        }
        for (const a of cls.afterAssignments) {
          if (!beforeAssKeys.has(`${a.itemId}\0${a.relationId}`)) {
            await context.write('dup-undo-delete-assignment', [textParam(a.itemId), textParam(a.relationId)]);
          }
        }
        await context.write('dup-undo-increment-collection-revision');
      }

      for (const attId of snapshot.attachmentIds) {
        await context.write('dup-undo-restore-reading-state', [textParam(attId), textParam(merged), textParam(survivor)]);
        await context.write('dup-undo-restore-attachment', [textParam(attId), textParam(merged), textParam(survivor)]);
      }
      for (const idId of snapshot.identifierIds) {
        await context.write('dup-undo-restore-identifier', [textParam(idId), textParam(merged), textParam(survivor)]);
      }
      for (const ancId of snapshot.anchorIds) {
        await context.write('dup-undo-restore-anchor', [textParam(ancId), textParam(merged), textParam(survivor)]);
      }
      await context.write('dup-undo-restore-reading-sources', [textParam(merged), textParam(JSON.stringify(snapshot.anchorIds))]);
      for (const field of snapshot.addedProvenanceFields) {
        await context.write('dup-undo-delete-provenance', [textParam(field), textParam(survivor)]);
      }
      for (const tagId of snapshot.addedTagIds) {
        await context.write('dup-undo-delete-tag', [textParam(tagId), textParam(survivor)]);
      }
      for (const projectId of snapshot.addedProjectIds) {
        await context.callParticipant('core.project-members', 'detach', {projectId, itemId: survivor});
      }
      await context.write('dup-undo-restore-archive', [textParam(merged), optTextParam(snapshot.mergedArchivedAt)]);
      await context.write('dup-undo-reset-candidate', [textParam(snapshot.candidateId)]);
      await context.write('dup-undo-mark-undone', [textParam(operationId)]);
      await context.write('catalog-save-search-delete', [textParam(merged)]);
      await context.write('catalog-save-search-insert', [textParam(merged)]);
      await context.write('catalog-save-search-delete', [textParam(survivor)]);
      await context.write('catalog-save-search-insert', [textParam(survivor)]);
      return null;
    },
  };
}
