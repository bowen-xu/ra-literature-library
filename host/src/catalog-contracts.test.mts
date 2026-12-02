import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash, randomUUID} from 'node:crypto';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {FileBackedCatalogRuntime} from './catalog-runtime.mts';
import {CatalogInputSerde, type CatalogInput} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/catalog/input.js';
import {CatalogOutputSerde, type CatalogOutput} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/catalog/output.js';
import {ConceptRetrievalDecisionV1Serde, ConceptRetrievalInputV1Serde, type ConceptRetrievalDecisionV1, type ConceptRetrievalInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/concept-retrieval.js';
import {ContextMetadataInputV1Serde, type ContextMetadataInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/context-metadata.js';
import {decodePayload, encodePayload} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/paper-context-wire/codec.js';
import {savePlanEncode, type Content, type Pattern, type SavePlan} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/nal-query.js';
import {IndexDecisionV1Serde, IndexInputV1Serde} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/semantic-index/rules.js';
import type {ReferenceRecordDraft} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/reference-records.js';

/** One Core catalog request: inputs and results cross only the SDK codecs. */
async function exchange<K extends CatalogOutput['kind']>(input: CatalogInput, kind: K): Promise<Extract<CatalogOutput, {readonly kind: K}>> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-contract-')), bytes = CatalogInputSerde.encode(input);
  const identity = {packageKey: 'a'.repeat(64), instanceId: randomUUID(), requestId: randomUUID()};
  try {
    await writeFile(path.join(root, 'input.json'), bytes);
    await new FileBackedCatalogRuntime(root).dispatch(input.kind, {relativeHandle: 'input.json', byteSize: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex'), ...identity},
      {relativeHandle: 'result.json', byteSize: 1, sha256: '0'.repeat(64), ...identity});
    const output = CatalogOutputSerde.decode(await readFile(path.join(root, 'result.json'))); assert.equal(output.kind, kind);
    return output as Extract<CatalogOutput, {readonly kind: K}>;
  } finally {await rm(root, {recursive: true, force: true});}
}

const variable: Pattern = {kind: 'variable', name: 'x'}, concept: Pattern = {kind: 'concept', id: 'domain'};
const queryContent = (outputs: readonly string[] | null = ['x']): Content => ({definitions: [{id: 'q', name: '查询', parentId: null, outputVariables: outputs, outputMode: null,
  conditions: [{copula: 'inheritance', subject: variable, predicate: concept}, {kind: 'group', connector: 'disjunction', children: [{copula: 'implication', subject: variable, predicate: concept}]}]}],
  cache: {some: null}, legacyImported: true});

test('NAL query read returns the stored row unchanged and reports structural damage', async () => {
  const read = async (definitionsJson: string, cacheJson: string | null) => (await exchange({kind: 'readNalQueries', row: {revision: 9007199254740993n, definitionsJson, cacheJson, legacyImported: false}}, 'nalQueries')).outcome;
  const definitionsJson = ` \n${savePlanEncode(queryContent()).definitionsJson}\t`;
  assert.deepEqual(await read(definitionsJson, ' {"version":0} '), {status: 'success', row: {revision: 9007199254740993n, definitionsJson, cacheJson: ' {"version":0} ', legacyImported: false}});
  for (const [definitions, cache] of [['[', null], ['{}', null], ['[{"id":"q"}]', null], ['[]', '{']] as const) assert.deepEqual(await read(definitions, cache), {status: 'rejected', reason: {kind: 'invalidStructure'}});
});

test('NAL query save plans the Core bindings and keeps the original rejection order', async () => {
  const save = async (content: SavePlan) => (await exchange({kind: 'prepareNalQuerySave', content}, 'nalQuerySavePlan')).outcome;
  const plan = savePlanEncode(queryContent()); assert.equal(plan.cacheJson, 'null');
  assert.deepEqual(await save(plan), {status: 'planned', plan});
  assert.deepEqual(await save(savePlanEncode(queryContent(['missing']))), {status: 'rejected', reason: {kind: 'invalidOutputVariables'}});
  assert.deepEqual(await save({...plan, definitionsJson: '['}), {status: 'rejected', reason: {kind: 'invalidStructure'}});
  const base = queryContent().definitions[0]!;
  assert.deepEqual(await save(savePlanEncode({...queryContent(), definitions: [{...base, parentId: 'absent'}]})), {status: 'rejected', reason: {kind: 'missingParent'}});
  assert.deepEqual(await save(savePlanEncode({...queryContent(), definitions: [{...base, conditions: []}]})), {status: 'rejected', reason: {kind: 'invalidDefinition'}});
});

test('reference record preparation reads the Core draft envelope and keeps its exact snapshot', async () => {
  const draft: ReferenceRecordDraft = {id: 'record', citingPaperId: 'paper', sourceAnchorId: 'anchor', rawText: ' Raw ', fields: [{name: 'title', value: 'Title', sourceKind: 'human', confirmedByUser: true}],
    parseState: 'parsed', identityState: 'unverified', matchedItemId: null, semanticState: 'unreviewed', usageKind: null, usageSummary: '', usageAnchorId: null, expectedRevision: 9007199254740993n, changeReason: ' edit '};
  const {outcome} = await exchange({kind: 'prepareReferenceRecord', input: {draft}}, 'referenceRecordPreparation');
  if (outcome.status !== 'ready') return assert.fail(JSON.stringify(outcome));
  assert.deepEqual(outcome.plan.draft, draft); assert.equal(outcome.plan.rawText, 'Raw'); assert.equal(outcome.plan.changeReason, 'edit');
  assert.equal(outcome.plan.fieldsJson, '[{"name":"title","value":"Title","sourceKind":"human","confirmedByUser":true}]');
  assert.match(outcome.plan.snapshotJson, /^\{"id":"record","citingPaperId":"paper".*"matchedItemId":null.*"expectedRevision":9007199254740993,"changeReason":" edit "\}$/u);
  assert.deepEqual((await exchange({kind: 'prepareReferenceRecord', input: {draft: {...draft, rawText: ' '}}}, 'referenceRecordPreparation')).outcome, {status: 'rejected', reason: 'invalidFields'});
});

test('context metadata projection binds its CBOR request and emits the original sorted body', async () => {
  const project = async (base: ContextMetadataInputV1['base']) => {
    const cborBase64 = encodePayload({paperId: 'paper', base, creators: [['  机构', 'author']], identifiers: [['doi', 'x'], ['doi', 'x']]}, ContextMetadataInputV1Serde);
    const {outcome} = await exchange({kind: 'projectContextMetadata', input: {cborBase64}}, 'contextMetadata'); assert.equal(outcome.input.cborBase64, cborBase64); return outcome.decision;
  };
  const tail = '"creators":[["  机构","author"]],"identifiers":[["doi","x"],["doi","x"]]';
  assert.deepEqual(await project({title: '题录', year: 9007199254740993n, a: {z: 1n, b: 0.5}}), {status: 'projected', bodyJson: `{"a":{"b":0.5,"z":1},${tail},"title":"题录","year":9007199254740993}`});
  assert.deepEqual(await project(null), {status: 'projected', bodyJson: `{${tail}}`});
  assert.deepEqual(await project([]), {status: 'rejected', reason: 'invalidBase'});
});

async function retrieve(input: ConceptRetrievalInputV1): Promise<ConceptRetrievalDecisionV1> {
  const cborBase64 = encodePayload(input, ConceptRetrievalInputV1Serde), {outcome} = await exchange({kind: 'prepareConceptRetrieval', input: {cborBase64}}, 'conceptRetrieval');
  assert.equal(outcome.input.cborBase64, cborBase64); return decodePayload(outcome.decisionCborBase64, ConceptRetrievalDecisionV1Serde);
}

test('concept retrieval runs every stage over the Core wire payload', async () => {
  const query = await retrieve({stage: 'validateDraft', draft: {clientRequestId: 'request', paperId: null, query: ' graph OR 网络 Ω '}});
  assert.equal(query.stage, 'query'); if (query.stage === 'query') {assert.equal(query.query, 'graph OR 网络 Ω'); assert.equal(query.fts_query, '"graph" OR "OR" OR "网络" OR "Ω"'); assert.match(query.query_sha256, /^[0-9a-f]{64}$/u);}
  assert.equal((await retrieve({stage: 'validateDraft', draft: {clientRequestId: 'request', paperId: null, query: '网'.repeat(2667)}})).stage, 'rejected');
  assert.equal((await retrieve({stage: 'validatePaper', exists: true})).stage, 'paperValidated'); assert.equal((await retrieve({stage: 'validatePaper', exists: false})).stage, 'rejected');
  const ranked = await retrieve({stage: 'rankCandidates', lexical_ids: ['b', 'mixed', 'B'], vector_hits: [{conceptId: 'ignored', subjectRevision: 1n, distanceBits: 0, valid: false}, {conceptId: 'mixed', subjectRevision: 1n, distanceBits: 0x3f000000, valid: true}, {conceptId: 'mixed', subjectRevision: 2n, distanceBits: 0x3f800000, valid: true}]});
  if (ranked.stage !== 'candidates') return assert.fail(ranked.stage);
  assert.deepEqual(ranked.candidates.map(value => [value.conceptId, value.lexicalRank, value.vectorRank, value.vectorRevision]), [['B', 3n, null, null], ['b', 1n, null, null], ['mixed', 2n, 3n, 2n]]);
  const seeds = await retrieve({stage: 'selectSeeds', candidates: ranked.candidates.map(candidate => [candidate, candidate.conceptId === 'mixed' ? {revision: 2n, label: 'Mixed', preferredTerm: 'mixed'} : null] as const)});
  if (seeds.stage !== 'seeds') return assert.fail(seeds.stage);
  assert.deepEqual(seeds.seeds, [{conceptId: 'mixed', conceptRevision: 2n, label: 'Mixed', preferredTerm: 'mixed', matchedBy: ['lexical', 'vector'], lexicalRank: 2n, vectorRank: 3n, vectorDistance: 1, rrfScore: 1 / 62 + 1 / 63}]);
  const edge = {relationAssertionId: 'r', relationRevision: 1n, subjectConceptId: 'mixed', subjectLabel: 'Mixed', predicateKind: 'related_to', objectConceptId: 'Z', objectLabel: 'Z'};
  const graph = await retrieve({stage: 'projectGraph', seed_ids: ['mixed'], edges: [edge]}); if (graph.stage !== 'graph') return assert.fail(graph.stage);
  assert.deepEqual(graph.concept_ids, ['Z', 'mixed']); assert.equal(graph.edges[0]?.hop, 1n);
  const row = {anchorId: 'a', conceptId: 'mixed', conceptLabel: 'Mixed', paperId: 'paper', paperTitle: 'Paper', sourceSubjectId: 's', sourceSubjectRevision: 1n, pageIndex: 0n, pageLabel: null, quoteExact: '原文', text: '定义', detail: '范围'};
  const trace = await retrieve({stage: 'projectSources', paper_id: 'paper', seeds: seeds.seeds, edges: graph.edges, definitions: [row], usages: [{...row, anchorId: 'b', paperId: 'other'}]});
  if (trace.stage !== 'trace') return assert.fail(trace.stage);
  assert.equal(trace.selected_source_count, 2n); assert.equal(trace.external_paper_count, 1n); assert.match(trace.context_text, /\[CN-S1\] 论文：Paper；概念：Mixed；页码：1；来源类型：definition_claim/u);
  assert.equal(trace.config_json, '{"edgeLimit":16,"lexicalLimit":24,"rrfK":60.0,"seedLimit":8,"semanticStatus":"used","sourceLimit":12,"version":"concept-retrieval-v1"}');
});

test('structured validation returns declared rejections and checks portrait quotes', async () => {
  const validate = async (target: 'portrait' | 'overview', value: unknown, evidence = [{citationKey: 'E1', quoteExact: 'first does not match'}, {citationKey: 'E1', quoteExact: 'prefix 原文🙂 suffix'}]) =>
    (await exchange({kind: 'validateStructured', input: {target, candidateJson: JSON.stringify(value), evidence}}, 'structuredValidation')).outcome;
  const portrait = (quote: string) => ({kind: 'paper_portrait_v1', schemaVersion: 1, coverage: 'Selected excerpts only.', claims: ['genre', 'mode', 'paradigm'].map((dimension, index) => ({id: `claim_${index}`, dimension, label: 'Classification', description: 'Grounded description', certainty: 'supported', evidence: [{evidenceItemId: 'E1', quote}]})),
    template: [{id: 'question', title: 'Question', question: 'Which question?', claimIds: ['claim_0']}]});
  const accepted = await validate('portrait', portrait('原文🙂')); assert.equal(accepted.status, 'validated', JSON.stringify(accepted));
  const mismatch = await validate('overview', portrait('原文🙂')); if (mismatch.status !== 'rejected') return assert.fail();
  assert.deepEqual(mismatch.error, {kind: 'validation', detail: {path: '$.kind', message: '内容类型与目标资源不匹配'}});
  const quote = await validate('portrait', portrait('altered')); if (quote.status !== 'rejected' || quote.error.kind !== 'validation') return assert.fail(JSON.stringify(quote));
  assert.equal(quote.error.detail.path, '$.claims[0].evidence[0].quote');
  const unknown = await validate('overview', {kind: 'unknown'}); if (unknown.status !== 'rejected') return assert.fail(); assert.equal(unknown.error.kind, 'invalidInput');
});

test('reading debug records keep exact captured JSON and report damaged text', async () => {
  const read = async (rawRequestJson: string | null, rawResponseJson: string | null) => {const {decision} = await exchange({kind: 'projectReadingHistory', input: {kind: 'debugRecord', row: {turnId: 'turn', rawRequestJson, rawResponseJson}}}, 'readingHistory'); return decision;};
  assert.deepEqual(await read('{"tokens":9007199254740993,"temperature":0.5}', '"text"'), {kind: 'debugRecord', data: {turnId: 'turn', rawRequest: {some: {tokens: 9007199254740993n, temperature: 0.5}}, rawResponse: {some: 'text'}}});
  assert.deepEqual(await read(null, null), {kind: 'debugRecord', data: {turnId: 'turn', rawRequest: null, rawResponse: null}});
  assert.deepEqual(await read('{', null), {kind: 'rejected', message: 'AI 阅读原始请求记录损坏'}); assert.deepEqual(await read(null, 'bad'), {kind: 'rejected', message: 'AI 阅读原始返回记录损坏'});
});

test('semantic index reconciliation completes from the stored vector row', async () => {
  const record = {recordId: 'record', representationId: 'representation', lanceRowId: 'row', inputSha256: 'hash', status: 'running'};
  const cborBase64 = encodePayload({stage: 'reconcileRecord', record, stored: {inputSha256: 'hash', datasetVersion: 3n, vectorNormBits: 1065353216}}, IndexInputV1Serde);
  const {outcome} = await exchange({kind: 'prepareSemanticIndex', input: {cborBase64}}, 'semanticIndex');
  assert.deepEqual(decodePayload(outcome.decisionCborBase64, IndexDecisionV1Serde), {kind: 'reconcile', action: {kind: 'complete', dataset_version: 3n, vector_norm_bits: 1065353216}});
});
