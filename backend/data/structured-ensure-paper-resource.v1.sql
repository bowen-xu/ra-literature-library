insert into structured_resources(id,kind,paper_id,title) values(?1,?2,?3,?4) on conflict(paper_id,kind) do nothing
