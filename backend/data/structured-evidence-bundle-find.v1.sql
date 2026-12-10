select id,run_id,scope_hash,retrieval_config_version,validation_status,created_at from core_ai_evidence_bundles_v1 where id=?1 or run_id=?1 limit 1
