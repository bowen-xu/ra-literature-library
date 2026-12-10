select source_snapshot_id from structured_resource_revisions where resource_id=?1 and content_json is ?2 order by revision desc limit 1
