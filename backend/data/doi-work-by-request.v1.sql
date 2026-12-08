SELECT work_id, request_id, fingerprint, state, expected_phase, input_json, resolver_json, job_id, result_id, value_json, error_json
FROM literature_library__doi_work WHERE request_id = ?1 ORDER BY rowid DESC LIMIT 1
