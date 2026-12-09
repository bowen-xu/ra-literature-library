select e.id, e.citation_key, e.ordinal, e.anchor_id, e.paper_id, e.paper_title,
       e.attachment_id, e.content_sha256, e.page_index, e.page_label, e.quote_exact,
       e.quote_prefix, e.quote_suffix, e.context_text, e.relation_kind,
       e.validation_status,
       case
           when s.id is null or a.id is null then 'missing'
           when s.item_id <> e.paper_id
             or s.attachment_id <> e.attachment_id
             or s.content_sha256 <> e.content_sha256
             or a.content_sha256 <> e.content_sha256
             or s.page_index <> e.page_index
             or coalesce(s.page_label, '') <> coalesce(e.page_label, '')
             or s.quote_exact <> e.quote_exact
             or s.quote_prefix <> e.quote_prefix
             or s.quote_suffix <> e.quote_suffix then 'stale'
           when json_array_length(s.rects_json) = 0 then 'page_level'
           else 'exact'
       end as current_anchor_status,
       e.created_at
from ai_evidence_items e
left join source_anchors s on s.id = e.anchor_id
left join attachments a on a.id = s.attachment_id
where e.bundle_id = ?1 order by e.ordinal
