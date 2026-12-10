update source_anchors set rects_json = ?2, selector_json = ?3
where id = ?1 and attachment_id = ?4 and content_sha256 = ?5 and page_index = ?6
