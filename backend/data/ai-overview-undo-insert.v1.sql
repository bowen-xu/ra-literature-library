insert into ai_overview_confirmation_undos
  (id, batch_id, idempotency_key, created_at)
values (?1, ?2, ?3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
