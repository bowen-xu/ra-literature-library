select page_id, note_type, current_anchor_id, paper_id_snapshot, paper_title_snapshot,
       attachment_id_snapshot, content_sha256, page_index, page_label, rects_json,
       quote_exact, quote_prefix, quote_suffix, selector_json, locator_version
  from reading_note_sources
 where block_id = ?1
