select page_index, page_text
from attachment_page_texts
where attachment_id = ?1
order by page_index asc
