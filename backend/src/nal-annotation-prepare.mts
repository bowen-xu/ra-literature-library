/** Finite annotation/link preparation migrated from native/nal_annotation_prepare.rs. */
import {planNalAnnotation, prepareNalAnnotationLink, validateNalAnnotationRequest, type NalAnnotationRequest} from './nal-annotation.mts';
import {prepareNalBootstrap} from './nal-bootstrap.mts';
import type {NalAnnotationDecision, NalAnnotationPreparation, NalAnnotationPrepareInput, NalAnnotationValidation} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/src/nal-annotation-prepare.js';

/** Dispatched before the caller captures any database source. */
export function validateNalAnnotation(request: NalAnnotationRequest): NalAnnotationValidation {
  return {kind: validateNalAnnotationRequest(request) === null ? 'valid' : 'invalidRequest'};
}

/** The caller consumes this decision after its actual startup and first load.
 * An invalid request is a protocol failure here: validation precedes capture. */
export function prepareNalAnnotation(input: NalAnnotationPrepareInput): NalAnnotationPreparation {
  if (validateNalAnnotationRequest(input.request) !== null) throw new Error('literature_nal_annotation_invalid_request');
  const bootstrap = prepareNalBootstrap(input.bootstrap);
  return {bootstrap, decision: decide(input, bootstrap)};
}

function decide(input: NalAnnotationPrepareInput, bootstrap: NalAnnotationPreparation['bootstrap']): NalAnnotationDecision {
  if (bootstrap.terminal !== null || bootstrap.finalProjection.kind !== 'prepared') return {kind: 'deferredAfterBootstrap'};
  const {concepts, statements, annotations} = bootstrap.finalProjection.rawState, {request, identities} = input;
  const targetExists = request.targetKind === 'concept' ? concepts.some(concept => concept.id === request.targetId) : statements.some(statement => statement.id === request.targetId);
  const plan = planNalAnnotation(request, {annotations, targetExists});
  if (plan === 'targetMissing') return {kind: 'targetMissing'};
  if (plan === 'invalidRequest') throw new Error('literature_nal_annotation_invalid_request');
  if (plan.kind === 'existing') return plan;
  const annotation = {id: identities.annotationId, targetKind: plan.targetKind, targetId: plan.targetId, notePageId: identities.pageId};
  return {kind: 'create', annotation, rawTitle: plan.title, link: prepareNalAnnotationLink(annotation, annotations)};
}
