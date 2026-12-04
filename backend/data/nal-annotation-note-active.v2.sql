select exists(select 1 from core_note_pages_v1 where id = ?1 and status = 'active')
