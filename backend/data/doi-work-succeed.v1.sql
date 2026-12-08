UPDATE literature_library__doi_work SET state = 'succeeded', value_json = ?2
WHERE work_id = ?1 AND state = 'active'
