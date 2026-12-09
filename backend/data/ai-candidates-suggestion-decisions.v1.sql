select id, candidate_id, candidate_revision, suggestion_id, action,
       resolution_kind, rationale, idempotency_key, target_object_kind,
       target_object_id, target_object_revision, created_at
from ai_suggestion_item_decisions
where candidate_id = ?1
order by created_at, id
