select id, source_page_id, source_block_id, target_kind, target_id,
                     relation_type, target_snapshot_json, created_at from core_note_links_v1 order by id
