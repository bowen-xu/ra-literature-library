insert into ai_overview_field_review_resets
  (id, field_confirmation_id, idempotency_key, created_at)
values (?1, ?2, ?3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
