select r.id from structured_resources r left join structured_paper_template_owners o on o.template_id=r.id where coalesce(r.paper_id,o.paper_id)=?1 and r.kind=?2
