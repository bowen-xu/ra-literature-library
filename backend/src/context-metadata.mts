/** Caller-captured context metadata projection migrated from native/context_metadata.rs. */
import {ContextMetadataInputV1Serde, type ContextMetadataDecisionV1, type ContextMetadataInputV1, type ContextMetadataOutcomeV1, type ContextMetadataRequestV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/context-metadata.js';
import {encodeJsonValue} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/json-wire.js';
import {decodePayload} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/paper-context-wire/codec.js';
import {isJsonObject} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/rust-values.js';

export function projectContextMetadata(input: ContextMetadataInputV1): ContextMetadataDecisionV1 {
  if (input.base !== null && !isJsonObject(input.base)) return {status: 'rejected', reason: 'invalidBase'};
  const value = {...(input.base ?? {}), creators: input.creators, identifiers: input.identifiers};
  // serde_json writes the original object map in key order.
  return {status: 'projected', bodyJson: new TextDecoder().decode(encodeJsonValue(value, {sortKeys: true}))};
}

export function projectContextMetadataWire(input: ContextMetadataRequestV1): ContextMetadataOutcomeV1 {
  return {input, decision: projectContextMetadata(decodePayload(input.cborBase64, ContextMetadataInputV1Serde))};
}
