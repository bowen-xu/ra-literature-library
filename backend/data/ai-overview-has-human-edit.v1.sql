select exists(
    select 1 from ai_overview_field_confirmations f
    join ai_overview_confirmation_batches b on b.id = f.batch_id
    left join ai_overview_confirmation_undos u on u.batch_id = b.id
    left join ai_overview_field_review_resets r on r.field_confirmation_id = f.id
    where f.candidate_id = ?1 and f.decision_kind = 'human_edited' and u.id is null and r.id is null
) as value
