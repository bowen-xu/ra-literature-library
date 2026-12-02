/** Structured candidate validation migrated from native structured_validation.rs. */

import {AiSchemaError, decodeAiCandidatePayload} from '@research-assistant/core/ai';
import type {CandidateValidationError, EvidenceQuote} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/candidate-contracts.js';
import type {StructuredValidationInputV1, StructuredValidationOutcomeV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/structured-validation.js';

const invalidInput = (detail: string): CandidateValidationError => ({kind: 'invalidInput', detail});
const invalidAt = (path: string, message: string): CandidateValidationError => ({kind: 'validation', detail: {path, message}});
const rows = (value: unknown): readonly Record<string, unknown>[] => Array.isArray(value) ? value as readonly Record<string, unknown>[] : [];

/** Any evidence item with the cited key may hold the literal quote. */
function quoted(evidence: readonly EvidenceQuote[], source: Record<string, unknown>): boolean {
  return evidence.some(item => item.citationKey === source.evidenceItemId && typeof source.quote === 'string' && item.quoteExact.includes(source.quote));
}
function validateQuotes(payload: {readonly kind: string}, evidence: readonly EvidenceQuote[]): CandidateValidationError | null {
  const value = payload as unknown as Record<string, unknown>;
  if (payload.kind === 'paper_portrait_v1') for (const [claimIndex, claim] of rows(value.claims).entries()) for (const [index, source] of rows(claim.evidence).entries())
    if (!quoted(evidence, source)) return invalidAt(`$.claims[${claimIndex}].evidence[${index}].quote`, '引文不是对应证据原文的逐字连续子串，请重新读取对应证据后复制');
  if (payload.kind === 'paper_overview_unit_v1') for (const field of rows(value.fields)) for (const statement of rows(field.statements)) for (const source of rows(statement.evidenceQuotes))
    if (!quoted(evidence, source)) return invalidInput(`结构化陈述 ${String(statement.id)} 的摘录不是来源 ${String(source.evidenceItemId)} 中的连续原文`);
  return null;
}
/** Portrait diagnostics locate a field; the other kinds report one message. */
function decodeError(value: unknown, cause: AiSchemaError): CandidateValidationError {
  const kind = value !== null && typeof value === 'object' && 'kind' in value ? value.kind : undefined;
  return kind === 'paper_portrait_v1' ? invalidAt(cause.path, cause.message) : invalidInput(cause.message);
}

/** Core submits serialized JSON; unreadable text is a protocol failure. */
export function validateStructured(input: StructuredValidationInputV1): StructuredValidationOutcomeV1 {
  const value: unknown = JSON.parse(input.candidateJson);
  const rejected = (error: CandidateValidationError): StructuredValidationOutcomeV1 => ({status: 'rejected', input, error});
  let payload;
  try {payload = decodeAiCandidatePayload(value, {allowedEvidenceItemIds: new Set(input.evidence.map(item => item.citationKey))});}
  catch (cause) {if (!(cause instanceof AiSchemaError)) throw cause; return rejected(decodeError(value, cause));}
  if (payload.kind !== (input.target === 'portrait' ? 'paper_portrait_v1' : 'paper_overview_unit_v1')) return rejected(invalidAt('$.kind', '内容类型与目标资源不匹配'));
  const quoteError = validateQuotes(payload, input.evidence);
  return quoteError === null ? {status: 'validated', input, canonicalJson: JSON.stringify(payload)} : rejected(quoteError);
}
