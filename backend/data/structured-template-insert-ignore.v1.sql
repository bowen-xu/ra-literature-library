insert into structured_resources(id,kind,title) values(?1,'readingTemplate',?2) on conflict(id) do nothing
