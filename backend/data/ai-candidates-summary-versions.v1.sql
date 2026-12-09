select id, candidate_id, candidate_revision, version, summary_text,
       source_kind, is_selected, created_at, discarded_at
from core_ai_candidate_summary_versions_v1
where candidate_id = ?1
order by candidate_revision, version
