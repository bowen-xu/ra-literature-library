/** Operations 1-27 of the literature backend acceptance: attachments and reading
 * state, NAL query collections, duplicate review, evidence matrices, derived
 * views, reference records, evidence claims, reading units and the concept
 * search. */
import assert from 'node:assert/strict';
import {anchorId, at, attachmentId, callOp, conceptId, dupCandidateId, itemLeftId, itemRightId, matrixId, mergeOpId, notePageId, projectId, type Runtime} from './literature-backend-harness.mts';
import {LITERATURE_ATTACHMENTS_CAPABILITY, LITERATURE_CONCEPTS_CAPABILITY, LITERATURE_DERIVED_VIEWS_CAPABILITY, LITERATURE_DUPLICATE_REVIEW_CAPABILITY, LITERATURE_EVIDENCE_MATRIX_CAPABILITY, LITERATURE_EVIDENCE_READ_CAPABILITY, LITERATURE_EVIDENCE_WRITE_CAPABILITY, LITERATURE_NAL_QUERY_CAPABILITY, LITERATURE_READING_UNITS_CAPABILITY, LITERATURE_REFERENCE_RECORDS_CAPABILITY} from '../../backend/src/plugin-data-declaration.mts';

export async function checkReadingAndEvidence(runtime: Runtime): Promise<void> {
  const {context, litKey} = runtime;
  // 1. rename_runtime_literature_attachment (+ requestId enforcement + replay + validation)
  const noReqId = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'rename_runtime_literature_attachment', {
    itemId: itemLeftId, attachmentId, displayName: 'Renamed.pdf',
  });
  assert.equal(noReqId.ok, false);
  assert.equal(noReqId.error.code, 'plugin_operation_request_id_required');

  const badName = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'rename_runtime_literature_attachment', {
    itemId: itemLeftId, attachmentId, displayName: '   ',
  }, 'req-rename-bad');
  assert.equal(badName.ok, false);
  assert.equal(badName.error.code, 'attachment_name_invalid');

  const renamed = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'rename_runtime_literature_attachment', {
    itemId: itemLeftId, attachmentId, displayName: '  Renamed.pdf  ',
  }, 'req-rename-1');
  assert.equal(renamed.ok, true, renamed.ok ? '' : JSON.stringify(renamed.error));
  assert.equal(renamed.value, null);
  const renamedReplay = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'rename_runtime_literature_attachment', {
    itemId: itemLeftId, attachmentId, displayName: '  Renamed.pdf  ',
  }, 'req-rename-1');
  assert.equal(renamedReplay.ok, true);

  // 2-3. get & save reading state
  const state0 = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'get_runtime_reading_state', {
    itemId: itemLeftId, attachmentId,
  });
  assert.equal(state0.ok, true);
  assert.equal(state0.value, null);

  const viewStateJson = JSON.stringify({
    schemaVersion: 2, pageIndex: 4, scale: {kind: 'numeric', value: 1.5}, scrollMode: 'vertical', spreadMode: 'none',
  });
  const savedState = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'save_runtime_reading_state', {
    itemId: itemLeftId, attachmentId, pageIndex: 4, zoom: 5.5, viewStateJson,
  }, 'req-state-1');
  assert.equal(savedState.ok, true, savedState.ok ? '' : JSON.stringify(savedState.error));

  const state1 = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'get_runtime_reading_state', {
    itemId: itemLeftId, attachmentId,
  });
  assert.equal(state1.ok, true);
  assert.deepEqual(state1.value, {pageIndex: 4, zoom: 3, viewStateJson});

  // 4-5. is_indexed & index_runtime_attachment_text
  const indexed0 = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'runtime_attachment_is_indexed', {attachmentId});
  assert.equal(indexed0.ok, true);
  assert.equal(indexed0.value, false);

  const indexedWrite = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'index_runtime_attachment_text', {
    itemId: itemLeftId, attachmentId, pages: [{pageIndex: 0, text: 'Quantum entanglement'}, {pageIndex: 1, text: 'Bell inequality'}],
  }, 'req-index-1');
  assert.equal(indexedWrite.ok, true, indexedWrite.ok ? '' : JSON.stringify(indexedWrite.error));

  const indexed1 = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'runtime_attachment_is_indexed', {attachmentId});
  assert.equal(indexed1.ok, true);
  assert.equal(indexed1.value, true);

  // 6-7. read & save NAL query collections (+ CAS conflict)
  const nal0 = await callOp(context, litKey, LITERATURE_NAL_QUERY_CAPABILITY, 'read_runtime_nal_query_collections');
  assert.equal(nal0.ok, true, nal0.ok ? '' : JSON.stringify(nal0.error));
  const initialRev = (nal0.value as {revision: number}).revision;

  const nalSaved = await callOp(context, litKey, LITERATURE_NAL_QUERY_CAPABILITY, 'save_runtime_nal_query_collections', {
    value: {
      definitions: [{
        id: 'q1',
        name: 'Primary Query',
        conditions: [{copula: 'inheritance', subject: {kind: 'variable', name: '$x'}, predicate: {kind: 'concept', id: 'c1'}}],
      }],
      cache: {version: 1},
      legacyImported: true,
    },
    expectedRevision: initialRev,
  }, 'req-nal-1');
  assert.equal(nalSaved.ok, true, nalSaved.ok ? '' : JSON.stringify(nalSaved.error));
  assert.equal((nalSaved.value as {revision: number}).revision, initialRev + 1);

  const nalConflict = await callOp(context, litKey, LITERATURE_NAL_QUERY_CAPABILITY, 'save_runtime_nal_query_collections', {
    value: {definitions: [], cache: null, legacyImported: true},
    expectedRevision: initialRev,
  }, 'req-nal-conflict');
  assert.equal(nalConflict.ok, false);
  assert.equal(nalConflict.error.code, 'invalid_input');
  assert.equal(nalConflict.error.queryErrorKind, 'nal_query_cas_conflict');

  // 8-10. list duplicates, list merge history, decide duplicate
  const dups0 = await callOp(context, litKey, LITERATURE_DUPLICATE_REVIEW_CAPABILITY, 'list_runtime_duplicate_candidates');
  assert.equal(dups0.ok, true, dups0.ok ? '' : JSON.stringify(dups0.error));
  assert.equal((dups0.value as {id: string; confidence: number}[])[0]?.id, dupCandidateId);
  assert.equal((dups0.value as {id: string; confidence: number}[])[0]?.confidence, 0.92);

  const merges = await callOp(context, litKey, LITERATURE_DUPLICATE_REVIEW_CAPABILITY, 'list_runtime_merge_operations');
  assert.equal(merges.ok, true, merges.ok ? '' : JSON.stringify(merges.error));
  assert.equal((merges.value as {id: string}[])[0]?.id, mergeOpId);

  const decided = await callOp(context, litKey, LITERATURE_DUPLICATE_REVIEW_CAPABILITY, 'decide_runtime_duplicate_candidate', {
    candidateId: dupCandidateId, decision: 'keep_both',
  }, 'req-dup-1');
  assert.equal(decided.ok, true, decided.ok ? '' : JSON.stringify(decided.error));

  const dups1 = await callOp(context, litKey, LITERATURE_DUPLICATE_REVIEW_CAPABILITY, 'list_runtime_duplicate_candidates');
  assert.equal(dups1.ok, true);
  assert.deepEqual(dups1.value, []);

  // 11-13. evidence matrices list, cell save/update/conflict, cell list
  const matrices = await callOp(context, litKey, LITERATURE_EVIDENCE_MATRIX_CAPABILITY, 'list_runtime_evidence_matrices', {projectId});
  assert.equal(matrices.ok, true, matrices.ok ? '' : JSON.stringify(matrices.error));
  assert.equal((matrices.value as {id: string}[])[0]?.id, matrixId);

  const savedCell = await callOp(context, litKey, LITERATURE_EVIDENCE_MATRIX_CAPABILITY, 'save_runtime_evidence_matrix_cell', {
    draft: {
      matrixId, paperId: itemLeftId, dimensionId: 'dim-1',
      coverageState: 'populated', coverageNote: 'Verified',
      statements: [{id: 's1', text: 'Uses randomized protocol', epistemicRole: 'source_paraphrase', evidenceAnchorIds: [anchorId]}],
      expectedRevision: null, changeReason: 'initial extraction',
    },
  }, 'req-cell-1');
  assert.equal(savedCell.ok, true, savedCell.ok ? '' : JSON.stringify(savedCell.error));
  const cellId = (savedCell.value as {id: string; revision: number}).id;
  assert.equal((savedCell.value as {revision: number}).revision, 1);

  const cellConflict = await callOp(context, litKey, LITERATURE_EVIDENCE_MATRIX_CAPABILITY, 'save_runtime_evidence_matrix_cell', {
    draft: {
      matrixId, paperId: itemLeftId, dimensionId: 'dim-1',
      coverageState: 'populated', coverageNote: 'Stale',
      statements: [{id: 's1', text: 'Stale', epistemicRole: 'source_paraphrase', evidenceAnchorIds: [anchorId]}],
      expectedRevision: 99, changeReason: 'stale edit',
    },
  }, 'req-cell-conflict');
  assert.equal(cellConflict.ok, false);
  assert.equal(cellConflict.error.code, 'revision_conflict');
  assert.equal(cellConflict.error.currentRevision, 1);

  const cells = await callOp(context, litKey, LITERATURE_EVIDENCE_MATRIX_CAPABILITY, 'list_runtime_evidence_matrix_cells', {matrixId});
  assert.equal(cells.ok, true);
  assert.equal((cells.value as {id: string}[])[0]?.id, cellId);

  // 14-15. derived research views save/update/conflict/list referencing the saved cell revision
  const savedView = await callOp(context, litKey, LITERATURE_DERIVED_VIEWS_CAPABILITY, 'save_runtime_derived_research_view', {
    draft: {
      id: null, projectId, viewKind: 'taxonomy', title: 'Method Taxonomy', scopeNote: 'Scope',
      inputs: [{objectKind: 'matrix_cell', objectId: cellId, objectRevision: 1, selectionReason: 'core evidence'}],
      items: [{id: 'item-1', text: 'Group A uses randomized protocols', epistemicRole: 'synthesis', evidenceAnchorIds: [anchorId], hasConflict: false}],
      reviewState: 'unreviewed', expectedRevision: null, changeReason: 'initial view',
    },
  }, 'req-view-1');
  assert.equal(savedView.ok, true, savedView.ok ? '' : JSON.stringify(savedView.error));
  const viewId = (savedView.value as {id: string; revision: number}).id;
  assert.equal((savedView.value as {revision: number}).revision, 1);

  const updatedView = await callOp(context, litKey, LITERATURE_DERIVED_VIEWS_CAPABILITY, 'save_runtime_derived_research_view', {
    draft: {
      id: viewId, projectId, viewKind: 'taxonomy', title: 'Method Taxonomy v2', scopeNote: 'Scope',
      inputs: [{objectKind: 'matrix_cell', objectId: cellId, objectRevision: 1, selectionReason: 'core evidence'}],
      items: [{id: 'item-1', text: 'Group A uses randomized protocols', epistemicRole: 'synthesis', evidenceAnchorIds: [anchorId], hasConflict: false}],
      reviewState: 'accepted', expectedRevision: 1, changeReason: 'accept taxonomy',
    },
  }, 'req-view-2');
  assert.equal(updatedView.ok, true, updatedView.ok ? '' : JSON.stringify(updatedView.error));
  assert.equal((updatedView.value as {revision: number}).revision, 2);

  const views = await callOp(context, litKey, LITERATURE_DERIVED_VIEWS_CAPABILITY, 'list_runtime_derived_research_views', {projectId});
  assert.equal(views.ok, true);
  assert.equal((views.value as {title: string}[])[0]?.title, 'Method Taxonomy v2');

  // 16-17. reference records save/update/list
  const savedRef = await callOp(context, litKey, LITERATURE_REFERENCE_RECORDS_CAPABILITY, 'save_runtime_reference_record', {
    draft: {
      id: null, citingPaperId: itemLeftId, sourceAnchorId: anchorId,
      rawText: 'Right Paper (2025)',
      fields: [{name: 'title', value: 'Right Paper', sourceKind: 'human', confirmedByUser: true}],
      parseState: 'parsed', identityState: 'matched_existing', matchedItemId: itemRightId,
      semanticState: 'reviewed', usageKind: 'supports', usageSummary: 'Confirms baseline', usageAnchorId: anchorId,
      expectedRevision: null, changeReason: 'initial citation record',
    },
  }, 'req-ref-1');
  assert.equal(savedRef.ok, true, savedRef.ok ? '' : JSON.stringify(savedRef.error));
  assert.equal((savedRef.value as {revision: number; matchedItemId: string}).matchedItemId, itemRightId);

  const refs = await callOp(context, litKey, LITERATURE_REFERENCE_RECORDS_CAPABILITY, 'list_runtime_reference_records', {paperId: itemLeftId});
  assert.equal(refs.ok, true);
  assert.equal((refs.value as {rawText: string}[])[0]?.rawText, 'Right Paper (2025)');

  // 18-23. evidence read + write (claims, sources via core_note_blocks_v1 + core_project_members_v1, links, create-with-evidence)
  const sourcesList = await callOp(context, litKey, LITERATURE_EVIDENCE_READ_CAPABILITY, 'list_runtime_evidence_sources', {projectId});
  assert.equal(sourcesList.ok, true, sourcesList.ok ? '' : JSON.stringify(sourcesList.error));
  assert.equal((sourcesList.value as {anchorId: string; annotationType: string; annotationBody: string}[])[0]?.anchorId, anchorId);
  assert.equal((sourcesList.value as {annotationType: string; annotationBody: string}[])[0]?.annotationType, 'highlight');
  assert.equal((sourcesList.value as {annotationBody: string}[])[0]?.annotationBody, 'Highlighted finding');

  const createdClaim = await callOp(context, litKey, LITERATURE_EVIDENCE_WRITE_CAPABILITY, 'create_runtime_claim_with_evidence', {
    claim: {id: null, projectId, statement: 'Protocol improves reproducibility', epistemicRole: 'synthesis', expectedRevision: null, changeReason: 'initial claim'},
    evidence: {anchorId, stance: 'supports', rationale: 'Direct benchmark measurement'},
  }, 'req-claim-create-1');
  assert.equal(createdClaim.ok, true, createdClaim.ok ? '' : JSON.stringify(createdClaim.error));
  const claimId = (createdClaim.value as {id: string; projectTitle: string; evidenceCount: number}).id;
  assert.equal((createdClaim.value as {projectTitle: string}).projectTitle, 'Literature Backend Test');
  assert.equal((createdClaim.value as {evidenceCount: number}).evidenceCount, 1);

  const updatedClaim = await callOp(context, litKey, LITERATURE_EVIDENCE_WRITE_CAPABILITY, 'save_runtime_evidence_claim', {
    draft: {id: claimId, projectId, statement: 'Protocol significantly improves reproducibility', epistemicRole: 'synthesis', expectedRevision: 1, changeReason: 'refine'},
  }, 'req-claim-update-1');
  assert.equal(updatedClaim.ok, true, updatedClaim.ok ? '' : JSON.stringify(updatedClaim.error));
  assert.equal((updatedClaim.value as {revision: number}).revision, 2);

  const relinked = await callOp(context, litKey, LITERATURE_EVIDENCE_WRITE_CAPABILITY, 'link_runtime_claim_to_anchor', {
    draft: {claimId, anchorId, stance: 'supports', rationale: 'Updated rationale'},
  }, 'req-claim-link-1');
  assert.equal(relinked.ok, true, relinked.ok ? '' : JSON.stringify(relinked.error));
  assert.equal((relinked.value as {rationale: string}).rationale, 'Updated rationale');

  const claimsList = await callOp(context, litKey, LITERATURE_EVIDENCE_READ_CAPABILITY, 'list_runtime_evidence_claims', {projectId});
  assert.equal(claimsList.ok, true);
  assert.equal((claimsList.value as {id: string; revision: number}[])[0]?.revision, 2);

  const claimEvidence = await callOp(context, litKey, LITERATURE_EVIDENCE_READ_CAPABILITY, 'list_runtime_claim_evidence', {claimId});
  assert.equal(claimEvidence.ok, true);
  assert.equal((claimEvidence.value as {source: {anchorId: string}}[])[0]?.source.anchorId, anchorId);

  // 24. save_runtime_evidence_matrix (create + update using core_project_members_v1)
  const savedMatrix = await callOp(context, litKey, LITERATURE_EVIDENCE_MATRIX_CAPABILITY, 'save_runtime_evidence_matrix', {
    draft: {
      id: null, projectId, title: 'Protocol Matrix', paperIds: [itemLeftId, itemRightId],
      dimensions: [{id: 'd1', label: 'Setup'}, {id: 'd2', label: 'Metrics'}],
      expectedRevision: null, changeReason: 'create matrix',
    },
  }, 'req-matrix-save-1');
  assert.equal(savedMatrix.ok, true, savedMatrix.ok ? '' : JSON.stringify(savedMatrix.error));
  assert.equal((savedMatrix.value as {revision: number; title: string}).title, 'Protocol Matrix');

  // 25-26. save & list structured reading units (uses core_projects_v1)
  const savedUnit = await callOp(context, litKey, LITERATURE_READING_UNITS_CAPABILITY, 'save_runtime_structured_reading_unit', {
    draft: {
      id: null, projectId, paperId: itemLeftId, unitKind: 'key_result', title: 'Main Result',
      body: 'Achieves 95% accuracy across benchmarks.', epistemicRole: 'source_paraphrase',
      anchorId, evidenceStance: 'supports', evidenceRationale: 'Table 2', expectedRevision: null, changeReason: 'manual_save',
    },
  }, 'req-unit-save-1');
  assert.equal(savedUnit.ok, true, savedUnit.ok ? '' : JSON.stringify(savedUnit.error));
  assert.equal((savedUnit.value as {projectTitle: string; paperTitle: string; evidenceCount: number}).projectTitle, 'Literature Backend Test');
  assert.equal((savedUnit.value as {paperTitle: string}).paperTitle, 'Left Paper');
  assert.equal((savedUnit.value as {evidenceCount: number}).evidenceCount, 1);
  // Its stored revision is the original canonical snapshot: sorted keys, the revision as an integer.
  const unitId = (savedUnit.value as {id: string}).id;
  assert.deepEqual(await runtime.store.query(db => db.all('select revision, snapshot_json from research_object_revisions where object_kind = ?1 and object_id = ?2', ['reading_unit', unitId])),
    [{revision: 1, snapshot_json: JSON.stringify({
      body: 'Achieves 95% accuracy across benchmarks.', epistemicRole: 'source_paraphrase', id: unitId, paperId: itemLeftId, projectId,
      provenanceKind: 'human_original', revision: 1, title: 'Main Result', unitKind: 'key_result',
    })}]);

  const unitsList = await callOp(context, litKey, LITERATURE_READING_UNITS_CAPABILITY, 'list_runtime_structured_reading_units', {projectId, paperId: itemLeftId});
  assert.equal(unitsList.ok, true);
  assert.equal((unitsList.value as {title: string}[])[0]?.title, 'Main Result');

  // 27. search_runtime_research_concepts
  const concepts = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'search_runtime_research_concepts', {query: 'entangle'});
  assert.equal(concepts.ok, true, concepts.ok ? '' : JSON.stringify(concepts.error));
  assert.equal((concepts.value as {id: string; preferredTerm: {text: string}}[])[0]?.id, conceptId);
  assert.equal((concepts.value as {preferredTerm: {text: string}}[])[0]?.preferredTerm.text, 'Quantum Entanglement');
  // 28-31. Manual knowledge reads over literature tables and the Core project
  // and note-page views: definition claims, object revisions, relation
  // assertions and relation endpoint nodes.
  {
    const guard = await runtime.store.connection();
    try {
      await guard.raw.run("insert into concepts(id,label,explanation,disambiguation,domain,tradition,period,provenance_kind,revision,created_at,updated_at) values('concept-source','Entanglement (old)','Former spelling of the concept','','Physics','','','human_original',1,?1,?1)", [at]);
      // The snapshot is the contract encoding of the merge impact; the identity event list decodes it.
      const seededImpact = {survivor: {id: conceptId, label: 'Entanglement', revision: 1, termCount: 1, definitionCount: 0, sourceCount: 0},
        sources: [{id: 'concept-source', label: 'Entanglement (old)', revision: 1, termCount: 1, definitionCount: 0, sourceCount: 0}], affectedRelationIds: []};
      await guard.raw.run("insert into concept_identity_events(id,operation,survivor_concept_id,source_concept_ids_json,snapshot_json,rationale,created_at) values('identity-1','merge',?1,'[\"concept-source\"]',?2,'synthetic merge',?3)", [conceptId, JSON.stringify(seededImpact), at]);
      await guard.raw.run("insert into concept_identity_mappings(source_concept_id,canonical_concept_id,merge_event_id,created_at) values('concept-source',?1,'identity-1',?2)", [conceptId, at]);
      await guard.raw.run("insert into definition_claims(id,concept_id,statement,scope_note,provenance_kind,epistemic_role,revision,created_at,updated_at) values('def-1',?1,'Non-local correlation.','Human written.','human_original','definition',2,?2,?2),('def-2','concept-source','Former statement.','','human_original','definition',1,?2,?2)", [conceptId, at]);
      await guard.raw.run("insert into research_object_revisions(id,object_kind,object_id,revision,snapshot_json,editor_kind,change_reason,created_at) values('rev-1','definition_claim','def-1',1,?1,'human','manual_create',?2),('rev-2','definition_claim','def-1',2,?3,'human','manual_edit',?2)", [JSON.stringify({statement: 'Draft'}), at, JSON.stringify({statement: 'Non-local correlation.'})]);
      await guard.raw.run("insert into relation_assertions(id,project_id,subject_kind,subject_id,subject_label_snapshot,predicate_kind,object_kind,object_id,object_label_snapshot,scope_note,provenance_kind,epistemic_role,revision,created_at,updated_at) values('rel-1',?1,'concept',?2,'Entanglement','supports','paper',?3,'Left Paper','Table 2','human_original','assertion',1,?4,?4),('rel-2',null,'paper',?3,'Left Paper','discusses','note_page',?5,'Reading Note','','human_original','assertion',3,'2026-12-02T00:00:00.000Z','2026-12-02T00:00:00.000Z')", [projectId, conceptId, itemLeftId, at, notePageId]);
    } finally {
      await guard.close();
    }
  }
  const knowledge = (operation: string, payload: Readonly<Record<string, unknown>>) =>
    callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, operation, payload);

  // 28. list_runtime_definition_claims: a merged source concept's definitions are read through its mapping.
  const definitions = await knowledge('list_runtime_definition_claims', {conceptId: 'concept-source'});
  assert.equal(definitions.ok, true, definitions.ok ? '' : JSON.stringify(definitions.error));
  assert.deepEqual((definitions.value as {id: string; conceptId: string; revision: number; evidenceCount: number}[]).map(claim => [claim.id, claim.conceptId, claim.revision, claim.evidenceCount]),
    [['def-2', 'concept-source', 1, 0], ['def-1', conceptId, 2, 0]]);
  assert.equal((definitions.value as {scopeNote: string}[])[1]?.scopeNote, 'Human written.');

  // 29. list_runtime_research_object_revisions (+ kind validation before any read)
  const unsupported = await knowledge('list_runtime_research_object_revisions', {objectKind: 'note', objectId: 'def-1'});
  assert.equal(unsupported.ok, false);
  assert.equal(unsupported.error.code, 'invalid_input');
  assert.equal(unsupported.error.message, '不支持的研究对象类型');
  const revisions = await knowledge('list_runtime_research_object_revisions', {objectKind: 'definition_claim', objectId: 'def-1'});
  assert.equal(revisions.ok, true, revisions.ok ? '' : JSON.stringify(revisions.error));
  assert.deepEqual((revisions.value as {revision: number; snapshot: {statement: string}; editorKind: string; changeReason: string; createdAt: string}[])
    .map(revision => [revision.revision, revision.snapshot.statement, revision.editorKind, revision.changeReason, revision.createdAt]),
  [[2, 'Non-local correlation.', 'human', 'manual_edit', at], [1, 'Draft', 'human', 'manual_create', at]]);

  // 30. search_runtime_relation_nodes (+ query length validation; every node kind is searched)
  const tooLong = await knowledge('search_runtime_relation_nodes', {query: '关'.repeat(501)});
  assert.equal(tooLong.ok, false);
  assert.equal(tooLong.error.code, 'invalid_input');
  assert.equal(tooLong.error.message, '关系端点检索词过长');
  const entangled = await knowledge('search_runtime_relation_nodes', {query: '  entangle  '});
  assert.equal(entangled.ok, true, entangled.ok ? '' : JSON.stringify(entangled.error));
  // The merged source concept is not offered as an endpoint.
  assert.deepEqual(entangled.value, [{kind: 'concept', id: conceptId, label: 'Entanglement', detail: 'Physics'}]);
  const everyKind = await knowledge('search_runtime_relation_nodes', {query: ''});
  assert.equal(everyKind.ok, true, everyKind.ok ? '' : JSON.stringify(everyKind.error));
  const nodes = everyKind.value as {kind: string; id: string; label: string; detail: string}[];
  assert.deepEqual([...new Set(nodes.map(node => node.kind))], ['concept', 'definition_claim', 'reading_unit', 'paper', 'note_page']);
  assert.deepEqual(nodes.find(node => node.kind === 'note_page'), {kind: 'note_page', id: notePageId, label: 'Reading Note', detail: '笔记页面'});
  assert.deepEqual(nodes.find(node => node.id === 'def-2'), {kind: 'definition_claim', id: 'def-2', label: 'Former statement.', detail: ''});
  assert.deepEqual(nodes.find(node => node.id === itemLeftId), {kind: 'paper', id: itemLeftId, label: 'Left Paper', detail: 'journalArticle'});

  // 31. list_runtime_relation_assertions: by project with the Core project title, or altogether.
  const scoped = await knowledge('list_runtime_relation_assertions', {projectId});
  assert.equal(scoped.ok, true, scoped.ok ? '' : JSON.stringify(scoped.error));
  assert.deepEqual(scoped.value, [{
    id: 'rel-1', projectId, projectTitle: 'Literature Backend Test', subject: {kind: 'concept', id: conceptId, label: 'Entanglement', detail: ''},
    predicateKind: 'supports', object: {kind: 'paper', id: itemLeftId, label: 'Left Paper', detail: ''}, scopeNote: 'Table 2',
    provenanceKind: 'human_original', epistemicRole: 'assertion', revision: 1, evidenceCount: 0, createdAt: at, updatedAt: at,
  }]);
  const everyRelation = await knowledge('list_runtime_relation_assertions', {projectId: null});
  assert.equal(everyRelation.ok, true, everyRelation.ok ? '' : JSON.stringify(everyRelation.error));
  assert.deepEqual((everyRelation.value as {id: string}[]).map(relation => relation.id), ['rel-2', 'rel-1']);
  assert.equal('projectId' in (everyRelation.value as object[])[0]!, false);
}
