select a.id, a.item_id, b.title, a.content_sha256,
       coalesce((select j.state from full_text_index_jobs j where j.attachment_id = a.id order by j.updated_at desc limit 1), 'pending')
from attachments a
join bibliographic_items b on b.id = a.item_id and b.trashed_at is null
where a.id = ?1
