insert into ai_overview_field_confirmations
  (id, batch_id, candidate_id, candidate_revision, field_kind,
   field_payload_hash, decision_kind, target_reading_unit_id,
   target_applied_revision, previous_snapshot_json, created_at)
values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
