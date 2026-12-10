select revision,content_json,source_snapshot_id from structured_resource_revisions where resource_id=?1 and revision<?2 order by revision desc
