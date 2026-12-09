select candidate.id, run.scope_hash, revision.payload_hash,
       run.input_tokens, run.output_tokens
from core_ai_candidates_v1 candidate
join core_ai_candidate_revisions_v1 revision
  on revision.candidate_id = candidate.id and revision.revision = candidate.current_revision
join core_ai_runs_v1 run on run.id = candidate.run_id
where candidate.run_id = ?1 and candidate.candidate_kind = ?2
limit 1
