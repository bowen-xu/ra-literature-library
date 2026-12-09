select evidence_item_id
from ai_evidence_inspections
where candidate_id = ?1 and candidate_revision = ?2
order by viewed_at, evidence_item_id
