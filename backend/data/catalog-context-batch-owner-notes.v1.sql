select paper_id_snapshot, page_id
  from reading_note_sources
 where paper_id_snapshot in (select value from json_each(?1))
 order by paper_id_snapshot, page_id
