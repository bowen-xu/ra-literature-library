select i.id, a.id, i.title, a.display_name
  from bibliographic_items i join attachments a on a.item_id = i.id
 where i.trashed_at is null and a.attachment_kind = 'pdf'
   and instr(lower(i.title||' '||a.display_name), lower(?1)) > 0
 order by i.updated_at desc, a.id
 limit 60
