select citation_key,attachment_id,content_sha256,page_index,quote_exact from ai_evidence_items where paper_id=?1 order by created_at,id
