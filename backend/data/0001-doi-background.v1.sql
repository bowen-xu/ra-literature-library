CREATE TABLE literature_library__doi_work (
  work_id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('active', 'failed', 'succeeded')),
  expected_phase INTEGER NOT NULL CHECK(expected_phase IN (1, 2)),
  input_json TEXT NOT NULL,
  resolver_json TEXT,
  job_id TEXT NOT NULL,
  result_id TEXT NOT NULL,
  value_json TEXT,
  error_json TEXT
);
CREATE INDEX literature_library__doi_work_request ON literature_library__doi_work(request_id);
