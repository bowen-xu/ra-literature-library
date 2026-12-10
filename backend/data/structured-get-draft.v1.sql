select id,resource_id,base_revision,revision,content,content_hash,creator_conversation_id,errors_json from structured_resource_drafts where resource_id=?1 and creator_scope=?2
