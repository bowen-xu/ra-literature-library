select c.id, c.run_id, r.provider_id, r.model_id, c.candidate_kind,
       c.schema_version, c.current_revision, c.review_state,
       c.validation_status, c.original_payload_hash, c.created_at,
       c.updated_at, c.evidence_bundle_id
from core_ai_candidates_v1 c
join core_ai_runs_v1 r on r.id = c.run_id
where c.id = ?1
