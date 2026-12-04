select id, candidate_id, candidate_revision, version, summary_text,
                     source_kind, is_selected, idempotency_key, created_at, discarded_at from core_ai_candidate_summary_versions_v1
              order by candidate_id, candidate_revision, version
