select exists(select 1 from core_project_members_v1 where project_id = ?1 and item_id = ?2)
