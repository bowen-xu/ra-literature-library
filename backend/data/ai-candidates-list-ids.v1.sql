select c.id
from core_ai_candidates_v1 c
join ai_evidence_items e on e.bundle_id = c.evidence_bundle_id and e.ordinal = 0
where (?1 is null or exists(
    select 1 from core_project_members_v1 p where p.project_id = ?1 and p.item_id = e.paper_id
))
and (?2 is null or (e.paper_id = ?2 and not exists(
    select 1 from ai_evidence_items other
    where other.bundle_id = c.evidence_bundle_id and other.paper_id != ?2
)))
order by c.updated_at desc, c.id desc
