/** Reference validation and save-value preparation migrated from the native plugin. */

import {ReferenceMetadataFieldSerde, ReferenceRecordDraftSerde} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/reference-records.js';
import type {ReferenceRecordDraft, ReferenceRecordPlanV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/reference-records.js';
import {rustTrim} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/rust-values.js';
import {defineSerde} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/serde.js';

const FieldsSerde = defineSerde<ReferenceRecordDraft['fields']>({kind: 'array', item: {kind: 'ref', resolve: () => ReferenceMetadataFieldSerde.shape}});
export type ReferenceRecordRejection = 'invalidFields' | 'invalidStates' | 'invalidMetadataFields' | 'fieldsEncoding' | 'snapshotEncoding';
/** Source, usage and revision rejections belong to the later transaction. */
export type ReferenceRecordPreparation =
  | {readonly status: 'ready'; readonly plan: ReferenceRecordPlanV1}
  | {readonly status: 'rejected'; readonly reason: ReferenceRecordRejection};

export function validateReferenceDraft(draft: ReferenceRecordDraft): ReferenceRecordRejection | null {
  if (rustTrim(draft.rawText).length === 0 || [...draft.rawText].length > 8_000
    || rustTrim(draft.changeReason).length === 0 || [...draft.changeReason].length > 120
    || [...draft.usageSummary].length > 4_000) return 'invalidFields';
  const parseValid = ['unparsed', 'parsed', 'failed'].includes(draft.parseState);
  const identityValid = ['unverified', 'matched_existing', 'verified_external', 'ambiguous', 'not_found'].includes(draft.identityState);
  const semanticValid = draft.semanticState === 'unreviewed'
    ? draft.usageKind === null && draft.usageSummary.length === 0 && draft.usageAnchorId === null
    : draft.semanticState === 'reviewed'
      ? ['mentions', 'uses_method', 'supports', 'opposes', 'extends', 'background'].includes(draft.usageKind ?? '')
        && rustTrim(draft.usageSummary).length > 0 && draft.usageAnchorId !== null : false;
  const identityTargetValid = (draft.identityState === 'matched_existing') === (draft.matchedItemId !== null);
  if (!parseValid || !identityValid || !semanticValid || !identityTargetValid) return 'invalidStates';
  const names = new Set<string>();
  for (const field of draft.fields) {
    if (!['title', 'authors', 'year', 'doi'].includes(field.name)
      || !['reference_text', 'external_metadata', 'ai_inference', 'human'].includes(field.sourceKind)
      || [...field.value].length > 2_000 || names.has(field.name)
      || (field.sourceKind === 'ai_inference' && field.confirmedByUser)) return 'invalidMetadataFields';
    names.add(field.name);
  }
  return null;
}

export function prepareReferenceRecord(draft: ReferenceRecordDraft): ReferenceRecordPreparation {
  const rejection = validateReferenceDraft(draft);
  if (rejection !== null) return {status: 'rejected', reason: rejection};
  let fieldsJson: string, snapshotJson: string;
  try {fieldsJson = new TextDecoder().decode(FieldsSerde.encode(draft.fields));} catch {return {status: 'rejected', reason: 'fieldsEncoding'};}
  try {snapshotJson = new TextDecoder().decode(ReferenceRecordDraftSerde.encode(draft));} catch {return {status: 'rejected', reason: 'snapshotEncoding'};}
  return {status: 'ready', plan: {draft, rawText: rustTrim(draft.rawText), usageSummary: rustTrim(draft.usageSummary), changeReason: rustTrim(draft.changeReason), fieldsJson, snapshotJson}};
}

export function referenceRecordRejectionMessage(reason: ReferenceRecordRejection): string {
  return ({invalidFields: '参考条目字段无效', invalidStates: '参考条目状态组合无效', invalidMetadataFields: '参考条目解析字段或来源无效', fieldsEncoding: '参考字段无法序列化', snapshotEncoding: '参考条目版本无法序列化'} as const)[reason];
}
