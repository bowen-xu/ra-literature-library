select distinct page_id from reading_note_sources
where paper_id_snapshot = ?1
  and (note_type = 'highlight' or (note_type = 'annotation' and trim(quote_exact) <> ''))
