select case when typeof(cache) in ('text','blob') and json_valid(cast(cache as text)) then cast(cache as text) else null end from nal_query_collections where id=1 and revision=?1
