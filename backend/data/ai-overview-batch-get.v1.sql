select b.id, b.candidate_id, b.candidate_revision, b.scope_kind,
       b.paper_id, b.project_id, b.idempotency_key, b.created_at,
       u.created_at as undone_at
from ai_overview_confirmation_batches b
left join ai_overview_confirmation_undos u on u.batch_id = b.id
where b.id = ?1
