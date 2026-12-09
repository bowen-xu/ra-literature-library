select exists(select 1 from ai_overview_confirmation_undos where idempotency_key = ?1) as value
