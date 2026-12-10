select exists(select 1 from structured_resource_legacy_versions where legacy_id=?1 and legacy_revision=?2)
