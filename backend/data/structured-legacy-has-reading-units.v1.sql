select exists(select 1 from structured_reading_units where paper_id=?1 and reverted_at is null)
