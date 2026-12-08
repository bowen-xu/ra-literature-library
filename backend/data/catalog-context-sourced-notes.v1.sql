select distinct page_id
  from reading_note_sources
 where page_id in (select value from json_each(?1))
 order by page_id
