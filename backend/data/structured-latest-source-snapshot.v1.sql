select source_snapshot_id from structured_resource_revisions where resource_id=?1 and source_snapshot_id is not null order by revision desc limit 1
