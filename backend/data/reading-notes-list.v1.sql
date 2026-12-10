select s.block_id, s.page_id, s.note_type, s.color, s.current_anchor_id,
       s.paper_id_snapshot, s.paper_title_snapshot, s.attachment_id_snapshot,
       s.content_sha256, s.page_index, s.page_label, s.rects_json,
       s.quote_exact, s.quote_prefix, s.quote_suffix, s.selector_json,
       exists(select 1 from bibliographic_items p where p.id = s.paper_id_snapshot) as paper_exists,
       exists(select 1 from bibliographic_items p where p.id = s.paper_id_snapshot and p.trashed_at is not null) as paper_trashed,
       (select a.content_sha256 from attachments a where a.id = s.attachment_id_snapshot) as current_sha256
from reading_note_sources s
where (?1 is null or s.paper_id_snapshot = ?1)
  and (?2 is null or s.note_type = ?2)
  and (?3 = '' or s.block_id > ?3)
order by s.block_id
