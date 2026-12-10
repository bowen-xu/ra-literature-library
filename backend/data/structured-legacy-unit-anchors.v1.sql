select s.id,s.quote_exact from reading_unit_evidence_links l join source_anchors s on s.id=l.anchor_id where l.reading_unit_id=?1 order by l.created_at,l.id
