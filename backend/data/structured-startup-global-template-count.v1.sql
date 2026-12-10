select count(*) from structured_resources r where r.kind='readingTemplate' and not exists(select 1 from structured_paper_template_owners o where o.template_id=r.id)
