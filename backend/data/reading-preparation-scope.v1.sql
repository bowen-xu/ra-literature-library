select turn_id, paper_id, paper_context_snapshot_id, context_hash
         from agent_paper_submission_scopes where conversation_id = ?1 and request_id = ?2
