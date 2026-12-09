/** Literature-owned internal types for concept network retrieval and trace persistence. */

export interface ConceptRetrievalPreviewDraft {
  readonly clientRequestId: string;
  readonly paperId: string | null;
  readonly query: string;
}

export interface ConceptRetrievalSeed {
  readonly conceptId: string;
  readonly conceptRevision: bigint;
  readonly label: string;
  readonly preferredTerm: string;
  readonly matchedBy: readonly string[];
  readonly lexicalRank: bigint | null;
  readonly vectorRank: bigint | null;
  readonly vectorDistance: number | null;
  readonly rrfScore: number;
}

export interface ConceptRetrievalEdge {
  readonly relationAssertionId: string;
  readonly relationRevision: bigint;
  readonly subjectConceptId: string;
  readonly subjectLabel: string;
  readonly predicateKind: string;
  readonly objectConceptId: string;
  readonly objectLabel: string;
  readonly hop: bigint;
}

export interface ConceptRetrievalSource {
  readonly anchorId: string;
  readonly conceptId: string;
  readonly conceptLabel: string;
  readonly paperId: string;
  readonly paperTitle: string;
  readonly sourceKind: string;
  readonly sourceSubjectId: string;
  readonly sourceSubjectRevision: bigint;
  readonly pageIndex: bigint;
  readonly pageLabel: string | null;
  readonly quoteExact: string;
  readonly contextText: string;
  readonly selected: boolean;
  readonly omissionReason: string | null;
}

export interface LexicalHitV1 {
  readonly conceptId: string;
  readonly rank: bigint;
}

export interface VectorObservationV1 {
  readonly conceptId: string;
  readonly subjectRevision: bigint;
  readonly distanceBits: number;
  readonly valid: boolean;
}

export interface CandidateRankV1 {
  readonly conceptId: string;
  readonly lexicalRank: bigint | null;
  readonly vectorRank: bigint | null;
  readonly vectorDistanceBits: number | null;
  readonly vectorRevision: bigint | null;
}

export interface ConceptIdentityV1 {
  readonly revision: bigint;
  readonly label: string;
  readonly preferredTerm: string;
}

export interface SourceObservationV1 {
  readonly anchorId: string;
  readonly conceptId: string;
  readonly conceptLabel: string;
  readonly paperId: string;
  readonly paperTitle: string;
  readonly sourceSubjectId: string;
  readonly sourceSubjectRevision: bigint;
  readonly pageIndex: bigint;
  readonly pageLabel: string | null;
  readonly quoteExact: string;
  readonly text: string;
  readonly detail: string;
}
