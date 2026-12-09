select s.id, s.item_id, b.title, s.attachment_id, s.content_sha256,
       s.page_index, s.page_label, s.quote_exact, s.quote_prefix, s.quote_suffix
from source_anchors s
join bibliographic_items b on b.id = s.item_id and b.trashed_at is null
join attachments a on a.id = s.attachment_id and a.item_id = s.item_id and a.content_sha256 = s.content_sha256
where s.id = ?1
