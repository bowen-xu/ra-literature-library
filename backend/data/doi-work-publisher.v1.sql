UPDATE literature_library__doi_work SET expected_phase = 2, resolver_json = ?2
WHERE work_id = ?1 AND state = 'active' AND expected_phase = 1
