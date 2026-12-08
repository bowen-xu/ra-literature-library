select a.id, a.content_sha256, a.item_id
  from attachments a join bibliographic_items i on i.id = a.item_id
 where a.id = ?1 and i.trashed_at is null
