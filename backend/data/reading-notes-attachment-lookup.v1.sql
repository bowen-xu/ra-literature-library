select a.content_sha256, b.title, a.display_name
from attachments a
join bibliographic_items b on b.id = a.item_id
where a.id = ?1 and a.item_id = ?2
limit 1
