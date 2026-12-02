import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareConceptRetrieval} from './concept-retrieval-prepare.mts';

const draft = {clientRequestId: 'client', query: ' question Ω ', paperId: null};
const source = {anchorId: 'a', conceptId: 'c', conceptLabel: '概念', paperId: 'p', paperTitle: '论文', sourceSubjectId: 's', sourceSubjectRevision: 1n, pageIndex: 0n, pageLabel: '1', quoteExact: '原文', text: '定义', detail: '范围'};

test('concept retrieval preparation covers query, paper, candidates and seeds', () => {
  assert.equal(prepareConceptRetrieval({stage: 'validateDraft', draft}).stage, 'query');
  assert.equal(prepareConceptRetrieval({stage: 'validatePaper', exists: false}).stage, 'rejected');
  const candidates = prepareConceptRetrieval({stage: 'rankCandidates', lexical_ids: ['c'], vector_hits: []});
  assert.equal(candidates.stage, 'candidates');
  assert.equal(prepareConceptRetrieval({stage: 'selectSeeds', candidates: candidates.stage === 'candidates' ? [[candidates.candidates[0]!, {revision: 1n, label: 'C', preferredTerm: 'C'}]] : []}).stage, 'seeds');
});

test('concept retrieval preparation projects graph and trace source context', () => {
  const edge = {relationAssertionId: 'r', relationRevision: 1n, subjectConceptId: 'c', subjectLabel: '概念', predicateKind: 'related', objectConceptId: 'd', objectLabel: '另一个'};
  const seed = {conceptId: 'c', conceptRevision: 1n, label: '概念', preferredTerm: '概念', matchedBy: ['lexical'], lexicalRank: 1n, vectorRank: null, vectorDistance: null, rrfScore: 1};
  const graph = prepareConceptRetrieval({stage: 'projectGraph', seed_ids: ['c'], edges: [edge]});
  assert.equal(graph.stage, 'graph'); assert.deepEqual(graph.stage === 'graph' ? graph.concept_ids : [], ['c', 'd']);
  const trace = prepareConceptRetrieval({stage: 'projectSources', paper_id: null, seeds: [seed], edges: [{...edge, hop: 1n}], definitions: [source], usages: []});
  assert.equal(trace.stage, 'trace'); assert.equal(trace.stage === 'trace' ? trace.selected_source_count : 0n, 1n);
});
