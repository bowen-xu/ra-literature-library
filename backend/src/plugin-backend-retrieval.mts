import {randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationHandler,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {compareUnicode, rustTrim} from '@research-assistant/workbench-backend-sdk/rust-values';
import {
  configuration,
  definitionContext,
  externalPaperCount,
  ftsQuery,
  renderContext,
  selectSources,
  termUsageContext,
  validDraft,
} from './concept-retrieval.mts';
import {lexicalHits, projectSeed, rankCandidates, selectSeeds} from './concept-retrieval-ranking.mts';
import type {
  ConceptRetrievalEdge,
  ConceptRetrievalSource,
  SourceObservationV1,
  VectorObservationV1,
} from './concept-retrieval-types.mts';
import {hash} from './retrieval-trace.mts';

type Row = readonly DataValue[];
type JsonObject = {readonly [key: string]: JsonValue};

const textParam = (value: string): DataValue => ({kind: 'text', value});
const optionalTextParam = (value: string | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'text', value};
const integerParam = (value: bigint): DataValue => ({kind: 'integer', value});
const optionalIntegerParam = (value: bigint | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'integer', value};
const realParam = (value: number): DataValue => ({kind: 'real', value});
const optionalRealParam = (value: number | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'real', value};

function isObject(value: JsonValue | undefined): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function rowText(row: Row, index: number): string {
  const cell = row[index];
  if (cell === undefined || cell.kind !== 'text') throw new BackendFailure('storage_error', '概念检索行文本字段无效。');
  return cell.value;
}

function rowOptionalText(row: Row, index: number): string | null {
  const cell = row[index];
  if (cell === undefined) throw new BackendFailure('storage_error', '概念检索行可选文本字段缺失。');
  if (cell.kind === 'null') return null;
  if (cell.kind !== 'text') throw new BackendFailure('storage_error', '概念检索行可选文本字段无效。');
  return cell.value;
}

function rowInteger(row: Row, index: number): bigint {
  const cell = row[index];
  if (cell === undefined || cell.kind !== 'integer') throw new BackendFailure('storage_error', '概念检索行整数字段无效。');
  return cell.value;
}

function decodeSourceRow(row: Row): SourceObservationV1 {
  return {
    anchorId: rowText(row, 0),
    conceptId: rowText(row, 1),
    conceptLabel: rowText(row, 2),
    paperId: rowText(row, 3),
    paperTitle: rowText(row, 4),
    sourceSubjectId: rowText(row, 5),
    sourceSubjectRevision: rowInteger(row, 6),
    pageIndex: rowInteger(row, 7),
    pageLabel: rowOptionalText(row, 8),
    quoteExact: rowText(row, 9),
    text: rowText(row, 10),
    detail: rowText(row, 11),
  };
}

function toRetrievalSource(row: SourceObservationV1, definition: boolean): ConceptRetrievalSource {
  const {text, detail, ...observed} = row;
  return {
    ...observed,
    sourceKind: definition ? 'definition_claim' : 'term_usage',
    contextText: definition ? definitionContext(text, detail) : termUsageContext(text, detail),
    selected: false,
    omissionReason: null,
  };
}

export function createLiteratureRetrievalHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async preview_runtime_concept_retrieval(context) {
      if (!isObject(context.payload)) throw new BackendFailure('invalid_input', '概念网络检索请求无效。');
      const rawDraft = isObject(context.payload.draft) ? context.payload.draft : context.payload;
      const clientRequestId = typeof rawDraft.clientRequestId === 'string' ? rawDraft.clientRequestId : '';
      const queryRaw = typeof rawDraft.query === 'string' ? rawDraft.query : '';
      const scopeRaw = rawDraft.paperId ?? rawDraft.scopeId ?? null;
      const paperId = typeof scopeRaw === 'string' ? scopeRaw : scopeRaw === null ? null : '';
      const draft = {clientRequestId, paperId, query: queryRaw};
      if (!validDraft(draft)) {
        throw new BackendFailure('invalid_input', '概念网络检索问题或范围无效');
      }
      const query = rustTrim(draft.query);
      const fts = ftsQuery(draft.query);
      const querySha256 = hash(query);

      if (paperId !== null) {
        const existsRows = await context.read('retrieval-paper-exists', [textParam(paperId)]);
        const exists = existsRows[0] !== undefined && rowInteger(existsRows[0], 0) !== 0n;
        if (!exists) throw new BackendFailure('not_found', '当前论文不存在');
      }

      const lexicalIds = fts === ''
        ? []
        : (await context.read('retrieval-lexical-search', [textParam(fts), integerParam(24n)])).map(row => rowText(row, 0));

      let semanticStatus: 'used' | 'unavailable' = 'unavailable';
      let embeddingSpaceId: string | null = null;
      let indexGenerationId: string | null = null;
      const vectorObservations: VectorObservationV1[] = [];

      try {
        const searchResult = await context.callParticipant('core.semantic-search', 'search', {
          query,
          namespace: 'accepted_concepts',
          subjectKind: 'concept',
          representationKind: 'concept_identity',
          limit: 24,
        });
        if (isObject(searchResult) && searchResult.available === true && isObject(searchResult.target)) {
          semanticStatus = 'used';
          embeddingSpaceId = typeof searchResult.target.embeddingSpaceId === 'string' ? searchResult.target.embeddingSpaceId : null;
          indexGenerationId = typeof searchResult.target.indexGenerationId === 'string' ? searchResult.target.indexGenerationId : null;
          if (Array.isArray(searchResult.hits)) {
            for (const item of searchResult.hits) {
              if (!isObject(item) || typeof item.subjectId !== 'string' || typeof item.subjectRevision !== 'number' || typeof item.distanceBits !== 'number') {
                continue;
              }
              vectorObservations.push({
                conceptId: item.subjectId,
                subjectRevision: BigInt(item.subjectRevision),
                distanceBits: item.distanceBits,
                valid: item.valid === true,
              });
            }
          }
        }
      } catch (cause) {
        if (cause instanceof BackendFailure && cause.code === 'cancelled') {
          throw cause;
        }
        // When semantic vector index or embedding provider is unavailable, degrade cleanly to lexical-only preview.
        semanticStatus = 'unavailable';
      }

      const candidates = rankCandidates(lexicalHits(lexicalIds), vectorObservations);
      const projectedSeeds = [];
      for (const candidate of candidates) {
        const identityRows = await context.read('retrieval-concept-identity', [textParam(candidate.conceptId)]);
        const idRow = identityRows[0];
        const identity = idRow === undefined
          ? null
          : {revision: rowInteger(idRow, 0), label: rowText(idRow, 1), preferredTerm: rowText(idRow, 2)};
        const seed = projectSeed(candidate, identity);
        if (seed !== null) projectedSeeds.push(seed);
      }
      const seeds = selectSeeds(projectedSeeds);
      const seedIds = seeds.map(seed => seed.conceptId);

      const edges: ConceptRetrievalEdge[] = [];
      const conceptIds = new Set<string>(seedIds);
      if (seedIds.length > 0) {
        const edgeRows = await context.read('retrieval-graph', [textParam(JSON.stringify(seedIds)), integerParam(16n)]);
        for (const row of edgeRows) {
          const edge: ConceptRetrievalEdge = {
            relationAssertionId: rowText(row, 0),
            relationRevision: rowInteger(row, 1),
            subjectConceptId: rowText(row, 2),
            subjectLabel: rowText(row, 3),
            predicateKind: rowText(row, 4),
            objectConceptId: rowText(row, 5),
            objectLabel: rowText(row, 6),
            hop: 1n,
          };
          conceptIds.add(edge.subjectConceptId);
          conceptIds.add(edge.objectConceptId);
          edges.push(edge);
        }
      }

      const orderedConceptIds = [...conceptIds].sort(compareUnicode);
      const rawDefinitions: SourceObservationV1[] = [];
      const rawUsages: SourceObservationV1[] = [];
      if (orderedConceptIds.length > 0) {
        const idsJson = JSON.stringify(orderedConceptIds);
        const defRows = await context.read('retrieval-definition-sources', [textParam(idsJson), integerParam(24n)]);
        for (const row of defRows) rawDefinitions.push(decodeSourceRow(row));
        const usageRows = await context.read('retrieval-usage-sources', [textParam(idsJson), integerParam(24n)]);
        for (const row of usageRows) rawUsages.push(decodeSourceRow(row));
      }

      const sources = selectSources(
        seedIds,
        [
          ...rawDefinitions.map(row => toRetrievalSource(row, true)),
          ...rawUsages.map(row => toRetrievalSource(row, false)),
        ],
      );
      const contextText = renderContext(seeds, edges, sources);
      const contextSha256 = hash(contextText);
      const selectedSourceCount = BigInt(sources.filter(item => item.selected).length);
      const externalCount = externalPaperCount(sources, paperId);
      const configJson = configuration(semanticStatus);
      const traceId = randomUUID();

      await context.write('retrieval-trace-insert', [
        textParam(traceId),
        optionalTextParam(paperId),
        textParam(querySha256),
        optionalTextParam(embeddingSpaceId),
        optionalTextParam(indexGenerationId),
        textParam(configJson),
        textParam(contextText),
        textParam(contextSha256),
        integerParam(BigInt(seeds.length)),
        integerParam(BigInt(edges.length)),
        integerParam(selectedSourceCount),
        integerParam(externalCount),
      ]);

      for (const [ordinal, seed] of seeds.entries()) {
        await context.write('retrieval-trace-seed-insert', [
          textParam(traceId),
          textParam(seed.conceptId),
          integerParam(seed.conceptRevision),
          integerParam(BigInt(ordinal)),
          optionalIntegerParam(seed.lexicalRank),
          optionalIntegerParam(seed.vectorRank),
          optionalRealParam(seed.vectorDistance),
          realParam(seed.rrfScore),
          textParam(seed.label),
          textParam(seed.preferredTerm),
          textParam(JSON.stringify(seed.matchedBy)),
        ]);
      }

      for (const [ordinal, edge] of edges.entries()) {
        await context.write('retrieval-trace-edge-insert', [
          textParam(traceId),
          textParam(edge.relationAssertionId),
          integerParam(edge.relationRevision),
          textParam(edge.subjectConceptId),
          textParam(edge.subjectLabel),
          textParam(edge.predicateKind),
          textParam(edge.objectConceptId),
          textParam(edge.objectLabel),
          integerParam(edge.hop),
          integerParam(BigInt(ordinal)),
        ]);
      }

      for (const [ordinal, source] of sources.entries()) {
        await context.write('retrieval-trace-source-insert', [
          textParam(traceId),
          textParam(source.anchorId),
          textParam(source.conceptId),
          textParam(source.paperId),
          textParam(source.sourceKind),
          textParam(source.sourceSubjectId),
          integerParam(source.sourceSubjectRevision),
          textParam(source.paperTitle),
          textParam(source.conceptLabel),
          textParam(source.quoteExact),
          textParam(source.contextText),
          integerParam(source.pageIndex),
          optionalTextParam(source.pageLabel),
          integerParam(BigInt(ordinal)),
          integerParam(source.selected ? 1n : 0n),
          optionalTextParam(source.omissionReason),
        ]);
      }

      const expiryRows = await context.read('retrieval-trace-expiry', [textParam(traceId)]);
      const expiresAt = expiryRows[0] === undefined ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : rowText(expiryRows[0], 0);

      return {
        traceId,
        semanticStatus,
        items: seeds.map(seed => ({id: seed.conceptId, label: seed.label})),
        sources: sources.map(source => ({
          anchorId: source.anchorId,
          itemId: source.conceptId,
          itemLabel: source.conceptLabel,
          sourceTitle: source.paperTitle,
          pageIndex: Number(source.pageIndex),
          quoteExact: source.quoteExact,
          selected: source.selected,
        })),
        selectedSourceCount: Number(selectedSourceCount),
        externalSourceCount: Number(externalCount),
        contextSha256,
        expiresAt,
      };
    },
  };
}
