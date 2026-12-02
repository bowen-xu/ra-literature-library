/** Central catalog operation dispatcher for the migrated literature backend. */

import {requireCatalogOperation, type CatalogOperation} from './catalog-protocol.mts';
import {prepareBrowserCapture, type BrowserCaptureInput} from './browser-capture.mts';
import {decideEvidenceMatrix, type MatrixValidationInput} from './evidence-matrix.mts';
import {decideEvidenceWrite, type EvidenceWriteInput} from './evidence-write.mts';
import {prepareBibtex} from './import-jobs.mts';
import {prepareLifecycle, type LifecycleRequest} from './literature-lifecycle.mts';
import type {NalAnnotationRequest} from './nal-annotation.mts';
import {prepareNalAnnotation, validateNalAnnotation} from './nal-annotation-prepare.mts';
import type {NalAnnotationPrepareInput} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/src/nal-annotation-prepare.js';
import {prepareNalQuerySave, projectNalQueryRow} from './nal-query.mts';
import type {SavePlan, StoredRow} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/src/nal-query.js';
import {prepareReferenceRecord} from './reference-records.mts';
import type {ReferenceRecordPrepareInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/src/reference-records.js';
import {prepareTrashCleanup} from './trash-cleanup.mts';
import {prepareConceptRetrievalWire} from './concept-retrieval-prepare.mts';
import type {ConceptRetrievalWireInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/src/concept-retrieval.js';
import {prepareMetadata} from './metadata.mts';
import {prepareReadingUnit, type ReadingUnitRequest} from './reading-units.mts';
import {projectContextMetadataWire} from './context-metadata.mts';
import type {ContextMetadataRequestV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/src/context-metadata.js';
import {decideDerivedView, type DerivedViewInput} from './derived-view.mts';
import {decideSemanticIndex, decideSemanticIndexWire, type SemanticIndexInput} from './semantic-index.mts';
import {finishDuplicateDecision, prepareDuplicateDecision, prepareDuplicateMerge, type DuplicateDecisionRequest, type FinishDuplicateDecisionInput, type MergePrepareInput} from './duplicate-decisions.mts';
import {decodePdfImportCandidate, preparePdfImportHeader, type PdfImportCandidate} from './pdf-import.mts';
import {preparePaperConfirmationWire} from './paper-confirmation.mts';
import {prepareAttachment, type AttachmentInput} from './attachments.mts';
import {projectReadingHistory, type ReadingHistoryInput} from './reading-history.mts';
import {prepareConcept, type ConceptRequest} from './concepts.mts';
import {projectAnalysisHistory, projectAnalysisHistoryWire, type AnalysisHistoryInput} from './analysis-history.mts';
import type {HistoryWireInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/analysis-history.js';
import {validateStructured} from './structured-validation.mts';
import type {StructuredValidationInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/src/structured-validation.js';
import {validateEditableTemplate, type EditableTemplateInput} from './editable-template.mts';
import {selectUnreviewedFields} from './review-selection.mts';
import {planBibliographyCandidates, planCatalogQuery, projectCatalog, searchBibliography, selectCatalogIds, prepareCatalogSave, type BibliographyCandidatesInput, type BibliographySearchInput, type CatalogProjectionInput, type CatalogRequest, type CatalogSaveInput, type CatalogSelectionRows} from './catalog.mts';
import {prepareDuplicateUndo, projectDuplicateCandidates, projectMergeOperations} from './duplicate-projections.mts';
import type {DataRows} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/src/data.js';
import {decidePaperRetrieval, type PaperRetrievalInput} from './paper-retrieval.mts';
import {projectImportJobs, type ImportJobsProjectionInput} from './import-jobs.mts';
import {prepareNalBootstrapProbes, type BootstrapSource} from './nal-bootstrap-probes.mts';
import {prepareNalBootstrap} from './nal-bootstrap.mts';
import type {BootstrapInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/src/nal-bootstrap.js';
import {prepareNalMutation} from './nal-mutation-prepare.mts';
import type {NalMutationPrepareInput} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/src/nal-mutation/plans.js';
import {decideDoiPreview} from './doi-preview.mts';
import type {DoiPreviewInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/src/doi-metadata.js';
import {decideAnalysisWorkflow} from './analysis-workflow.mts';
import type {WorkflowWireInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/src/analysis-workflow/wire.js';
import {preparePaperContext} from './paper-context.mts';
import type {PaperContextInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/src/paper-context-wire.js';

export interface CatalogDispatchRequest {readonly operation: string; readonly input: unknown}
export interface CatalogDispatchResult {readonly operation: CatalogOperation; readonly input: unknown; readonly result: unknown}

/**
 * Route only operations whose pure TypeScript producer has landed. The
 * remaining operation names are rejected explicitly so a host cannot silently
 * report a fake successful result while the later migration batches are open.
 */
export function dispatchCatalog(request: CatalogDispatchRequest): CatalogDispatchResult {
  const operation = requireCatalogOperation(request.operation);
  let result: unknown;
  switch (operation) {
    case 'bibliographySearch': result = searchBibliography(request.input as BibliographySearchInput); break;
    case 'planBibliographyCandidates': result = planBibliographyCandidates(request.input as BibliographyCandidatesInput); break;
    case 'plan': result = planCatalogQuery(request.input as CatalogRequest); break;
    case 'select': result = selectCatalogIds(request.input as CatalogSelectionRows); break;
    case 'project': result = projectCatalog(request.input as CatalogProjectionInput); break;
    case 'prepareSave': result = prepareCatalogSave(request.input as CatalogSaveInput); break;
    case 'projectDuplicateCandidates': result = projectDuplicateCandidates(request.input as DataRows); break;
    case 'projectMergeOperations': result = projectMergeOperations(request.input as DataRows); break;
    case 'prepareDuplicateUndo': result = prepareDuplicateUndo((request.input as {readonly snapshotJson: string}).snapshotJson); break;
    case 'decidePaperRetrievalTrace': result = decidePaperRetrieval(request.input as PaperRetrievalInput); break;
    case 'projectImportJobs': result = projectImportJobs(request.input as ImportJobsProjectionInput); break;
    case 'prepareNalBootstrapProbes': result = prepareNalBootstrapProbes(request.input as BootstrapSource); break;
    case 'prepareNalBootstrap': result = prepareNalBootstrap(request.input as BootstrapInputV1); break;
    case 'prepareNalMutation': result = prepareNalMutation(request.input as NalMutationPrepareInput); break;
    case 'doiPreview': result = decideDoiPreview(request.input as DoiPreviewInputV1); break;
    case 'decideAnalysisWorkflow': result = decideAnalysisWorkflow(request.input as WorkflowWireInputV1); break;
    case 'prepareBrowserCapture': result = prepareBrowserCapture(request.input as BrowserCaptureInput); break;
    case 'prepareLiteratureLifecycle': result = prepareLifecycle(request.input as LifecycleRequest); break;
    case 'prepareTrashCleanup': result = prepareTrashCleanup(); break;
    case 'validateEvidenceWrite': result = decideEvidenceWrite(request.input as EvidenceWriteInput); break;
    case 'validateEvidenceMatrix': result = decideEvidenceMatrix(request.input as MatrixValidationInput); break;
    case 'prepareReferenceRecord': result = prepareReferenceRecord((request.input as ReferenceRecordPrepareInputV1).draft); break;
    case 'prepareBibtex': result = prepareBibtex(request.input as {readonly inputs: readonly any[]}); break;
    case 'prepareNalQuerySave': result = prepareNalQuerySave(request.input as SavePlan); break;
    case 'readNalQueries': result = projectNalQueryRow(request.input as StoredRow); break;
    case 'validateNalAnnotation': result = validateNalAnnotation(request.input as NalAnnotationRequest); break;
    case 'prepareNalAnnotation': result = prepareNalAnnotation(request.input as NalAnnotationPrepareInput); break;
    case 'prepareConceptRetrieval': result = prepareConceptRetrievalWire(request.input as ConceptRetrievalWireInputV1); break;
    case 'prepareMetadata': result = prepareMetadata(request.input); break;
    case 'prepareReadingUnit': result = prepareReadingUnit(request.input as ReadingUnitRequest); break;
    case 'projectContextMetadata': result = projectContextMetadataWire(request.input as ContextMetadataRequestV1); break;
    case 'decideDerivedView': result = decideDerivedView(request.input as DerivedViewInput); break;
    case 'prepareSemanticIndex': {
      const input = request.input as SemanticIndexInput | {readonly cborBase64: string};
      result = 'cborBase64' in input ? decideSemanticIndexWire(input) : decideSemanticIndex(input);
      break;
    }
    case 'prepareDuplicateDecision': result = prepareDuplicateDecision(request.input as DuplicateDecisionRequest); break;
    case 'finishDuplicateDecision': result = finishDuplicateDecision(request.input as FinishDuplicateDecisionInput); break;
    case 'prepareDuplicateMerge': result = prepareDuplicateMerge(request.input as MergePrepareInput); break;
    case 'preparePdfImportHeader': result = preparePdfImportHeader((request.input as {readonly candidates: readonly PdfImportCandidate[]}).candidates); break;
    case 'decodePdfImportCandidate': result = decodePdfImportCandidate((request.input as {readonly rawInput: string}).rawInput); break;
    case 'preparePaperConfirmation': result = preparePaperConfirmationWire(request.input as Parameters<typeof preparePaperConfirmationWire>[0]); break;
    case 'prepareLiteratureAttachment': result = prepareAttachment(request.input as AttachmentInput); break;
    case 'projectReadingHistory': result = projectReadingHistory(request.input as ReadingHistoryInput); break;
    case 'prepareResearchConcept': result = prepareConcept(request.input as ConceptRequest); break;
    case 'projectAnalysisHistory': {
      const input = request.input as AnalysisHistoryInput | HistoryWireInputV1;
      result = 'cborBase64' in input ? projectAnalysisHistoryWire(input) : projectAnalysisHistory(input);
      break;
    }
    case 'validateStructured': result = validateStructured(request.input as StructuredValidationInputV1); break;
    case 'selectUnreviewedFields': {const input = request.input as {readonly resourceId: string; readonly resourceRevision: number; readonly pendingFieldIds: readonly string[]; readonly protectedFieldIds: readonly string[]; readonly reviewedFieldIds: readonly string[]}; result = {input, selectedFieldIds: selectUnreviewedFields(input.pendingFieldIds, input.protectedFieldIds, input.reviewedFieldIds)}; break;}
    case 'validateEditableTemplate': result = {input: request.input, decision: validateEditableTemplate(request.input as EditableTemplateInput)}; break;
    case 'preparePaperContext': result = preparePaperContext(request.input as PaperContextInputV1); break;
    default: throw new Error(`literature_catalog_operation_unimplemented:${operation}`);
  }
  return {operation, input: structuredClone(request.input), result};
}
