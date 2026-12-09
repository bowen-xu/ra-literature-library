select id, candidate_id, candidate_revision, statement_id, evidence_item_id,
       assessment_revision, semantic_relation, rationale, idempotency_key,
       assessed_at
from ai_citation_assessments
where candidate_id = ?1
order by candidate_revision, statement_id, evidence_item_id, assessment_revision
