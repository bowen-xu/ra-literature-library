/** Migrated from packages/workbench-native-sdk/src/evidence_matrix.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export const CAPABILITY_ID = "literature.evidence-matrix";

export type MatrixValidationInputV1 =
  {readonly "kind": "matrix"; readonly "draft": EvidenceMatrixDraft}
  | {readonly "kind": "cell"; readonly "draft": EvidenceMatrixCellDraft; readonly "matrix": EvidenceMatrix}
  | {readonly "kind": "statement"; readonly "statement": EvidenceMatrixStatement; readonly "priorStatementIds": readonly (string)[]};

export const MatrixValidationInputV1Serde: Serde<MatrixValidationInputV1> = defineSerde<MatrixValidationInputV1>({kind:'enum',tag:"kind",variants:[
{name:"matrix",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => EvidenceMatrixDraftSerde.shape}}
}}},
{name:"cell",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => EvidenceMatrixCellDraftSerde.shape}},
  "matrix": {shape: {kind: 'ref', resolve: () => EvidenceMatrixSerde.shape}}
}}},
{name:"statement",shape:{kind:'struct',denyUnknown:true,fields:{
  "statement": {shape: {kind: 'ref', resolve: () => EvidenceMatrixStatementSerde.shape}},
  "priorStatementIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}}}
]});

export interface MatrixValidationDecisionV1 {
  readonly "rejection": (MatrixRejectionV1 | null);
}

export const MatrixValidationDecisionV1Serde: Serde<MatrixValidationDecisionV1> = defineSerde<MatrixValidationDecisionV1>({kind:'struct',denyUnknown:true,fields:{
  "rejection": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => MatrixRejectionV1Serde.shape}}}
}});

export type MatrixRejectionV1 =
  "matrix"
  | "cell"
  | "statement";

export const MatrixRejectionV1Serde: Serde<MatrixRejectionV1> = defineSerde<MatrixRejectionV1>({kind:'enum',variants:[
{name:"matrix",shape:{kind:'unit'},unit:true},
{name:"cell",shape:{kind:'unit'},unit:true},
{name:"statement",shape:{kind:'unit'},unit:true}
]});

export interface EvidenceMatrixDimension {
  readonly "id": string;
  readonly "label": string;
}

export const EvidenceMatrixDimensionSerde: Serde<EvidenceMatrixDimension> = defineSerde<EvidenceMatrixDimension>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "label": {shape: {kind: 'string'}}
}});

export interface EvidenceMatrixDraft {
  readonly "id": (string | null);
  readonly "projectId": string;
  readonly "title": string;
  readonly "paperIds": readonly (string)[];
  readonly "dimensions": readonly (EvidenceMatrixDimension)[];
  readonly "expectedRevision": (bigint | null);
  readonly "changeReason": string;
}

export const EvidenceMatrixDraftSerde: Serde<EvidenceMatrixDraft> = defineSerde<EvidenceMatrixDraft>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'option', item: {kind: 'string'}}},
  "projectId": {shape: {kind: 'string'}},
  "title": {shape: {kind: 'string'}},
  "paperIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "dimensions": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => EvidenceMatrixDimensionSerde.shape}}},
  "expectedRevision": {shape: {kind: 'option', item: {kind: 'i64'}}},
  "changeReason": {shape: {kind: 'string'}}
}});

export interface EvidenceMatrix {
  readonly "id": string;
  readonly "projectId": string;
  readonly "title": string;
  readonly "paperIds": readonly (string)[];
  readonly "dimensions": readonly (EvidenceMatrixDimension)[];
  readonly "revision": bigint;
  readonly "createdAt": string;
  readonly "updatedAt": string;
}

export const EvidenceMatrixSerde: Serde<EvidenceMatrix> = defineSerde<EvidenceMatrix>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "projectId": {shape: {kind: 'string'}},
  "title": {shape: {kind: 'string'}},
  "paperIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "dimensions": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => EvidenceMatrixDimensionSerde.shape}}},
  "revision": {shape: {kind: 'i64'}},
  "createdAt": {shape: {kind: 'string'}},
  "updatedAt": {shape: {kind: 'string'}}
}});

export interface EvidenceMatrixStatement {
  readonly "id": string;
  readonly "text": string;
  readonly "epistemicRole": string;
  readonly "evidenceAnchorIds": readonly (string)[];
}

export const EvidenceMatrixStatementSerde: Serde<EvidenceMatrixStatement> = defineSerde<EvidenceMatrixStatement>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "text": {shape: {kind: 'string'}},
  "epistemicRole": {shape: {kind: 'string'}},
  "evidenceAnchorIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}});

export interface EvidenceMatrixCellDraft {
  readonly "matrixId": string;
  readonly "paperId": string;
  readonly "dimensionId": string;
  readonly "coverageState": string;
  readonly "coverageNote": string;
  readonly "statements": readonly (EvidenceMatrixStatement)[];
  readonly "expectedRevision": (bigint | null);
  readonly "changeReason": string;
}

export const EvidenceMatrixCellDraftSerde: Serde<EvidenceMatrixCellDraft> = defineSerde<EvidenceMatrixCellDraft>({kind:'struct',denyUnknown:false,fields:{
  "matrixId": {shape: {kind: 'string'}},
  "paperId": {shape: {kind: 'string'}},
  "dimensionId": {shape: {kind: 'string'}},
  "coverageState": {shape: {kind: 'string'}},
  "coverageNote": {shape: {kind: 'string'}, default: ''},
  "statements": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => EvidenceMatrixStatementSerde.shape}}, default: []},
  "expectedRevision": {shape: {kind: 'option', item: {kind: 'i64'}}},
  "changeReason": {shape: {kind: 'string'}}
}});

export interface EvidenceMatrixCell {
  readonly "id": string;
  readonly "matrixId": string;
  readonly "paperId": string;
  readonly "dimensionId": string;
  readonly "coverageState": string;
  readonly "coverageNote": string;
  readonly "statements": readonly (EvidenceMatrixStatement)[];
  readonly "provenanceKind": string;
  readonly "revision": bigint;
  readonly "createdAt": string;
  readonly "updatedAt": string;
}

export const EvidenceMatrixCellSerde: Serde<EvidenceMatrixCell> = defineSerde<EvidenceMatrixCell>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "matrixId": {shape: {kind: 'string'}},
  "paperId": {shape: {kind: 'string'}},
  "dimensionId": {shape: {kind: 'string'}},
  "coverageState": {shape: {kind: 'string'}},
  "coverageNote": {shape: {kind: 'string'}},
  "statements": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => EvidenceMatrixStatementSerde.shape}}},
  "provenanceKind": {shape: {kind: 'string'}},
  "revision": {shape: {kind: 'i64'}},
  "createdAt": {shape: {kind: 'string'}},
  "updatedAt": {shape: {kind: 'string'}}
}});

/** Original MatrixRejectionV1::message literal mapping. */
export function matrixRejectionV1Message(value: MatrixRejectionV1): string {
  if (value === "matrix") return "证据矩阵参数无效";
  if (value === "cell") return "证据矩阵单元参数无效";
  if (value === "statement") return "矩阵陈述参数无效";
  throw new Error('invalid MatrixRejectionV1');
}


export function matrixValidationMatchesDecision(input:MatrixValidationInputV1,value:MatrixValidationDecisionV1):boolean{
 return value.rejection===null||input.kind===value.rejection;
}
