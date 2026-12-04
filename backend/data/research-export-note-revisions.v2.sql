select id, page_id, page_revision, schema_version, document_json, reason,
                     created_at, is_pinned from core_note_revisions_v1 order by page_id, page_revision
