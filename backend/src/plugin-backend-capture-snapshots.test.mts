import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {DataValue, JsonValue, OperationContext} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {createLiteratureEvidenceHandlers} from './plugin-backend-evidence.mts';
import {createLiteratureMergeAndCaptureHandlers} from './plugin-backend-merge-capture.mts';
import {createLiteratureNalAndConceptHandlers} from './plugin-backend-nal-concepts.mts';

const text = (value: string): DataValue => ({kind: 'text', value});
const int = (value: bigint): DataValue => ({kind: 'integer', value});
const nil: DataValue = {kind: 'null', value: null};
type Answer = readonly (readonly DataValue[])[] | ((args: readonly DataValue[]) => readonly (readonly DataValue[])[]);
type Call = {readonly kind: 'read' | 'write'; readonly target: string; readonly args: readonly DataValue[]};
/** A backend turn with fixed statement answers; an answer may depend on the arguments. */
function run(operation: string, payload: JsonValue, answers: Readonly<Record<string, Answer>> = {}) {
  const calls: Call[] = [], participants: string[] = [];
  const context: OperationContext = {
    operation, access: 'write', payload,
    async read(statement, args = []) {calls.push({kind: 'read', target: statement, args}); const answer = answers[statement] ?? []; return typeof answer === 'function' ? answer(args) : answer;},
    async write(statement, args = []) {calls.push({kind: 'write', target: statement, args}); return 1n;},
    async notifyDelete() {return 0n;},
    async callParticipant(participant, action) {participants.push(`${participant}.${action}`); return {};},
  };
  return {context, calls, participants};
}
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gu;
const textOf = (value: DataValue | undefined): string => {
  assert.ok(value?.kind === 'text', 'a text parameter');
  return value.value.replace(UUID, '<uuid>');
};
interface StoredRevision {
  readonly kind: string; readonly id: string; readonly revision: string; readonly snapshot: string; readonly editor: string; readonly reason: string;
}
/** Each revision the turn stored, as `research_object_revisions` keeps it: kind, object, revision, snapshot, editor, reason. */
const revisions = (calls: readonly Call[]): StoredRevision[] => calls
  .filter(call => call.kind === 'write' && call.target === 'concepts-revision-insert')
  .map(call => ({kind: textOf(call.args[1]), id: textOf(call.args[2]), revision: `${call.args[3]?.kind}:${String(call.args[3]?.value)}`, snapshot: textOf(call.args[4]), editor: textOf(call.args[5]), reason: textOf(call.args[6])}));
/** An expected snapshot is spelled in the stored key order; integers are written as integers. */
const stored = (value: object): string => JSON.stringify(value);
const outline = (saved: readonly StoredRevision[]) => saved.map(revision => [revision.kind, revision.id, revision.revision, revision.editor, revision.reason]);

const at = '2026-12-04T10:00:00.000Z';
const termRow = [text('term-1'), text('Entanglement'), text('entanglement'), text('en'), text('human_original'), int(1n), text(at), text(at)];
const mainRow = [text('Entanglement'), text('Non-local correlation'), text(''), text('Physics'), text(''), text(''), text('human_original'), int(1n), int(0n), int(0n), text(at), text(at)];
const termSnapshot = {createdAt: at, id: 'term-1', language: 'en', normalizedText: 'entanglement', provenanceKind: 'human_original', revision: 1, text: 'Entanglement', updatedAt: at};
const conceptReads = {'concepts-term-read': [termRow], 'concepts-main': [mainRow], 'concepts-terms': [[text('term-1'), text('preferred')]]} as const;

test('a saved concept stores its term and concept revisions in the original contract encoding', async () => {
  const turn = run('save_runtime_research_concept', {draft: {label: 'Entanglement', explanation: 'Non-local correlation', preferredTerm: 'Entanglement', language: 'en'}}, {
    'concepts-name-available': [[int(0n)]], ...conceptReads,
  });
  await createLiteratureNalAndConceptHandlers().save_runtime_research_concept!(turn.context);
  const saved = revisions(turn.calls);
  assert.deepEqual(outline(saved), [['term', '<uuid>', 'integer:1', 'human', 'manual_create'], ['concept', '<uuid>', 'integer:1', 'human', 'manual_create']]);
  assert.equal(saved[0]!.snapshot, stored(termSnapshot));
  assert.equal(saved[1]!.snapshot, stored({
    createdAt: at, definitionCount: 0, disambiguation: '', domain: 'Physics', explanation: 'Non-local correlation', id: '<uuid>', label: 'Entanglement', period: '',
    preferredTerm: termSnapshot, provenanceKind: 'human_original', revision: 1, sourceCount: 0, terms: [termSnapshot], tradition: '', updatedAt: at,
  }));
  assert.deepEqual(turn.participants, ['core.ai.indexRepresentation']);
});

test('a captured usage stores four revisions in the original contract encoding; the usage keeps its term object and omits an empty option', async () => {
  const usageRow = [nil, text('term-1'), text('concept-1'), text('anchor-1'), text('paper-1'), text('Left Paper'), text('attachment-1'), text('a'.repeat(64)), int(4n), nil,
    text('Key finding'), text('used here'), text('human_original'), int(1n), text(at), text(at)];
  const draft = {anchorId: 'anchor-1', termText: 'Entanglement', language: 'en', usageText: 'used here',
    resolution: {kind: 'create_new', concept: {label: 'Entanglement', explanation: 'Non-local correlation'}, definitionStatement: 'A definition.'}};
  const turn = run('capture_runtime_research_concept_usage', {draft}, {
    'concept-capture-anchor-quote': [[text('Key finding')]], 'concepts-name-available': [[int(0n)]], 'kp-term-usage-lookup': [],
    // Each row answers with the identifier the handler generated for it.
    'kp-term-usage-read': (args: readonly DataValue[]) => [[args[0]!, ...usageRow.slice(1)]],
    'kp-definition-read': (args: readonly DataValue[]) => [[args[0]!, text('concept-1'), text('A definition.'), text(''), text('human_original'), text('definition'), int(1n), int(1n), text(at), text(at)]],
    ...conceptReads,
  });
  const captured = await createLiteratureMergeAndCaptureHandlers().capture_runtime_research_concept_usage!(turn.context) as {usage: {termId: string; conceptId: string | null}};
  const storedRevisions = revisions(turn.calls);
  assert.deepEqual(outline(storedRevisions), [
    ['term', '<uuid>', 'integer:1', 'human', 'manual_create'], ['concept', '<uuid>', 'integer:1', 'human', 'selection_capture'],
    ['definition_claim', '<uuid>', 'integer:1', 'human', 'selection_capture'], ['term_usage', '<uuid>', 'integer:1', 'human', 'selection_capture'],
  ]);
  assert.equal(storedRevisions[0]!.snapshot, stored(termSnapshot));
  assert.equal(storedRevisions[1]!.snapshot, stored({
    createdAt: at, definitionCount: 0, disambiguation: '', domain: 'Physics', explanation: 'Non-local correlation', id: '<uuid>', label: 'Entanglement', period: '',
    preferredTerm: termSnapshot, provenanceKind: 'human_original', revision: 1, sourceCount: 0, terms: [termSnapshot], tradition: '', updatedAt: at,
  }));
  assert.equal(storedRevisions[2]!.snapshot, stored({
    conceptId: 'concept-1', createdAt: at, epistemicRole: 'definition', evidenceCount: 1, id: '<uuid>', provenanceKind: 'human_original', revision: 1, scopeNote: '', statement: 'A definition.', updatedAt: at,
  }));
  // The page had no label: it is left out, not stored as null.
  assert.equal(storedRevisions[3]!.snapshot, stored({
    anchorId: 'anchor-1', attachmentId: 'attachment-1', conceptId: 'concept-1', contentSha256: 'a'.repeat(64), createdAt: at, id: '<uuid>', pageIndex: 4,
    paperId: 'paper-1', paperTitle: 'Left Paper', provenanceKind: 'human_original', quoteExact: 'Key finding', revision: 1, term: termSnapshot, updatedAt: at, usageText: 'used here',
  }));
  // The reply keeps the flat usage the frontend reads.
  assert.deepEqual([captured.usage.termId, captured.usage.conceptId], ['term-1', 'concept-1']);
});

test('an unresolved usage stores a usage snapshot without a concept, and no concept or definition revision', async () => {
  const usageRow = [nil, text('term-1'), nil, text('anchor-1'), text('paper-1'), text('Left Paper'), text('attachment-1'), text('a'.repeat(64)), int(4n), text('p. 5'),
    text('Key finding'), text('Key finding'), text('human_original'), int(1n), text(at), text(at)];
  const turn = run('capture_runtime_research_concept_usage', {draft: {anchorId: 'anchor-1', termText: 'Entanglement', language: 'en', resolution: {kind: 'unresolved'}}}, {
    'concept-capture-anchor-quote': [[text('Key finding')]], 'kp-term-usage-lookup': [],
    'kp-term-usage-read': (args: readonly DataValue[]) => [[args[0]!, ...usageRow.slice(1)]], ...conceptReads,
  });
  await createLiteratureMergeAndCaptureHandlers().capture_runtime_research_concept_usage!(turn.context);
  const storedRevisions = revisions(turn.calls);
  assert.deepEqual(storedRevisions.map(revision => revision.kind), ['term', 'term_usage']);
  const usage = JSON.parse(storedRevisions[1]!.snapshot) as Record<string, unknown>;
  assert.deepEqual(Object.keys(usage), ['anchorId', 'attachmentId', 'contentSha256', 'createdAt', 'id', 'pageIndex', 'pageLabel', 'paperId', 'paperTitle', 'provenanceKind', 'quoteExact', 'revision', 'term', 'updatedAt', 'usageText']);
  assert.deepEqual([usage.pageLabel, usage.term], ['p. 5', termSnapshot]);
});

test('a saved structured reading unit stores its revision with sorted keys, as the original Core writer did', async () => {
  const unitRow = [nil, nil, nil, nil, nil, text('approach'), text('Method'), text('Steps.'), text('human_original'), text('source_paraphrase'), int(1n), int(0n), text(at), text(at)];
  const turn = run('save_runtime_structured_reading_unit', {draft: {
    id: null, projectId: 'project-1', paperId: 'paper-1', unitKind: 'approach', title: ' Method ', body: 'Steps.', epistemicRole: 'source_paraphrase', expectedRevision: null,
  }}, {
    'reading-units-read': (args: readonly DataValue[]) => [[args[0]!, ...unitRow.slice(1)]], 'reading-units-template-read': [],
  });
  await createLiteratureEvidenceHandlers().save_runtime_structured_reading_unit!(turn.context);
  const storedRevisions = turn.calls.filter(call => call.kind === 'write' && call.target === 'research-revision-insert');
  assert.deepEqual(storedRevisions.map(call => [textOf(call.args[1]), textOf(call.args[2]), `${call.args[3]?.kind}:${String(call.args[3]?.value)}`, textOf(call.args[5])]),
    [['reading_unit', '<uuid>', 'integer:1', 'human']]);
  // The original keeps the draft's paper and project and the normalized title.
  assert.equal(textOf(storedRevisions[0]!.args[4]), stored({
    body: 'Steps.', epistemicRole: 'source_paraphrase', id: '<uuid>', paperId: 'paper-1', projectId: 'project-1', provenanceKind: 'human_original', revision: 1, title: 'Method', unitKind: 'approach',
  }));
});
