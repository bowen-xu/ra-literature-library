/** Operations 28-47 of the literature backend acceptance: the catalog and its
 * lifecycle, the bibliography reads the writing package consumes, metadata,
 * attachments, trash, concepts, the NAL network, PDF import and attachment,
 * the DOI metadata preview, concept usage and a duplicate merge with undo. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {anchorId, at, attachmentId, callOp, conceptId, contentSha, itemLeftId, itemMergedId, itemRightId, notePageId, projectId, uuid, type Profile, type Runtime} from './literature-backend-harness.mts';
import {LITERATURE_ATTACHMENTS_CAPABILITY, LITERATURE_BIBLIOGRAPHY_CAPABILITY, LITERATURE_CATALOG_READ_CAPABILITY, LITERATURE_CATALOG_SAVE_CAPABILITY, LITERATURE_CONCEPTS_CAPABILITY, LITERATURE_DOI_PREVIEW_CAPABILITY, LITERATURE_DUPLICATE_MERGE_CAPABILITY, LITERATURE_DUPLICATE_UNDO_CAPABILITY, LITERATURE_IMPORT_JOBS_CAPABILITY, LITERATURE_LIFECYCLE_CAPABILITY, LITERATURE_METADATA_CAPABILITY, LITERATURE_NAL_ANNOTATION_CAPABILITY, LITERATURE_NAL_BOOTSTRAP_CAPABILITY, LITERATURE_NAL_MUTATION_CAPABILITY, LITERATURE_PDF_IMPORT_CAPABILITY} from '../../backend/src/plugin-data-declaration.mts';

export async function checkCatalogAndOperations(runtime: Runtime, profile: Profile): Promise<void> {
  const {store, context, litKey} = runtime;
  const {root, revealedPaths} = profile;
  // 28-32. catalog save (core.tags), list/get (core_tags_v1 + core_content_objects_v1 + core_project_members_v1),
  // lifecycle (archive/restore/trash/restoreTrash/setProjects via core.project-members), import-jobs (bibtex/list/get)
  const savedItem = await callOp(context, litKey, LITERATURE_CATALOG_SAVE_CAPABILITY, 'save_runtime_literature_item', {
    draft: {
      id: null, itemType: 'journalArticle', title: 'Quantum Information Theory', abstractText: 'Survey',
      issuedYear: 2026, containerTitle: 'Nature Physics', conferenceName: '', proceedingsTitle: '',
      place: '', volume: '22', issue: '1', pages: '1-12', doi: 'https://doi.org/10.1038/s41567-026-0001-x',
      url: '', language: 'en', bibtexKey: 'qit2026', rawBibtex: null,
      creators: [{familyName: 'Bell', givenName: 'John', literalName: '', role: 'author'}],
      tags: ['Quantum', 'Theory'], sourceKind: 'user',
    },
  }, 'req-catalog-save-1');
  assert.equal(savedItem.ok, true, savedItem.ok ? '' : JSON.stringify(savedItem.error));
  const newItemId = (savedItem.value as {id: string; doi: string; tags: string[]}).id;
  assert.equal((savedItem.value as {doi: string}).doi, '10.1038/s41567-026-0001-x');
  assert.deepEqual((savedItem.value as {tags: string[]}).tags, ['Quantum', 'Theory']);

  const setProj = await callOp(context, litKey, LITERATURE_LIFECYCLE_CAPABILITY, 'apply_runtime_literature_lifecycle', {
    request: {kind: 'setProjects', itemId: newItemId, projectIds: [projectId]},
  }, 'req-lifecycle-projects-1');
  assert.equal(setProj.ok, true, setProj.ok ? '' : JSON.stringify(setProj.error));

  const fetchedItem = await callOp(context, litKey, LITERATURE_CATALOG_READ_CAPABILITY, 'get_runtime_literature_item', {id: newItemId});
  assert.equal(fetchedItem.ok, true, fetchedItem.ok ? '' : JSON.stringify(fetchedItem.error));
  assert.deepEqual((fetchedItem.value as {projectIds: string[]}).projectIds, [projectId]);

  const searched = await callOp(context, litKey, LITERATURE_CATALOG_READ_CAPABILITY, 'list_runtime_literature', {query: '2026'});
  assert.equal(searched.ok, true, searched.ok ? '' : JSON.stringify(searched.error));
  assert.equal((searched.value as {id: string}[]).some(item => item.id === newItemId), true);

  // Cross-plugin bibliography reads, consumed by the writing package.
  const bib = (operation: string, payload: Readonly<Record<string, unknown>>, requestId?: string) =>
    callOp(context, litKey, LITERATURE_BIBLIOGRAPHY_CAPABILITY, operation, payload, requestId);
  const bibItem = await bib('read_runtime_bibliography_item', {id: itemLeftId});
  assert.equal(bibItem.ok, true);
  assert.equal((bibItem.value as {title: string}).title, 'Left Paper');
  const archivedItem = await bib('read_runtime_bibliography_item', {id: itemMergedId});
  assert.equal(archivedItem.ok, false);
  assert.equal((archivedItem.error as {code: string}).code, 'not_found');
  const keys = JSON.stringify([{
    literature_item_id: itemRightId, bound_key: 'right2026', first_imported_key: null, imported_keys_search_text: 'right paper 2026',
  }]);
  const hits = await bib('search_runtime_bibliography_citations', {keys, projectOnly: false, project: projectId, query: 'PAPER'});
  assert.equal(hits.ok, true, hits.ok ? '' : JSON.stringify(hits.error));
  // The original projection keeps the two keys apart: the item's own BibTeX
  // key, and the key the writing project bound or first imported.
  assert.deepEqual(hits.value, [{
    literatureItemId: itemRightId, title: 'Right Paper', issuedYear: null, containerTitle: '', importedKey: '',
    firstAuthor: '', hasPdf: false, hasEvidence: false, citationKey: 'right2026',
  }, {
    literatureItemId: itemLeftId, title: 'Left Paper', issuedYear: null, containerTitle: '', importedKey: '',
    firstAuthor: '', hasPdf: true, hasEvidence: true, citationKey: null,
  }]);
  const search = (projectOnly: boolean, project: string, query: string, searchKeys = '[]') =>
    bib('search_runtime_bibliography_citations', {keys: searchKeys, projectOnly, project, query});
  // Both fixture items are members of the fixture project; another project
  // restricts the result through Core's project-members view.
  const otherProject = await search(true, 'dddddddd-0000-4000-8000-dddddddddddd', 'paper');
  assert.equal(otherProject.ok, true, otherProject.ok ? '' : JSON.stringify(otherProject.error));
  assert.deepEqual(otherProject.value, []);
  const memberProject = await search(true, projectId, 'paper');
  assert.deepEqual((memberProject.value as {literatureItemId: string}[]).map(hit => hit.literatureItemId), [itemLeftId, itemRightId]);
  // An imported-keys search text is searched like the title. The item saved
  // above matches by its own title.
  const byImportedText = await search(false, projectId, '2026', keys);
  assert.deepEqual((byImportedText.value as {literatureItemId: string}[]).map(hit => hit.literatureItemId), [itemRightId, newItemId]);
  const absent = await search(false, projectId, 'absent title');
  assert.equal(absent.ok, true, absent.ok ? '' : JSON.stringify(absent.error));
  assert.deepEqual(absent.value, []);
  // The matching plan stays in this package: an exact DOI wins, a title match
  // follows, and an unknown DOI falls back to the title.
  const candidates = (doi: string, title: string) => bib('read_runtime_bibliography_candidates', {doi, title});
  assert.deepEqual((await candidates('10.1038/s41567-026-0001-x', 'Another Title')).value, {ids: [newItemId], exactDoi: true});
  assert.deepEqual((await candidates('', 'Left Paper')).value, {ids: [itemLeftId], exactDoi: false});
  assert.deepEqual((await candidates('10.9999/unknown', ' left paper ')).value, {ids: [itemLeftId], exactDoi: false});
  assert.deepEqual((await candidates('', 'Absent Title')).value, {ids: [], exactDoi: false});
  assert.equal((await candidates('', '')).ok, true);
  assert.equal((await bib('read_runtime_bibliography_candidates', {query: 'doi', parameter: '10.1038/s41567-026-0001-x'})).ok, false);
  assert.equal((await bib('read_runtime_bibliography_imported_key', {id: itemLeftId})).value, null);
  assert.equal((await bib('read_runtime_bibliography_source_exists', {id: itemLeftId})).value, true);
  assert.equal((await bib('read_runtime_bibliography_source_exists', {id: itemMergedId})).value, false);
  assert.equal((await bib('read_runtime_bibliography_source_exists', {id: 'missing'})).value, false);

  const archived = await callOp(context, litKey, LITERATURE_LIFECYCLE_CAPABILITY, 'apply_runtime_literature_lifecycle', {
    request: {kind: 'archive', itemId: newItemId},
  }, 'req-lifecycle-archive-1');
  assert.equal(archived.ok, true);
  const restored = await callOp(context, litKey, LITERATURE_LIFECYCLE_CAPABILITY, 'apply_runtime_literature_lifecycle', {
    request: {kind: 'restore', itemId: newItemId},
  }, 'req-lifecycle-restore-1');
  assert.equal(restored.ok, true);

  const bibJob = await callOp(context, litKey, LITERATURE_IMPORT_JOBS_CAPABILITY, 'apply_runtime_literature_import_jobs', {
    request: {
      kind: 'bibtex',
      drafts: [
        {
          id: null, itemType: 'conferencePaper', title: 'Imported Bib Paper', abstractText: '', issuedYear: 2025,
          containerTitle: '', conferenceName: 'NeurIPS', proceedingsTitle: '', place: '', volume: '', issue: '',
          pages: '', doi: '', url: '', language: 'en', bibtexKey: 'bib2025', rawBibtex: '@inproceedings{bib2025}',
          creators: [], tags: ['Imported'], sourceKind: 'bibtex',
        },
        {
          id: null, itemType: 'journalArticle', title: '   ', abstractText: '', issuedYear: null,
          containerTitle: '', conferenceName: '', proceedingsTitle: '', place: '', volume: '', issue: '',
          pages: '', doi: '', url: '', language: '', bibtexKey: 'bad2025', rawBibtex: null,
          creators: [], tags: [], sourceKind: 'bibtex',
        },
      ],
    },
  }, 'req-bibtex-1');
  assert.equal(bibJob.ok, true, bibJob.ok ? '' : JSON.stringify(bibJob.error));
  const job = (bibJob.value as {kind: string; job: {id: string; state: string; results: {state: string}[]}}).job;
  assert.equal(job.state, 'completed_with_errors');
  assert.deepEqual(job.results.map(x => x.state), ['imported', 'failed']);

  const listedJobs = await callOp(context, litKey, LITERATURE_IMPORT_JOBS_CAPABILITY, 'apply_runtime_literature_import_jobs', {
    request: {kind: 'list'},
  }, 'req-jobs-list-1');
  assert.equal(listedJobs.ok, true);
  assert.equal((listedJobs.value as {kind: string; jobs: {id: string}[]}).jobs[0]?.id, job.id);

  // 33. apply_runtime_literature_metadata (update + tags via core.tags + confirm)
  const patched = await callOp(context, litKey, LITERATURE_METADATA_CAPABILITY, 'apply_runtime_literature_metadata', {
    request: {kind: 'update', itemId: newItemId, patch: {fieldName: 'tags', value: ['Quantum', 'Photonic']}},
  }, 'req-meta-update-1');
  assert.equal(patched.ok, true, patched.ok ? '' : JSON.stringify(patched.error));
  assert.deepEqual((patched.value as {kind: string; item: {tags: string[]}}).item.tags, ['Photonic', 'Quantum']);

  const confirmed = await callOp(context, litKey, LITERATURE_METADATA_CAPABILITY, 'apply_runtime_literature_metadata', {
    request: {kind: 'confirm', itemId: newItemId, fieldNames: ['tags']},
  }, 'req-meta-confirm-1');
  assert.equal(confirmed.ok, true, confirmed.ok ? '' : JSON.stringify(confirmed.error));

  // 34-35. read_runtime_attachment & remove_runtime_literature_attachment (via core.content-objects)
  const readAtt = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'read_runtime_attachment', {attachmentId});
  assert.equal(readAtt.ok, true, readAtt.ok ? '' : JSON.stringify(readAtt.error));
  assert.equal(Buffer.from(readAtt.value as number[]).toString('utf8'), '%PDF-1.4\n%literature-fixture\n');

  // Seed a removable second attachment on itemRightId and delete it.
  const removableId = uuid('d');
  await store.query(db => db.run("insert into attachments(id,item_id,content_sha256,display_name,source_path,created_at) values(?1,?2,?3,'temp.pdf','/tmp/temp.pdf',?4)", [removableId, itemRightId, contentSha, at]));
  const removed = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'remove_runtime_literature_attachment', {
    itemId: itemRightId, attachmentId: removableId,
  }, 'req-att-remove-1');
  assert.equal(removed.ok, true, removed.ok ? '' : JSON.stringify(removed.error));
  assert.deepEqual(removed.value, {fileStatus: 'retained', warning: null});

  // 36. list_runtime_trashed_literature (trash -> listTrash -> restoreTrash)
  const trashed = await callOp(context, litKey, LITERATURE_LIFECYCLE_CAPABILITY, 'apply_runtime_literature_lifecycle', {
    request: {kind: 'trash', itemId: newItemId},
  }, 'req-trash-for-list');
  assert.equal(trashed.ok, true);
  const trashList = await callOp(context, litKey, LITERATURE_CATALOG_READ_CAPABILITY, 'list_runtime_trashed_literature', {query: null});
  assert.equal(trashList.ok, true, trashList.ok ? '' : JSON.stringify(trashList.error));
  assert.equal((trashList.value as {id: string}[]).some(item => item.id === newItemId), true);
  await callOp(context, litKey, LITERATURE_LIFECYCLE_CAPABILITY, 'apply_runtime_literature_lifecycle', {
    request: {kind: 'restoreTrash', itemId: newItemId},
  }, 'req-untrash-after-list');

  // 37. save_runtime_research_concept (create -> update -> revision conflict)
  const createdConcept = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'save_runtime_research_concept', {
    draft: {
      id: null, label: 'Bell Inequality', explanation: 'Local realism bound.',
      disambiguation: 'Quantum foundations', domain: 'Physics', tradition: 'Copenhagen', period: '1964',
      preferredTerm: 'Bell Inequality', language: 'en', changeReason: 'manual_create', expectedRevision: null,
    },
  }, 'req-concept-create-1');
  assert.equal(createdConcept.ok, true, createdConcept.ok ? '' : JSON.stringify(createdConcept.error));
  const newConceptId = (createdConcept.value as {id: string; revision: number}).id;
  assert.equal((createdConcept.value as {revision: number}).revision, 1);

  const updatedConcept = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'save_runtime_research_concept', {
    draft: {
      id: newConceptId, label: 'Bell Inequality', explanation: 'Updated local hidden variable bound.',
      disambiguation: 'Quantum foundations', domain: 'Physics', tradition: 'Quantum', period: '1964',
      preferredTerm: 'Bell Inequality', language: 'en', changeReason: 'manual_edit', expectedRevision: 1,
    },
  }, 'req-concept-update-1');
  assert.equal(updatedConcept.ok, true, updatedConcept.ok ? '' : JSON.stringify(updatedConcept.error));
  assert.equal((updatedConcept.value as {revision: number}).revision, 2);

  const staleConcept = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'save_runtime_research_concept', {
    draft: {
      id: newConceptId, label: 'Bell Inequality', explanation: 'Stale',
      disambiguation: '', domain: '', tradition: '', period: '',
      preferredTerm: 'Bell Inequality', language: 'en', changeReason: null, expectedRevision: 1,
    },
  }, 'req-concept-stale');
  assert.equal(staleConcept.ok, false);
  assert.equal(staleConcept.error.code, 'conflict');
  // The stored concept revisions keep the original contract encoding: keys sorted, integers as integers.
  const conceptRevisions = await store.query(db => db.all<{revision: number; snapshot_json: string}>(
    'select revision, snapshot_json from research_object_revisions where object_kind = ?1 and object_id = ?2 order by revision', ['concept', newConceptId]));
  assert.deepEqual(conceptRevisions.map(revision => [revision.revision, Object.keys(JSON.parse(revision.snapshot_json) as object)]), [1, 2].map(revision => [revision,
    ['createdAt', 'definitionCount', 'disambiguation', 'domain', 'explanation', 'id', 'label', 'period', 'preferredTerm', 'provenanceKind', 'revision', 'sourceCount', 'terms', 'tradition', 'updatedAt']]));
  assert.deepEqual(conceptRevisions.map(revision => {
    const snapshot = JSON.parse(revision.snapshot_json) as {revision: number; explanation: string; tradition: string; terms: {text: string}[]};
    return [snapshot.revision, snapshot.explanation, snapshot.tradition, snapshot.terms.map(term => term.text), /"revision":[1-2](,|\})/u.test(revision.snapshot_json)];
  }), [[1, 'Local realism bound.', 'Copenhagen', ['Bell Inequality'], true], [2, 'Updated local hidden variable bound.', 'Quantum', ['Bell Inequality'], true]]);

  // 38-40. read_runtime_nal_network, ensure_runtime_nal_annotation (core.notes.createPage), mutate_runtime_nal_network
  const nalNet0 = await callOp(context, litKey, LITERATURE_NAL_BOOTSTRAP_CAPABILITY, 'read_runtime_nal_network');
  assert.equal(nalNet0.ok, true, nalNet0.ok ? '' : JSON.stringify(nalNet0.error));
  const nalRev0 = (nalNet0.value as {revision: number; concepts: {id: string}[]}).revision;
  assert.equal((nalNet0.value as {concepts: {id: string}[]}).concepts.some(c => c.id === newConceptId), true);

  const ann1 = await callOp(context, litKey, LITERATURE_NAL_ANNOTATION_CAPABILITY, 'ensure_runtime_nal_annotation', {
    request: {targetKind: 'concept', targetId: newConceptId, title: 'Bell Note'},
  }, 'req-nal-ann-1');
  assert.equal(ann1.ok, true, ann1.ok ? '' : JSON.stringify(ann1.error));
  const annPageId = (ann1.value as {notePageId: string}).notePageId;
  assert.ok(annPageId.length > 0);
  // Idempotent second call returns same annotation
  const ann2 = await callOp(context, litKey, LITERATURE_NAL_ANNOTATION_CAPABILITY, 'ensure_runtime_nal_annotation', {
    request: {targetKind: 'concept', targetId: newConceptId, title: 'Bell Note'},
  }, 'req-nal-ann-2');
  assert.equal(ann2.ok, true);
  assert.equal((ann2.value as {notePageId: string}).notePageId, annPageId);

  // Mutate NAL: set concept kind -> relation, enable transitivity, add statement, verify revision conflict
  const nalAfterAnn = await callOp(context, litKey, LITERATURE_NAL_BOOTSTRAP_CAPABILITY, 'read_runtime_nal_network');
  const rev1 = (nalAfterAnn.value as {revision: number}).revision;
  assert.equal(rev1, nalRev0 + 1);

  const relKind = await callOp(context, litKey, LITERATURE_NAL_MUTATION_CAPABILITY, 'mutate_runtime_nal_network', {
    mutation: {kind: 'set_concept_kind', conceptId: newConceptId, conceptKind: 'relation'},
    expectedRevision: rev1,
  }, 'req-nal-mut-1');
  assert.equal(relKind.ok, true, relKind.ok ? '' : JSON.stringify(relKind.error));
  const rev2 = (relKind.value as {revision: number}).revision;
  assert.equal(rev2, rev1 + 1);

  const transOn = await callOp(context, litKey, LITERATURE_NAL_MUTATION_CAPABILITY, 'mutate_runtime_nal_network', {
    mutation: {kind: 'set_transitivity', relationConceptId: newConceptId, enabled: true},
    expectedRevision: rev2,
  }, 'req-nal-mut-2');
  assert.equal(transOn.ok, true, transOn.ok ? '' : JSON.stringify(transOn.error));
  assert.equal((transOn.value as {rules: {relationConceptId: string}[]}).rules.some(r => r.relationConceptId === newConceptId), true);
  const rev3 = (transOn.value as {revision: number}).revision;

  const addStmt = await callOp(context, litKey, LITERATURE_NAL_MUTATION_CAPABILITY, 'mutate_runtime_nal_network', {
    mutation: {
      kind: 'add_statements',
      statements: [{
        id: 'stmt-1', origin: 'human',
        subject: {kind: 'paper', id: itemLeftId},
        predicate: {kind: 'concept', id: conceptId},
      }],
    },
    expectedRevision: rev3,
  }, 'req-nal-mut-3');
  assert.equal(addStmt.ok, true, addStmt.ok ? '' : JSON.stringify(addStmt.error));
  assert.equal((addStmt.value as {statements: {id: string}[]}).statements.some(s => s.id === 'stmt-1'), true);

  const staleMut = await callOp(context, litKey, LITERATURE_NAL_MUTATION_CAPABILITY, 'mutate_runtime_nal_network', {
    mutation: {kind: 'delete_statement', id: 'stmt-1'},
    expectedRevision: rev1,
  }, 'req-nal-mut-stale');
  assert.equal(staleMut.ok, false);
  assert.equal(staleMut.error.code, 'conflict');

  // 41-42. attach_runtime_pdf_path & reveal_runtime_attachments_in_file_manager
  const pdfFile1 = path.join(root, 'attached-paper.pdf');
  await writeFile(pdfFile1, '%PDF-1.7\n%real-attached-pdf\n');
  const attached = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'attach_runtime_pdf_path', {
    itemId: newItemId, path: pdfFile1,
  }, 'req-attach-pdf-1');
  assert.equal(attached.ok, true, attached.ok ? '' : JSON.stringify(attached.error));
  const newAttId = (attached.value as {id: string; displayName: string}).id;
  assert.equal((attached.value as {displayName: string}).displayName, 'attached-paper.pdf');

  const dupAttach = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'attach_runtime_pdf_path', {
    itemId: newItemId, path: pdfFile1,
  }, 'req-attach-pdf-dup');
  assert.equal(dupAttach.ok, false);
  assert.equal(dupAttach.error.code, 'conflict');

  const revealed = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'reveal_runtime_attachments_in_file_manager', {
    attachmentIds: [newAttId],
  });
  assert.equal(revealed.ok, true, revealed.ok ? '' : JSON.stringify(revealed.error));
  assert.equal(revealedPaths.length, 1);
  assert.equal(revealedPaths[0]?.length, 1);

  // 43. start_runtime_pdf_import (1 valid PDF + 1 corrupt non-PDF)
  const pdfImportOk = path.join(root, 'batch-good.pdf');
  const pdfImportBad = path.join(root, 'batch-corrupt.pdf');
  await writeFile(pdfImportOk, '%PDF-1.7\n%batch-import-content\n');
  await writeFile(pdfImportBad, 'not a pdf file');
  const pdfJob = await callOp(context, litKey, LITERATURE_PDF_IMPORT_CAPABILITY, 'start_runtime_pdf_import', {
    candidates: [
      {
        path: pdfImportOk,
        draft: {
          id: null, itemType: 'journalArticle', title: 'Batch PDF Paper', abstractText: '', issuedYear: 2026,
          containerTitle: '', conferenceName: '', proceedingsTitle: '', place: '', volume: '', issue: '',
          pages: '', doi: '', url: '', language: 'en', bibtexKey: 'batchpdf2026', rawBibtex: null,
          creators: [], tags: ['PDFBatch'], sourceKind: 'pdf_filename',
        },
      },
      {
        path: pdfImportBad,
        draft: {
          id: null, itemType: 'journalArticle', title: 'Corrupt PDF', abstractText: '', issuedYear: null,
          containerTitle: '', conferenceName: '', proceedingsTitle: '', place: '', volume: '', issue: '',
          pages: '', doi: '', url: '', language: '', bibtexKey: '', rawBibtex: null,
          creators: [], tags: [], sourceKind: 'pdf_filename',
        },
      },
    ],
  }, 'req-pdf-batch-1');
  assert.equal(pdfJob.ok, true, pdfJob.ok ? '' : JSON.stringify(pdfJob.error));
  const pdfJobVal = pdfJob.value as {state: string; results: {state: string; itemId: string | null}[]};
  assert.equal(pdfJobVal.state, 'completed_with_errors');
  assert.deepEqual(pdfJobVal.results.map(x => x.state), ['imported', 'failed']);
  assert.ok(pdfJobVal.results[0]?.itemId);

  // 44. preview_runtime_doi_metadata (via core.http.getMetadata against local loopback CSL-JSON server)
  const doiServer = createServer((_req, res) => {
    res.writeHead(200, {'Content-Type': 'application/vnd.citationstyles.csl+json'});
    res.end(JSON.stringify({
      type: 'article-journal',
      title: 'Loopback DOI Paper',
      author: [{family: 'Aspect', given: 'Alain'}],
      issued: {'date-parts': [[2022]]},
      'container-title': 'Physical Review Letters',
      DOI: '10.1103/physrevlett.129.000001',
    }));
  });
  await new Promise<void>(resolve => doiServer.listen(0, '127.0.0.1', () => resolve()));
  try {
    const addr = doiServer.address();
    assert.ok(addr && typeof addr === 'object');
    const doiPreview = await callOp(context, litKey, LITERATURE_DOI_PREVIEW_CAPABILITY, 'preview_runtime_doi_metadata', {
      doi: '10.1103/PhysRevLett.129.000001',
      itemId: null,
      resolverBaseUrl: `http://127.0.0.1:${addr.port}`,
    }, 'req-doi-preview-1');
    assert.equal(doiPreview.ok, true, doiPreview.ok ? '' : JSON.stringify(doiPreview.error));
    const previewVal = doiPreview.value as {id: string; sourceReference: string; draft: {title: string; issuedYear: number}};
    assert.equal(previewVal.sourceReference, '10.1103/physrevlett.129.000001');
    assert.equal(previewVal.draft.title, 'Loopback DOI Paper');
    assert.equal(previewVal.draft.issuedYear, 2022);
  } finally {
    await new Promise<void>(resolve => doiServer.close(() => resolve()));
  }

  // 45. capture_runtime_research_concept_usage (create_new + definition claim + term usage)
  const captured = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'capture_runtime_research_concept_usage', {
    draft: {
      anchorId,
      termText: 'Quantum Nonlocality',
      language: 'en',
      usageText: 'Nonlocality violates local hidden variable theories.',
      resolution: {
        kind: 'create_new',
        concept: {
          label: 'Quantum Nonlocality',
          explanation: 'Correlations beyond classical local realism.',
          disambiguation: 'Physics',
          domain: 'Physics',
          tradition: 'Quantum',
          period: '1964',
          changeReason: 'selection_capture',
        },
        definitionStatement: 'Quantum nonlocality refers to correlations violating Bell inequalities.',
      },
    },
  }, 'req-capture-usage-1');
  assert.equal(captured.ok, true, captured.ok ? '' : JSON.stringify(captured.error));
  const capturedVal = captured.value as {term: {text: string}; concept: {label: string}; usage: {anchorId: string}; definitionClaim: {statement: string}};
  assert.equal(capturedVal.term.text, 'Quantum Nonlocality');
  assert.equal(capturedVal.concept.label, 'Quantum Nonlocality');
  assert.equal(capturedVal.usage.anchorId, anchorId);
  assert.ok(capturedVal.definitionClaim.statement.includes('Bell'));
  // The stored usage revision keeps the original contract encoding too: its term is the term object,
  // and the anchor's missing page label is left out rather than stored as null.
  const capturedUsage = (captured.value as {usage: {id: string}; concept: {id: string}}).usage;
  const usageSnapshot = JSON.parse((await store.query(db => db.get<{snapshot_json: string}>(
    "select snapshot_json from research_object_revisions where object_kind = 'term_usage' and object_id = ?1", [capturedUsage.id])))!.snapshot_json) as Record<string, unknown>;
  assert.deepEqual(Object.keys(usageSnapshot), ['anchorId', 'attachmentId', 'conceptId', 'contentSha256', 'createdAt', 'id', 'pageIndex', 'paperId', 'paperTitle', 'provenanceKind', 'quoteExact', 'revision', 'term', 'updatedAt', 'usageText']);
  assert.deepEqual([usageSnapshot.conceptId, usageSnapshot.usageText, (usageSnapshot.term as {text: string}).text],
    [(captured.value as {concept: {id: string}}).concept.id, 'Nonlocality violates local hidden variable theories.', 'Quantum Nonlocality']);

  // 46-47. merge_runtime_duplicate_candidate & undo_runtime_merge_operation (moves attachments/projects/NAL, then restores!)
  const mergeCandId = uuid('e');
  await store.query(async db => {
    await db.run(
      "insert into duplicate_candidates(id,left_item_id,right_item_id,reason,confidence,decision,created_at) values(?1,?2,?3,'title_year',0.95,null,?4)",
      [mergeCandId, itemLeftId, itemRightId, at],
    );
  });
  const mergedOp = await callOp(context, litKey, LITERATURE_DUPLICATE_MERGE_CAPABILITY, 'merge_runtime_duplicate_candidate', {
    candidateId: mergeCandId, survivorItemId: itemLeftId,
  }, 'req-merge-1');
  assert.equal(mergedOp.ok, true, mergedOp.ok ? '' : JSON.stringify(mergedOp.error));
  const newMergeOpId = (mergedOp.value as {id: string; state: string}).id;
  assert.equal((mergedOp.value as {state: string}).state, 'applied');

  const undoneOp = await callOp(context, litKey, LITERATURE_DUPLICATE_UNDO_CAPABILITY, 'undo_runtime_merge_operation', {
    operationId: newMergeOpId,
  }, 'req-undo-merge-1');
  assert.equal(undoneOp.ok, true, undoneOp.ok ? '' : JSON.stringify(undoneOp.error));
  await store.query(async db => {
    const opRow = await db.get<{state: string}>('select state from merge_operations where id = ?1', newMergeOpId);
    assert.equal(opRow?.state, 'undone');
    const candRow = await db.get<{decision: string | null}>('select decision from duplicate_candidates where id = ?1', mergeCandId);
    assert.equal(candRow?.decision, null);
  });
}
