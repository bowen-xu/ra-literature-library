select id, paper_id, context_snapshot_id, status, provider_id, model_id,
       reasoning_effort, prompt_set_version, active_turn_kind, revision,
       supersedes_workflow_id, created_at, updated_at, completed_at
from paper_analysis_workflows
where id = ?1
