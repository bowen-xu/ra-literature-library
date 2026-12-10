insert into structured_resource_legacy_versions(legacy_id,legacy_revision,resource_id,payload_json) values(?1,?2,?3,?4) on conflict(legacy_id,legacy_revision) do nothing
