/** Finite preparation of the original retrieval stages over owned observations. */
import {ConceptRetrievalDecisionV1Serde, ConceptRetrievalInputV1Serde} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/concept-retrieval.js';
import type {ConceptRetrievalDecisionV1, ConceptRetrievalInputV1, ConceptRetrievalSource, ConceptRetrievalWireInputV1, ConceptRetrievalWireOutcomeV1, SourceObservationV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/concept-retrieval.js';
import {decodePayload, encodePayload} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/paper-context-wire/codec.js';
import {compareUnicode, rustTrim} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/rust-values.js';
import {configuration, definitionContext, externalPaperCount, ftsQuery, renderContext, selectSources, termUsageContext, validDraft} from './concept-retrieval.mts';
import {lexicalHits, projectSeed, rankCandidates, selectSeeds} from './concept-retrieval-ranking.mts';
import {hash} from './retrieval-trace.mts';

function source(row: SourceObservationV1, definition: boolean): ConceptRetrievalSource {
  const {text, detail, ...observed} = row;
  return {...observed, sourceKind: definition ? 'definition_claim' : 'term_usage', contextText: definition ? definitionContext(text, detail) : termUsageContext(text, detail), selected: false, omissionReason: null};
}

export function prepareConceptRetrieval(input: ConceptRetrievalInputV1): ConceptRetrievalDecisionV1 {
  switch (input.stage) {
    case 'validateDraft': {
      if (!validDraft(input.draft)) return {stage: 'rejected', message: '概念网络检索问题或范围无效'};
      const query = rustTrim(input.draft.query); return {stage: 'query', query, fts_query: ftsQuery(input.draft.query), query_sha256: hash(query)};
    }
    case 'validatePaper': return input.exists ? {stage: 'paperValidated'} : {stage: 'rejected', message: '当前论文不存在'};
    case 'rankCandidates': return {stage: 'candidates', candidates: rankCandidates(lexicalHits(input.lexical_ids), input.vector_hits)};
    case 'selectSeeds': return {stage: 'seeds', seeds: selectSeeds(input.candidates.flatMap(([rank, identity]) => {const seed = projectSeed(rank, identity); return seed === null ? [] : [seed];}))};
    case 'projectGraph': {
      const ids = new Set(input.seed_ids), edges = input.edges.map(edge => {ids.add(edge.subjectConceptId); ids.add(edge.objectConceptId); return {...edge, hop: 1n};});
      return {stage: 'graph', edges, concept_ids: [...ids].sort(compareUnicode)};
    }
    case 'projectSources': {
      const sources = selectSources(input.seeds.map(seed => seed.conceptId), [...input.definitions.map(row => source(row, true)), ...input.usages.map(row => source(row, false))]);
      const context_text = renderContext(input.seeds, input.edges, sources);
      return {stage: 'trace', sources, selected_source_count: BigInt(sources.filter(value => value.selected).length), external_paper_count: externalPaperCount(sources, input.paper_id),
        context_text, context_sha256: hash(context_text), config_json: configuration('used')};
    }
  }
}

export function prepareConceptRetrievalWire(input: ConceptRetrievalWireInputV1): ConceptRetrievalWireOutcomeV1 {
  return {input, decisionCborBase64: encodePayload(prepareConceptRetrieval(decodePayload(input.cborBase64, ConceptRetrievalInputV1Serde)), ConceptRetrievalDecisionV1Serde)};
}
