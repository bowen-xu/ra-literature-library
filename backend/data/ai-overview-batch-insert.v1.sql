insert into ai_overview_confirmation_batches
  (id, candidate_id, candidate_revision, scope_kind, paper_id, project_id,
   previous_candidate_review_state, idempotency_key, created_at)
values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
