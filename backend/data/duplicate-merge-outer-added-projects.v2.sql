select project_id from core_project_members_v1 source where source.item_id = ?1
         and not exists(select 1 from core_project_members_v1 target where target.item_id = ?2 and target.project_id = source.project_id)
