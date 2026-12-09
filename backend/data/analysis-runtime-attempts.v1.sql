select id, turn_id, attempt, status, normalized_messages_json,
       provider_id, model_id, reasoning_effort, ai_run_id, candidate_id,
       input_hash, output_hash, input_tokens, output_tokens,
       error_code, error_message, created_at, started_at, finished_at
from paper_analysis_turn_attempts
where turn_id = ?1
order by attempt
