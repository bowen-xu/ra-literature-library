import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import {FileBackedCatalogRuntime, CatalogRuntimeError, catalogOutput, createFileBackedCatalogHandler} from './catalog-runtime.mts';
import {CatalogInputSerde, type CatalogInput} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/catalog/input.js';
import {CatalogOutputSerde, type CatalogOutput} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/catalog/output.js';

const ref = (handle: string, input: string, packageKey: string, instanceId: string, requestId: string) => ({relativeHandle: handle, byteSize: Buffer.byteLength(input), sha256: createHash('sha256').update(input).digest('hex'), packageKey, instanceId, requestId});

test('file-backed catalog runtime validates input snapshots and writes dispatcher results', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-catalog-')), packageKey = 'package', instanceId = randomUUID(), requestId = randomUUID(), input = JSON.stringify({kind: 'prepareLiteratureLifecycle', request: {kind: 'trashMany', itemIds: ['b', 'a', 'b']}});
  await writeFile(path.join(root, 'input.json'), input); const runtime = new FileBackedCatalogRuntime(root), output = await runtime.dispatch('prepareLiteratureLifecycle', ref('input.json', input, packageKey, instanceId, requestId), {...ref('result.json', '', packageKey, instanceId, requestId), byteSize: 1, sha256: '0'.repeat(64)});
  assert.equal(output.relativeHandle, 'result.json'); assert.ok(output.byteSize > 0); assert.equal(output.packageKey, packageKey);
  const wire = CatalogOutputSerde.decode(await readFile(path.join(root, output.relativeHandle)));
  assert.deepEqual(wire, {kind: 'literatureLifecyclePreparation', outcome: {status: 'ready', request: {kind: 'trashMany', itemIds: ['b', 'a', 'b']}, trashItemIds: ['a', 'b']}});
});

test('catalog output adapter covers every migrated operation tag', () => {
  const expected = {
    bibliographySearch: 'bibliographySearch', planBibliographyCandidates: 'bibliographyCandidates', plan: 'plan', select: 'selection', project: 'projection',
    prepareSave: 'savePlan', readNalQueries: 'nalQueries', prepareNalQuerySave: 'nalQuerySavePlan', prepareNalBootstrapProbes: 'nalBootstrapProbes', prepareNalBootstrap: 'nalBootstrapPlan',
    validateNalAnnotation: 'nalAnnotationValidation', prepareNalAnnotation: 'nalAnnotationPreparation', prepareNalMutation: 'nalMutationPreparation', projectDuplicateCandidates: 'duplicateCandidates', projectMergeOperations: 'mergeOperations',
    prepareDuplicateDecision: 'duplicateDecisionPreparation', finishDuplicateDecision: 'duplicateDecisionCompletion', prepareDuplicateUndo: 'duplicateUndoPreparation', prepareDuplicateMerge: 'duplicateMergePreparation',
    prepareLiteratureLifecycle: 'literatureLifecyclePreparation', prepareTrashCleanup: 'trashCleanupPreparation', prepareMetadata: 'metadataPreparation', prepareBibtex: 'bibtexPreparation', projectImportJobs: 'importJobsProjection',
    doiPreview: 'doiPreview', prepareReferenceRecord: 'referenceRecordPreparation', validateEvidenceMatrix: 'evidenceMatrixValidation', decideDerivedView: 'derivedViewDecision', validateEvidenceWrite: 'evidenceWriteDecision',
    prepareLiteratureAttachment: 'literatureAttachmentPreparation', preparePdfImportHeader: 'pdfImportHeaderPreparation', decodePdfImportCandidate: 'pdfImportCandidateDecoded', prepareResearchConcept: 'researchConceptPreparation', prepareReadingUnit: 'readingUnitPreparation',
    validateStructured: 'structuredValidation', selectUnreviewedFields: 'unreviewedFields', validateEditableTemplate: 'editableTemplate', preparePaperContext: 'paperContext', decidePaperRetrievalTrace: 'paperRetrievalTrace', prepareConceptRetrieval: 'conceptRetrieval',
    prepareSemanticIndex: 'semanticIndex', projectContextMetadata: 'contextMetadata', projectAnalysisHistory: 'analysisHistory', decideAnalysisWorkflow: 'analysisWorkflow', prepareBrowserCapture: 'browserCapture', projectReadingHistory: 'readingHistory', preparePaperConfirmation: 'paperConfirmation',
  } as const;
  for (const [operation, kind] of Object.entries(expected)) assert.equal(catalogOutput(operation, {operation}, {result: operation}).kind, kind, operation);
  assert.throws(() => catalogOutput('unknown', null, null), error => error instanceof CatalogRuntimeError && error.code === 'dispatch');
});

test('catalog output serialization retains BigInt wire values', () => {
  const output = catalogOutput('projectImportJobs', {kind: 'get', id: 'job'}, {
    status: 'success', result: {kind: 'job', job: {id: 'job', state: 'running', sourceKind: 'bibtex', totalCount: 2n,
      completedCount: 1n, cancellationRequested: false, results: [{inputLabel: 'label', rawInput: 'raw', state: 'imported', itemId: null, errorMessage: null}], createdAt: 'created', updatedAt: 'updated'}},
  });
  const roundTrip = CatalogOutputSerde.decode(CatalogOutputSerde.encode(output as Parameters<typeof CatalogOutputSerde.encode>[0]));
  const decoded = roundTrip as {readonly kind: string; readonly outcome: {readonly result?: {readonly job?: {readonly totalCount?: bigint}}}};
  assert.equal(decoded.kind, 'importJobsProjection'); assert.equal(decoded.outcome.result?.job?.totalCount, 2n);
});

test('file-backed catalog runtime unwraps Core catalog envelopes before dispatch', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-catalog-'));
  const packageKey = 'a'.repeat(64), instanceId = randomUUID(), requestId = randomUUID();
  const input = {kind: 'prepareSave', input: {
    doi: {display: '10.1000/synthetic', normalized: '10.1000/synthetic'},
    draft: {id: null, itemType: 'journalArticle', title: 'Envelope save', abstractText: '', issuedYear: 2026,
      containerTitle: '', conferenceName: '', proceedingsTitle: '', place: '', volume: '', issue: '', pages: '', doi: '10.1000/synthetic',
      url: '', language: 'en', bibtexKey: 'envelope', rawBibtex: null, creators: [], tags: [], sourceKind: 'electron-test'},
  }};
  const bytes = Buffer.from(JSON.stringify(input));
  await writeFile(path.join(root, `catalog-input-${requestId}.json`), bytes);
  const runtime = new FileBackedCatalogRuntime(root);
  const result = await runtime.dispatch('prepareSave', {
    relativeHandle: `catalog-input-${requestId}.json`, byteSize: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex'),
    packageKey, instanceId, requestId,
  }, {relativeHandle: `catalog-result-${requestId}.json`, byteSize: 1, sha256: '0'.repeat(64), packageKey, instanceId, requestId});
  assert.ok(result.byteSize > 0);
  const output = CatalogOutputSerde.decode(await readFile(path.join(root, result.relativeHandle)));
  assert.equal(output.kind, 'savePlan');
  if (output.kind === 'savePlan') assert.equal(output.outcome.kind, 'planned');
  await rm(root, {recursive: true, force: true});
});

test('file-backed catalog runtime rejects path traversal and corrupted input', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-catalog-')), runtime = new FileBackedCatalogRuntime(root), base = {relativeHandle: '../input.json', byteSize: 1, sha256: '0'.repeat(64), packageKey: 'package', instanceId: randomUUID(), requestId: randomUUID()};
  await assert.rejects(() => runtime.dispatch('prepareLiteratureLifecycle', base, {...base, relativeHandle: 'result.json'}), (error: unknown) => error instanceof CatalogRuntimeError && error.code === 'invalid_handle');
});

test('file-backed catalog runtime exposes the host catalog handler with protocol result handles', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-catalog-')), packageKey = 'package', instanceId = randomUUID(), requestId = randomUUID(), input = JSON.stringify({kind: 'prepareLiteratureLifecycle', request: {kind: 'trashMany', itemIds: ['b', 'a']}});
  await writeFile(path.join(root, 'catalog-input-test.json'), input); const runtime = new FileBackedCatalogRuntime(root), handler = createFileBackedCatalogHandler(runtime);
  const result = await handler('prepareLiteratureLifecycle', ref('catalog-input-test.json', input, packageKey, instanceId, requestId));
  assert.equal(result.relativeHandle, `catalog-result-${requestId}.json`); assert.equal(result.requestId, requestId); assert.ok(result.byteSize > 0);
});

/** Stage an input exactly as Core does and decode the result exactly as Core does. */
async function exchange(input: CatalogInput): Promise<CatalogOutput> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-catalog-')), requestId = randomUUID(), bytes = CatalogInputSerde.encode(input);
  try {
    await writeFile(path.join(root, 'input.json'), bytes);
    const identity = {packageKey: 'a'.repeat(64), instanceId: randomUUID(), requestId};
    await new FileBackedCatalogRuntime(root).dispatch(input.kind, {relativeHandle: 'input.json', byteSize: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex'), ...identity},
      {relativeHandle: 'result.json', byteSize: 1, sha256: '0'.repeat(64), ...identity});
    return CatalogOutputSerde.decode(await readFile(path.join(root, 'result.json')));
  } finally {await rm(root, {recursive: true, force: true});}
}

test('zero affected rows on the wire are a missing duplicate candidate, not an applied decision', async () => {
  const finish = async (affectedRows: bigint) => {const output = await exchange({kind: 'finishDuplicateDecision', input: {request: {candidateId: 'candidate', decision: 'ignored'}, affectedRows}}); return output.kind === 'duplicateDecisionCompletion' ? output.outcome.kind : output.kind;};
  assert.equal(await finish(0n), 'rejected'); assert.equal(await finish(1n), 'applied');
});

test('zero affected rows on the wire are a missing import job, not a completed cancellation', async () => {
  const cancel = async (affectedRows: bigint) => {const output = await exchange({kind: 'projectImportJobs', input: {kind: 'cancel', affectedRows}}); return output.kind === 'importJobsProjection' ? output.outcome.status : output.kind;};
  assert.equal(await cancel(0n), 'notFound'); assert.equal(await cancel(1n), 'success');
});

test('bibliography flags stored as integer zero stay false', async () => {
  const text = (value: string) => ({kind: 'text', value} as const), flag = (value: bigint) => ({kind: 'integer', value} as const), empty = {kind: 'null', value: null} as const;
  const output = await exchange({kind: 'bibliographySearch', input: {phase: 'project', rows: {rows: [[text('item'), text('Title'), empty, text(''), text(''), text(''), flag(0n), flag(1n), empty]]}}});
  assert.equal(output.kind, 'bibliographySearch');
  if (output.kind !== 'bibliographySearch' || output.decision.kind !== 'hits') return assert.fail(JSON.stringify(output));
  assert.equal(output.decision.hits[0]?.hasPdf, false); assert.equal(output.decision.hits[0]?.hasEvidence, true);
});

test('an omitted parse run is absent when reading history compares its frozen sources', async () => {
  const workflow = {id: 'workflow', activeClientRequestId: null, conversationId: null, paperId: 'paper', contextSnapshotId: 'snapshot', status: 'completed', providerId: 'provider', modelId: 'model',
    reasoningEffort: null, promptSetVersion: '1', activeTurnKind: null, revision: 1n, supersedesWorkflowId: null, createdAt: '1', updatedAt: '2', completedAt: null, turns: []};
  const status = {attachmentId: 'attachment', displayName: 'a.pdf', contentSha256: 'b'.repeat(64), parseRunId: null, parseStatus: 'available'};
  const output = await exchange({kind: 'projectReadingHistory', input: {kind: 'bootstrapSnapshot', statuses: [status], workflow, attachments: []}});
  if (output.kind !== 'readingHistory' || output.decision.kind !== 'bootstrap') return assert.fail(output.kind);
  assert.equal(output.decision.options.defaultKind, 'structured_history');
});

test('file-backed catalog runtime rejects a payload for another operation', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-catalog-')), bytes = CatalogInputSerde.encode({kind: 'prepareTrashCleanup'});
  try {
    await writeFile(path.join(root, 'input.json'), bytes);
    const identity = {packageKey: 'a'.repeat(64), instanceId: randomUUID(), requestId: randomUUID()}, input = {relativeHandle: 'input.json', byteSize: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex'), ...identity};
    await assert.rejects(() => new FileBackedCatalogRuntime(root).dispatch('plan', input, {...input, relativeHandle: 'result.json'}), (cause: unknown) => cause instanceof CatalogRuntimeError && cause.code === 'input_mismatch');
  } finally {await rm(root, {recursive: true, force: true});}
});
