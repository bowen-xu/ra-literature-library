/** Central catalog operation dispatcher for the retained literature host operations. */

import {requireCatalogOperation, type CatalogOperation} from './catalog-protocol.mts';
import {prepareBrowserCapture, type BrowserCaptureInput} from './browser-capture.mts';
import {prepareConceptRetrievalWire} from './concept-retrieval-prepare.mts';
import type {ConceptRetrievalWireInputV1} from '@research-assistant/workbench-backend-sdk/concept-retrieval';
import {projectContextMetadataWire} from './context-metadata.mts';
import type {ContextMetadataRequestV1} from '@research-assistant/workbench-backend-sdk/context-metadata';
import {decideSemanticIndex, decideSemanticIndexWire, type SemanticIndexInput} from './semantic-index.mts';
import {preparePaperConfirmationWire} from './paper-confirmation.mts';
import {prepareAttachment, type AttachmentInput} from './attachments.mts';
import {projectAnalysisHistory, projectAnalysisHistoryWire, type AnalysisHistoryInput} from './analysis-history.mts';
import type {HistoryWireInputV1} from '@research-assistant/workbench-backend-sdk/analysis-history';
import {validateStructured} from './structured-validation.mts';
import type {StructuredValidationInputV1} from '@research-assistant/workbench-backend-sdk/structured-validation';
import {validateEditableTemplate, type EditableTemplateInput} from './editable-template.mts';
import {selectUnreviewedFields} from './review-selection.mts';
import {decideAnalysisWorkflow} from './analysis-workflow.mts';
import type {WorkflowWireInputV1} from '@research-assistant/workbench-backend-sdk/analysis-workflow/wire';
import {preparePaperContext} from './paper-context.mts';
import type {PaperContextInputV1} from '@research-assistant/workbench-backend-sdk/paper-context-wire';

export interface CatalogDispatchRequest {readonly operation: string; readonly input: unknown}
export interface CatalogDispatchResult {readonly operation: CatalogOperation; readonly input: unknown; readonly result: unknown}

export function dispatchCatalog(request: CatalogDispatchRequest): CatalogDispatchResult {
  const operation = requireCatalogOperation(request.operation);
  let result: unknown;
  switch (operation) {
    case 'decideAnalysisWorkflow': result = decideAnalysisWorkflow(request.input as WorkflowWireInputV1); break;
    case 'prepareBrowserCapture': result = prepareBrowserCapture(request.input as BrowserCaptureInput); break;
    case 'prepareConceptRetrieval': result = prepareConceptRetrievalWire(request.input as ConceptRetrievalWireInputV1); break;
    case 'projectContextMetadata': result = projectContextMetadataWire(request.input as ContextMetadataRequestV1); break;
    case 'prepareSemanticIndex': {
      const input = request.input as SemanticIndexInput | {readonly cborBase64: string};
      result = 'cborBase64' in input ? decideSemanticIndexWire(input) : decideSemanticIndex(input);
      break;
    }
    case 'preparePaperConfirmation': result = preparePaperConfirmationWire(request.input as Parameters<typeof preparePaperConfirmationWire>[0]); break;
    case 'prepareLiteratureAttachment': result = prepareAttachment(request.input as AttachmentInput); break;
    case 'projectAnalysisHistory': {
      const input = request.input as AnalysisHistoryInput | HistoryWireInputV1;
      result = 'cborBase64' in input ? projectAnalysisHistoryWire(input) : projectAnalysisHistory(input);
      break;
    }
    case 'validateStructured': result = validateStructured(request.input as StructuredValidationInputV1); break;
    case 'selectUnreviewedFields': {const input = request.input as {readonly resourceId: string; readonly resourceRevision: number; readonly pendingFieldIds: readonly string[]; readonly protectedFieldIds: readonly string[]; readonly reviewedFieldIds: readonly string[]}; result = {input, selectedFieldIds: selectUnreviewedFields(input.pendingFieldIds, input.protectedFieldIds, input.reviewedFieldIds)}; break;}
    case 'validateEditableTemplate': result = {input: request.input, decision: validateEditableTemplate(request.input as EditableTemplateInput)}; break;
    case 'preparePaperContext': result = preparePaperContext(request.input as PaperContextInputV1); break;
    default: throw new Error(`literature_catalog_operation_unmigrated:${operation}`);
  }
  return {operation, input: request.input, result};
}
