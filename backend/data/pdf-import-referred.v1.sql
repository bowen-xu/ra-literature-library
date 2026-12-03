select exists(select 1 from agent_paper_analysis_bindings where paper_id = ?1)
         or exists(select 1 from agent_paper_analysis_submissions where paper_id = ?1)
