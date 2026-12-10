select page_label, rects_json, quote_exact, quote_prefix, quote_suffix, selector_json
from source_anchors
where id = ?1 and item_id = ?2 and attachment_id = ?3
  and content_sha256 = ?4 and page_index = ?5
limit 1
