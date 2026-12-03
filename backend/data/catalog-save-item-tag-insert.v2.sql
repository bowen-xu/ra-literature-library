insert into item_tags (item_id, tag_id)
select ?1, id from core_tags_v1 where name = ?2 collate nocase
