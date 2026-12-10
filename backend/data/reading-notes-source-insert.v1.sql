insert into reading_note_sources (
  block_id, page_id, note_type, color, current_anchor_id,
  paper_id_snapshot, paper_title_snapshot, attachment_id_snapshot, attachment_name_snapshot,
  content_sha256, page_index, page_label, rects_json, quote_exact, quote_prefix, quote_suffix,
  selector_json, locator_version, created_at, updated_at
) values (
  ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
)
