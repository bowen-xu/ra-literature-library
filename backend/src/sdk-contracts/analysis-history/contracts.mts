/** Migrated from packages/workbench-native-sdk/src/analysis_history/contracts.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export interface PaperAnalysisWorkflow {
  readonly "id": string;
  readonly "activeClientRequestId": (string | null);
  readonly "conversationId": (string | null);
  readonly "paperId": string;
  readonly "contextSnapshotId": string;
  readonly "status": string;
  readonly "providerId": string;
  readonly "modelId": string;
  readonly "reasoningEffort": (string | null);
  readonly "promptSetVersion": string;
  readonly "activeTurnKind": (string | null);
  readonly "revision": bigint;
  readonly "supersedesWorkflowId": (string | null);
  readonly "createdAt": string;
  readonly "updatedAt": string;
  readonly "completedAt": (string | null);
  readonly "turns": readonly (PaperAnalysisTurn)[];
}

export const PaperAnalysisWorkflowSerde: Serde<PaperAnalysisWorkflow> = defineSerde<PaperAnalysisWorkflow>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "activeClientRequestId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "conversationId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "paperId": {shape: {kind: 'string'}},
  "contextSnapshotId": {shape: {kind: 'string'}},
  "status": {shape: {kind: 'string'}},
  "providerId": {shape: {kind: 'string'}},
  "modelId": {shape: {kind: 'string'}},
  "reasoningEffort": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "promptSetVersion": {shape: {kind: 'string'}},
  "activeTurnKind": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "revision": {shape: {kind: 'i64'}},
  "supersedesWorkflowId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "createdAt": {shape: {kind: 'string'}},
  "updatedAt": {shape: {kind: 'string'}},
  "completedAt": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "turns": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAnalysisTurnSerde.shape}}}
}});

export interface PaperAnalysisTurn {
  readonly "id": string;
  readonly "workflowId": string;
  readonly "ordinal": bigint;
  readonly "kind": string;
  readonly "status": string;
  readonly "candidateId": (string | null);
  readonly "createdAt": string;
  readonly "finishedAt": (string | null);
  readonly "attempts": readonly (PaperAnalysisAttempt)[];
}

export const PaperAnalysisTurnSerde: Serde<PaperAnalysisTurn> = defineSerde<PaperAnalysisTurn>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "workflowId": {shape: {kind: 'string'}},
  "ordinal": {shape: {kind: 'i64'}},
  "kind": {shape: {kind: 'string'}},
  "status": {shape: {kind: 'string'}},
  "candidateId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "createdAt": {shape: {kind: 'string'}},
  "finishedAt": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "attempts": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAnalysisAttemptSerde.shape}}}
}});

export interface PaperAnalysisAttempt {
  readonly "id": string;
  readonly "turnId": string;
  readonly "sharedConversationId": (string | null);
  readonly "sharedTurnOutcome": (string | null);
  readonly "sharedRequestId": (string | null);
  readonly "sharedTurnId": (string | null);
  readonly "sharedAiRunId": (string | null);
  readonly "sharedCandidateId": (string | null);
  readonly "sharedTerminalStatus": (string | null);
  readonly "attempt": bigint;
  readonly "status": string;
  readonly "normalizedMessages": readonly (PaperAnalysisMessage)[];
  readonly "providerId": string;
  readonly "modelId": string;
  readonly "reasoningEffort": (string | null);
  readonly "aiRunId": (string | null);
  readonly "candidateId": (string | null);
  readonly "inputHash": (string | null);
  readonly "outputHash": (string | null);
  readonly "inputTokens": (bigint | null);
  readonly "outputTokens": (bigint | null);
  readonly "errorCode": (string | null);
  readonly "errorMessage": (string | null);
  readonly "createdAt": string;
  readonly "startedAt": (string | null);
  readonly "finishedAt": (string | null);
  readonly "recoveryReason": (string | null);
  readonly "recoveryVersion": (bigint | null);
  readonly "recoveredAt": (string | null);
}

export const PaperAnalysisAttemptSerde: Serde<PaperAnalysisAttempt> = defineSerde<PaperAnalysisAttempt>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "turnId": {shape: {kind: 'string'}},
  "sharedConversationId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "sharedTurnOutcome": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "sharedRequestId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "sharedTurnId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "sharedAiRunId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "sharedCandidateId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "sharedTerminalStatus": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "attempt": {shape: {kind: 'i64'}},
  "status": {shape: {kind: 'string'}},
  "normalizedMessages": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAnalysisMessageSerde.shape}}},
  "providerId": {shape: {kind: 'string'}},
  "modelId": {shape: {kind: 'string'}},
  "reasoningEffort": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "aiRunId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "candidateId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "inputHash": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "outputHash": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "inputTokens": {shape: {kind: 'option', item: {kind: 'i64'}}, skipNone: true},
  "outputTokens": {shape: {kind: 'option', item: {kind: 'i64'}}, skipNone: true},
  "errorCode": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "errorMessage": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "createdAt": {shape: {kind: 'string'}},
  "startedAt": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "finishedAt": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "recoveryReason": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "recoveryVersion": {shape: {kind: 'option', item: {kind: 'i64'}}, skipNone: true},
  "recoveredAt": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true}
}});

export interface PaperAnalysisMessage {
  readonly "kind": PaperAnalysisMessageKind;
  readonly "content": string;
  readonly "sourceTurnId": (string | null);
}

export const PaperAnalysisMessageSerde: Serde<PaperAnalysisMessage> = defineSerde<PaperAnalysisMessage>({kind:'struct',denyUnknown:true,fields:{
  "kind": {shape: {kind: 'ref', resolve: () => PaperAnalysisMessageKindSerde.shape}},
  "content": {shape: {kind: 'string'}},
  "sourceTurnId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true}
}});

export type PaperAnalysisMessageKind =
  "system_context"
  | "task_prompt"
  | "assistant_candidate"
  | "transition";

export const PaperAnalysisMessageKindSerde: Serde<PaperAnalysisMessageKind> = defineSerde<PaperAnalysisMessageKind>({kind:'enum',variants:[
{name:"system_context",shape:{kind:'unit'},unit:true},
{name:"task_prompt",shape:{kind:'unit'},unit:true},
{name:"assistant_candidate",shape:{kind:'unit'},unit:true},
{name:"transition",shape:{kind:'unit'},unit:true}
]});


export function paperAnalysisMessage(kind: PaperAnalysisMessageKind, content:string): PaperAnalysisMessage {
  return {kind,content,sourceTurnId:null};
}
