// Synthetic rows of Core's run, evidence, recovery-audit, browser-capture and
// parse-run records that still refer by foreign key to library rows, for the
// upgrade acceptance of Core migration 241. The rows are seeded on the deployed
// v240 structure after the take-back fixture's library rows.
import type {Connection} from '../../../../ra-workbench/services/core/src/storage/connection.mts';
import {at, ids, type Rows} from './import-takeback-fixture.mts';

const uuid = (digit: string) => `${digit.repeat(8)}-0000-4000-8000-${digit.repeat(12)}`;
/** The Core tables migration 241 rebuilds. */
export const records = ['ai_runs', 'ai_evidence_items', 'ai_candidate_recovery_audits', 'browser_capture_items', 'browser_capture_attachments', 'docling_parse_runs'] as const;
export const recordIds = {
  session: uuid('g'),
  /** `taken`'s attachment has an anchor that saved evidence cites; `other`'s has no such protection. */
  attachments: {taken: uuid('h'), other: uuid('i')},
  anchors: {taken: uuid('j')},
  /** `cited` names the snapshot of the item that owns it, `evidence` owns the bundle, `candidate` the candidate, `kept` names `kept`'s snapshot. */
  runs: {cited: uuid('k'), evidence: uuid('l'), candidate: uuid('m'), kept: uuid('n')},
  bundle: uuid('o'), evidence: uuid('p'), candidate: uuid('q'), audit: uuid('r'),
  /** Browser capture rows for `taken`, `other` and `kept`; the attachment row names `taken`'s attachment. */
  captures: {taken: uuid('s'), other: uuid('t'), kept: uuid('u')}, captureAttachment: uuid('v'),
  /** `taken` and `other` name their own attachment; `cross` names `other` with `taken`'s attachment. */
  parses: {taken: uuid('w'), other: uuid('x'), cross: uuid('y')},
  content: {taken: '1'.repeat(64), other: '2'.repeat(64)},
} as const;

export const recordRows = async (db: Connection): Promise<Rows> => Object.fromEntries(await Promise.all(records.map(async table => [table, await db.all<Record<string, unknown>>(`select * from ${table} order by 1, 2`)])));

export async function seedRecords(db: Connection): Promise<void> {
  const {kept, taken, other, snapshots, workflow} = ids;
  const {session, attachments, anchors, runs, bundle, evidence, candidate, audit, captures, captureAttachment, parses, content} = recordIds;
  const run = async (sql: string, parameters: readonly string[] = []): Promise<void> => {
    try {await db.run(sql, parameters);} catch (cause) {throw new Error(`SEED FAILED: ${sql.slice(0, 96)}`, {cause});}
  };
  for (const [hash, name] of [[content.taken, 'taken.pdf'], [content.other, 'other.pdf']] as const)
    await run("insert into content_objects(sha256,relative_path,mime_type,byte_size,created_at) values(?1,?2,'application/pdf',7,?3)", [hash, `aa/${name}`, at]);
  await run("insert into attachments(id,item_id,content_sha256,display_name,created_at) values(?1,?2,?3,'taken.pdf',?4)", [attachments.taken, taken, content.taken, at]);
  await run("insert into attachments(id,item_id,content_sha256,display_name,created_at) values(?1,?2,?3,'other.pdf',?4)", [attachments.other, other, content.other, at]);
  await run("insert into source_anchors(id,item_id,attachment_id,content_sha256,page_index,created_at) values(?1,?2,?3,?4,0,?5)", [anchors.taken, taken, attachments.taken, content.taken, at]);
  const insertRun = "insert into ai_runs(id,task_kind,status,provider_id,model_id,pipeline_version,prompt_version,output_schema_version,scope_hash,max_input_tokens,max_output_tokens,timeout_ms,created_at,updated_at";
  for (const [id, snapshot] of [[runs.cited, snapshots.cited], [runs.kept, snapshots.kept]] as const)
    await run(`${insertRun},context_snapshot_id) values(?1,'reference_extraction','failed','fixture-generation','synthetic-model','v1','v1',1,?2,1000,1000,1000,?3,?3,?4)`, [id, '0'.repeat(64), at, snapshot]);
  for (const id of [runs.evidence, runs.candidate]) await run(`${insertRun}) values(?1,'reference_extraction','failed','fixture-generation','synthetic-model','v1','v1',1,?2,1000,1000,1000,?3,?3)`, [id, '0'.repeat(64), at]);
  await run("insert into ai_evidence_bundles(id,run_id,scope_hash,retrieval_config_version,validation_status,created_at) values(?1,?2,?3,'v1','valid',?4)", [bundle, runs.evidence, '0'.repeat(64), at]);
  await run("insert into ai_evidence_items(id,bundle_id,citation_key,ordinal,anchor_id,paper_id,paper_title,attachment_id,content_sha256,page_index,quote_exact,context_text,relation_kind,validation_status,created_at) values(?1,?2,'k1',0,?3,?4,'Taken',?5,?6,0,'quote','context','direct_quote','valid',?7)",
    [evidence, bundle, anchors.taken, taken, attachments.taken, content.taken, at]);
  await run("insert into ai_candidates(id,run_id,evidence_bundle_id,candidate_kind,schema_version,validation_status,original_payload_hash,created_at,updated_at) values(?1,?2,?3,'paper_overview_unit_v1',1,'valid',?4,?5,?5)", [candidate, runs.candidate, bundle, 'a'.repeat(64), at]);
  await run("insert into ai_candidate_recovery_audits(id,candidate_id,run_id,workflow_id,recovery_kind,recovery_reason,recovery_version,original_run_status,recovered_at) values(?1,?2,?3,?4,'paper_overview','synthetic',1,'failed',?5)", [audit, candidate, runs.candidate, workflow, at]);
  await run("insert into browser_capture_sessions(scope,session_id,operation,request_sha256,payload_json,receipt_json,created_at) values('fixture',?1,'items',?2,'{}','{}',?3)", [session, 'b'.repeat(64), at]);
  for (const [item, external] of [[taken, captures.taken], [other, captures.other], [kept, captures.kept]] as const)
    await run("insert into browser_capture_items(scope,session_id,external_id,item_id,original_item_type,raw_json) values('fixture',?1,?2,?3,'document','{}')", [session, external, item]);
  await run("insert into browser_capture_attachments(scope,session_id,external_id,item_id,attachment_id,request_sha256,metadata_json,content_sha256,receipt_json,created_at) values('fixture',?1,?2,?3,?4,?5,'{}',?6,'{}',?7)",
    [session, captureAttachment, taken, attachments.taken, 'c'.repeat(64), content.taken, at]);
  const insertParse = "insert into docling_parse_runs(id,item_id,attachment_id,content_sha256,service_base_url,docling_status,parse_status,raw_response,created_at,finished_at) values(?1,?2,?3,?4,'http://127.0.0.1:1','ok','success','{}',?5,?5)";
  for (const [id, item, attachment, hash] of [[parses.taken, taken, attachments.taken, content.taken], [parses.other, other, attachments.other, content.other], [parses.cross, other, attachments.taken, content.taken]] as const)
    await run(insertParse, [id, item, attachment, hash, at]);
}
