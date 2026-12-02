/** Original RRF fusion, revision filtering, tie order and eight-seed limit. */
import type {CandidateRankV1, ConceptIdentityV1, ConceptRetrievalSeed, LexicalHitV1, VectorObservationV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/concept-retrieval.js';
import {compareUnicode} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/rust-values.js';

type Rank = {-readonly [K in keyof CandidateRankV1]: CandidateRankV1[K]};
function empty(conceptId: string): Rank {return {conceptId, lexicalRank: null, vectorRank: null, vectorDistanceBits: null, vectorRevision: null};}
function rrf(rank: bigint): number {return 1 / (60 + Number(rank));}
export function lexicalHits(ids: readonly string[]): LexicalHitV1[] {return ids.map((conceptId, index) => ({conceptId, rank: BigInt(index + 1)}));}
function f32(bits: number): number {
  const buffer = new ArrayBuffer(4); new DataView(buffer).setUint32(0, bits >>> 0, false); return new DataView(buffer).getFloat32(0, false);
}

export function rankCandidates(lexical: readonly LexicalHitV1[], vector: readonly VectorObservationV1[]): CandidateRankV1[] {
  const ranks = new Map<string, Rank>();
  const entry = (conceptId: string): Rank => {let rank = ranks.get(conceptId); if (rank === undefined) {rank = empty(conceptId); ranks.set(conceptId, rank);} return rank;};
  for (const hit of lexical) entry(hit.conceptId).lexicalRank = hit.rank;
  for (const [index, hit] of vector.entries()) {
    if (!hit.valid) continue;
    Object.assign(entry(hit.conceptId), {vectorRank: BigInt(index + 1), vectorDistanceBits: hit.distanceBits, vectorRevision: hit.subjectRevision});
  }
  return [...ranks.values()].sort((left, right) => compareUnicode(left.conceptId, right.conceptId));
}

export function projectSeed(rank: CandidateRankV1, identity: ConceptIdentityV1 | null): ConceptRetrievalSeed | null {
  if (identity === null) return null;
  if (rank.vectorRank !== null && rank.vectorRevision !== identity.revision && rank.lexicalRank === null) return null;
  const vectorCurrent = rank.vectorRank !== null && rank.vectorRevision === identity.revision;
  const matchedBy = [...(rank.lexicalRank === null ? [] : ['lexical']), ...(vectorCurrent ? ['vector'] : [])];
  return {conceptId: rank.conceptId, conceptRevision: identity.revision, label: identity.label, preferredTerm: identity.preferredTerm,
    matchedBy, lexicalRank: rank.lexicalRank, vectorRank: vectorCurrent ? rank.vectorRank : null,
    vectorDistance: vectorCurrent && rank.vectorDistanceBits !== null ? f32(rank.vectorDistanceBits) : null,
    rrfScore: (rank.lexicalRank === null ? 0 : rrf(rank.lexicalRank)) + (rank.vectorRank === null ? 0 : rrf(rank.vectorRank))};
}

export function selectSeeds(seeds: readonly ConceptRetrievalSeed[]): ConceptRetrievalSeed[] {
  return [...seeds].sort((left, right) => right.rrfScore - left.rrfScore || compareUnicode(left.conceptId, right.conceptId)).slice(0, 8);
}
