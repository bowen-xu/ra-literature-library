insert into ai_evidence_inspections
  (id, candidate_id, candidate_revision, evidence_item_id, viewed_at)
values (?1, ?2, ?3, ?4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
on conflict(candidate_id, candidate_revision, evidence_item_id) do nothing
