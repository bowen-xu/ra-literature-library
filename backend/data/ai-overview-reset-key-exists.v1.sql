select exists(select 1 from ai_overview_field_review_resets where idempotency_key = ?1) as value
