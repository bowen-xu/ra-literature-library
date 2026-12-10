import {LITERATURE_ADOPTED_TABLES, LITERATURE_FOREIGN_KEY_TARGETS, LITERATURE_TRIGGERS} from './plugin-data-schema.mts';
import {LITERATURE_ALGORITHM_STATEMENTS} from './plugin-data-algorithm-statements.mts';
import {LITERATURE_BIBLIOGRAPHY_STATEMENTS} from './plugin-data-bibliography-statements.mts';
import {
  CONNECTOR_CAPTURE_CAPABILITY,
  LITERATURE_BROWSER_CAPTURE_STATEMENTS,
} from './plugin-backend-browser-capture.mts';
import {LITERATURE_AI_CANDIDATES_CAPABILITY} from './plugin-backend-ai-candidates.mts';
import {LITERATURE_AI_TASK_STATEMENTS} from './plugin-backend-ai-tasks.mts';
import {LITERATURE_PAPER_CONTEXT_STATEMENTS} from './plugin-backend-paper-context.mts';
import {LITERATURE_READING_NOTE_STATEMENTS} from './plugin-backend-reading-notes.mts';
import {LITERATURE_STRUCTURED_RESOURCES_CAPABILITY} from './plugin-backend-structured.mts';
import {LITERATURE_STRUCTURED_STATEMENTS} from './plugin-data-structured-statements.mts';
import {LITERATURE_ANALYSIS_WORKFLOW_STATEMENTS} from './plugin-backend-analysis-workflow.mts';
import {LITERATURE_AI_CANDIDATE_STATEMENTS} from './plugin-data-ai-candidate-statements.mts';
import {LITERATURE_CATALOG_STATEMENTS} from './plugin-data-catalog-statements.mts';
import {LITERATURE_EVIDENCE_STATEMENTS} from './plugin-data-evidence-statements.mts';
import {LITERATURE_EXPORT_STATEMENTS} from './plugin-data-export-statements.mts';
import {LITERATURE_KNOWLEDGE_STATEMENTS} from './plugin-data-knowledge-statements.mts';
import {LITERATURE_MERGE_CAPTURE_STATEMENTS} from './plugin-data-merge-statements.mts';
import {LITERATURE_METADATA_STATEMENTS} from './plugin-data-metadata-statements.mts';
import {LITERATURE_NAL_STATEMENTS} from './plugin-data-nal-statements.mts';
import {LITERATURE_RETRIEVAL_STATEMENTS} from './plugin-data-retrieval-statements.mts';
import {LITERATURE_SESSION_STATEMENTS} from './plugin-data-session-statements.mts';
import {DOI_WORK_STATEMENTS} from './plugin-data-doi-work.mts';
import {
  WORD_ATTACHMENT_HASH_STATEMENT,
  WORD_DELETE_OPERATION,
  WORD_DELETE_STATEMENT,
  WORD_LIST_FILE_RESULT,
  WORD_LIST_OPERATION,
  WORD_LIST_STATEMENT,
  WORD_SAVE_OPERATION,
  WORD_SAVE_STATEMENT,
} from './plugin-backend-word-records.mts';

export interface StatementFieldSpec {
  readonly dataType: 'integer' | 'real' | 'text' | 'blob';
  readonly nullable: boolean;
}

export interface StatementSpec {
  readonly id: string;
  readonly path: string;
  readonly access: 'read' | 'write';
  readonly parameters: readonly StatementFieldSpec[];
  readonly columns: readonly StatementFieldSpec[];
}

export interface OperationSpec {
  readonly name: string;
  readonly capability: string;
  readonly access: 'read' | 'write';
  readonly encoding?: 'exact-json';
}

export const LITERATURE_ATTACHMENTS_CAPABILITY = 'literature.attachments';
export const LITERATURE_BIBLIOGRAPHY_CAPABILITY = 'literature.bibliography';
export const LITERATURE_NAL_QUERY_CAPABILITY = 'literature.nal-query-collections';
export const LITERATURE_DUPLICATE_REVIEW_CAPABILITY = 'literature.duplicate-review';
export const LITERATURE_DERIVED_VIEWS_CAPABILITY = 'literature.derived-views';
export const LITERATURE_REFERENCE_RECORDS_CAPABILITY = 'literature.reference-records';
export const LITERATURE_EVIDENCE_MATRIX_CAPABILITY = 'literature.evidence-matrix';
export const LITERATURE_EVIDENCE_READ_CAPABILITY = 'literature.evidence-read';
export const LITERATURE_EVIDENCE_WRITE_CAPABILITY = 'literature.evidence-write';
export const LITERATURE_READING_UNITS_CAPABILITY = 'literature.reading-units';
export const LITERATURE_CONCEPTS_CAPABILITY = 'literature.concepts';
export const LITERATURE_CATALOG_READ_CAPABILITY = 'literature.catalog-read';
export const LITERATURE_CATALOG_SAVE_CAPABILITY = 'literature.catalog-save';
export const LITERATURE_LIFECYCLE_CAPABILITY = 'literature.lifecycle';
export const LITERATURE_IMPORT_JOBS_CAPABILITY = 'literature.import-jobs';
export const LITERATURE_METADATA_CAPABILITY = 'literature.metadata';
export const LITERATURE_NAL_BOOTSTRAP_CAPABILITY = 'literature.nal-bootstrap';
export const LITERATURE_NAL_ANNOTATION_CAPABILITY = 'literature.nal-annotation';
export const LITERATURE_NAL_MUTATION_CAPABILITY = 'literature.nal-mutation';
export const LITERATURE_PDF_IMPORT_CAPABILITY = 'literature.pdf-import';
export const LITERATURE_DOI_PREVIEW_CAPABILITY = 'literature.doi-preview';
export const LITERATURE_DUPLICATE_MERGE_CAPABILITY = 'literature.duplicate-merge';
export const LITERATURE_DUPLICATE_UNDO_CAPABILITY = 'literature.duplicate-undo';
export const LITERATURE_RESEARCH_EXPORT_CAPABILITY = 'literature.research-export';
/** Reading sessions of the kind this package provides; Core asks for their scope, and for the preparation of their submissions. */
export const LITERATURE_READING_SESSIONS_CAPABILITY = 'literature.reading-sessions';
export const LITERATURE_WORD_EXPLANATIONS_CAPABILITY = 'dictionary.word-explanations';

const text: StatementFieldSpec = {dataType: 'text', nullable: false};
const nullableText: StatementFieldSpec = {dataType: 'text', nullable: true};
const integer: StatementFieldSpec = {dataType: 'integer', nullable: false};
const real: StatementFieldSpec = {dataType: 'real', nullable: false};

export {LITERATURE_ADOPTED_TABLES, LITERATURE_FOREIGN_KEY_TARGETS, LITERATURE_TRIGGERS} from './plugin-data-schema.mts';

export const LITERATURE_STATEMENTS: readonly StatementSpec[] = [
  ...DOI_WORK_STATEMENTS,
  ...LITERATURE_AI_TASK_STATEMENTS,
  ...LITERATURE_STRUCTURED_STATEMENTS,
  WORD_LIST_STATEMENT,
  WORD_ATTACHMENT_HASH_STATEMENT,
  WORD_SAVE_STATEMENT,
  WORD_DELETE_STATEMENT,
  {
    id: 'attachment-rename',
    path: 'data/attachment-rename.v1.sql',
    access: 'write',
    parameters: [text, text, text],
    columns: [],
  },
  {
    id: 'attachment-reading-state-save',
    path: 'data/attachment-reading-state-save.v1.sql',
    access: 'write',
    parameters: [text, text, integer, real, nullableText],
    columns: [],
  },
  {
    id: 'attachment-reading-state-get',
    path: 'data/attachment-reading-state-get.v1.sql',
    access: 'read',
    parameters: [text, text],
    columns: [integer, real, nullableText],
  },
  {
    id: 'attachment-is-indexed',
    path: 'data/attachment-is-indexed.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [integer],
  },
  {
    id: 'attachment-index-job-running',
    path: 'data/attachment-index-job-running.v1.sql',
    access: 'write',
    parameters: [text, integer],
    columns: [],
  },
  {
    id: 'attachment-index-pages-delete',
    path: 'data/attachment-index-pages-delete.v1.sql',
    access: 'write',
    parameters: [text],
    columns: [],
  },
  {
    id: 'attachment-index-page-insert',
    path: 'data/attachment-index-page-insert.v1.sql',
    access: 'write',
    parameters: [text, integer, text],
    columns: [],
  },
  {
    id: 'attachment-index-fts',
    path: 'data/attachment-index-fts.v1.sql',
    access: 'write',
    parameters: [text],
    columns: [],
  },
  {
    id: 'attachment-index-job-completed',
    path: 'data/attachment-index-job-completed.v1.sql',
    access: 'write',
    parameters: [text],
    columns: [],
  },
  {
    id: 'nal-query-read',
    path: 'data/nal-query-read.v1.sql',
    access: 'read',
    parameters: [],
    columns: [integer, text, nullableText, integer],
  },
  {
    id: 'nal-query-cache-before-save',
    path: 'data/nal-query-cache-before-save.v1.sql',
    access: 'read',
    parameters: [integer],
    columns: [nullableText],
  },
  {
    id: 'nal-query-save',
    path: 'data/nal-query-save.v1.sql',
    access: 'write',
    parameters: [text, nullableText, integer, integer],
    columns: [],
  },
  {
    id: 'duplicate-candidates-list',
    path: 'data/duplicate-candidates-list.v1.sql',
    access: 'read',
    parameters: [],
    columns: [text, text, text, text, text, text, real],
  },
  {
    id: 'duplicate-merge-history',
    path: 'data/duplicate-merge-history.v1.sql',
    access: 'read',
    parameters: [],
    columns: [text, text, text, text, text, text, text],
  },
  {
    id: 'duplicate-candidate-decide',
    path: 'data/duplicate-candidate-decide.v1.sql',
    access: 'write',
    parameters: [text, text],
    columns: [],
  },
  {
    id: 'derived-view-ids',
    path: 'data/derived-view-ids.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text],
  },
  {
    id: 'derived-view-view',
    path: 'data/derived-view-view.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text, text, text, text, text, text, text, text, text, nullableText, nullableText, text, integer, text, text],
  },
  {
    id: 'derived-view-header',
    path: 'data/derived-view-header.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text, integer, text],
  },
  {
    id: 'derived-view-input-snapshot',
    path: 'data/derived-view-input-snapshot.v1.sql',
    access: 'read',
    parameters: [text, integer, text],
    columns: [text],
  },
  {
    id: 'derived-view-insert',
    path: 'data/derived-view-insert.v1.sql',
    access: 'write',
    parameters: [text, text, text, text, text, text, text, text],
    columns: [],
  },
  {
    id: 'derived-view-update',
    path: 'data/derived-view-update.v1.sql',
    access: 'write',
    parameters: [text, text, text, text, text, text, text, text, integer, integer],
    columns: [],
  },
  {
    id: 'derived-view-revision',
    path: 'data/derived-view-revision.v1.sql',
    access: 'write',
    parameters: [text, text, integer, text, text],
    columns: [],
  },
  {
    id: 'reference-records-ids',
    path: 'data/reference-records-ids.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text],
  },
  {
    id: 'reference-records-record',
    path: 'data/reference-records-record.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text, text, text, text, text, text, text, nullableText, text, nullableText, text, nullableText, text, integer, text, text],
  },
  {
    id: 'reference-records-header',
    path: 'data/reference-records-header.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [integer, text, text],
  },
  {
    id: 'reference-records-anchor-belongs',
    path: 'data/reference-records-anchor-belongs.v1.sql',
    access: 'read',
    parameters: [text, text],
    columns: [integer],
  },
  {
    id: 'reference-records-matched-exists',
    path: 'data/reference-records-matched-exists.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [integer],
  },
  {
    id: 'reference-records-insert',
    path: 'data/reference-records-insert.v1.sql',
    access: 'write',
    parameters: [text, text, text, text, text, text, text, nullableText, text, nullableText, text, nullableText],
    columns: [],
  },
  {
    id: 'reference-records-update',
    path: 'data/reference-records-update.v1.sql',
    access: 'write',
    parameters: [text, text, text, text, text, text, text, nullableText, text, nullableText, text, nullableText, integer, integer],
    columns: [],
  },
  {
    id: 'reference-records-revision',
    path: 'data/reference-records-revision.v1.sql',
    access: 'write',
    parameters: [text, text, integer, text, text],
    columns: [],
  },
  {
    id: 'evidence-matrix-ids',
    path: 'data/evidence-matrix-ids.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text],
  },
  {
    id: 'evidence-matrix-matrix',
    path: 'data/evidence-matrix-matrix.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text, text, text, text, text, integer, text, text],
  },
  {
    id: 'evidence-matrix-cell-keys',
    path: 'data/evidence-matrix-cell-keys.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text, integer],
  },
  {
    id: 'evidence-matrix-cell',
    path: 'data/evidence-matrix-cell.v1.sql',
    access: 'read',
    parameters: [text, integer],
    columns: [text, text, text, text, text, text, text, text, text, text],
  },
  {
    id: 'evidence-matrix-cell-header',
    path: 'data/evidence-matrix-cell-header.v1.sql',
    access: 'read',
    parameters: [text, text, text],
    columns: [text, integer],
  },
  {
    id: 'evidence-matrix-cell-insert',
    path: 'data/evidence-matrix-cell-insert.v1.sql',
    access: 'write',
    parameters: [text, text, text, text, text, text, text],
    columns: [],
  },
  {
    id: 'evidence-matrix-cell-update',
    path: 'data/evidence-matrix-cell-update.v1.sql',
    access: 'write',
    parameters: [text, text, text, text, integer, integer],
    columns: [],
  },
  {
    id: 'evidence-matrix-cell-revision',
    path: 'data/evidence-matrix-cell-revision.v1.sql',
    access: 'write',
    parameters: [text, text, integer, text, text],
    columns: [],
  },
  {
    id: 'evidence-matrix-anchor-belongs',
    path: 'data/evidence-matrix-anchor-belongs.v1.sql',
    access: 'read',
    parameters: [text, text],
    columns: [integer],
  },
  ...LITERATURE_EVIDENCE_STATEMENTS,
  ...LITERATURE_CATALOG_STATEMENTS,
  ...LITERATURE_BIBLIOGRAPHY_STATEMENTS,
  ...LITERATURE_BROWSER_CAPTURE_STATEMENTS,
  ...LITERATURE_SESSION_STATEMENTS,
  ...LITERATURE_METADATA_STATEMENTS,
  ...LITERATURE_NAL_STATEMENTS,
  ...LITERATURE_MERGE_CAPTURE_STATEMENTS,
  ...LITERATURE_KNOWLEDGE_STATEMENTS,
  ...LITERATURE_ALGORITHM_STATEMENTS,
  ...LITERATURE_EXPORT_STATEMENTS,
  ...LITERATURE_AI_CANDIDATE_STATEMENTS,
  ...LITERATURE_RETRIEVAL_STATEMENTS,
  ...LITERATURE_PAPER_CONTEXT_STATEMENTS,
  ...LITERATURE_READING_NOTE_STATEMENTS,
  ...LITERATURE_ANALYSIS_WORKFLOW_STATEMENTS,
  {id: 'literature-note-item-title', path: 'data/literature-note-item-title.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'literature-note-excluded-reading-pages', path: 'data/literature-note-excluded-reading-pages.v1.sql', access: 'read', parameters: [text], columns: [text]},
];

export const LITERATURE_BACKEND_OPERATIONS: readonly OperationSpec[] = [
  {name: 'prepare_word_explanation', capability: LITERATURE_WORD_EXPLANATIONS_CAPABILITY, access: 'read'},
  {name: 'parse_word_explanation', capability: LITERATURE_WORD_EXPLANATIONS_CAPABILITY, access: 'read'},
  {name: 'prepare_word_follow_up', capability: LITERATURE_WORD_EXPLANATIONS_CAPABILITY, access: 'read'},
  {name: 'parse_word_follow_up', capability: LITERATURE_WORD_EXPLANATIONS_CAPABILITY, access: 'read'},
  // Cross-plugin reads consumed through core.plugin-operations.invokeRead.
  {name: 'read_runtime_bibliography_item', capability: LITERATURE_BIBLIOGRAPHY_CAPABILITY, access: 'read'},
  {name: 'search_runtime_bibliography_citations', capability: LITERATURE_BIBLIOGRAPHY_CAPABILITY, access: 'read'},
  {name: 'read_runtime_bibliography_candidates', capability: LITERATURE_BIBLIOGRAPHY_CAPABILITY, access: 'read'},
  {name: 'read_runtime_bibliography_imported_key', capability: LITERATURE_BIBLIOGRAPHY_CAPABILITY, access: 'read'},
  {name: 'read_runtime_bibliography_source_exists', capability: LITERATURE_BIBLIOGRAPHY_CAPABILITY, access: 'read'},
  {name: 'rename_runtime_literature_attachment', capability: LITERATURE_ATTACHMENTS_CAPABILITY, access: 'write'},
  {name: 'read_runtime_attachment', capability: LITERATURE_ATTACHMENTS_CAPABILITY, access: 'read'},
  {name: 'remove_runtime_literature_attachment', capability: LITERATURE_ATTACHMENTS_CAPABILITY, access: 'write'},
  {name: 'save_runtime_reading_state', capability: LITERATURE_ATTACHMENTS_CAPABILITY, access: 'write'},
  {name: 'get_runtime_reading_state', capability: LITERATURE_ATTACHMENTS_CAPABILITY, access: 'read'},
  {name: 'runtime_attachment_is_indexed', capability: LITERATURE_ATTACHMENTS_CAPABILITY, access: 'read'},
  {name: 'index_runtime_attachment_text', capability: LITERATURE_ATTACHMENTS_CAPABILITY, access: 'write'},
  {name: 'read_runtime_nal_query_collections', capability: LITERATURE_NAL_QUERY_CAPABILITY, access: 'read'},
  {name: 'save_runtime_nal_query_collections', capability: LITERATURE_NAL_QUERY_CAPABILITY, access: 'write'},
  {name: 'read_runtime_nal_query_collections_exact', capability: LITERATURE_NAL_QUERY_CAPABILITY, access: 'read', encoding: 'exact-json'},
  {name: 'save_runtime_nal_query_collections_exact', capability: LITERATURE_NAL_QUERY_CAPABILITY, access: 'write', encoding: 'exact-json'},
  {name: 'list_runtime_duplicate_candidates', capability: LITERATURE_DUPLICATE_REVIEW_CAPABILITY, access: 'read'},
  {name: 'list_runtime_merge_operations', capability: LITERATURE_DUPLICATE_REVIEW_CAPABILITY, access: 'read'},
  {name: 'decide_runtime_duplicate_candidate', capability: LITERATURE_DUPLICATE_REVIEW_CAPABILITY, access: 'write'},
  {name: 'list_runtime_derived_research_views', capability: LITERATURE_DERIVED_VIEWS_CAPABILITY, access: 'read'},
  {name: 'save_runtime_derived_research_view', capability: LITERATURE_DERIVED_VIEWS_CAPABILITY, access: 'write'},
  {name: 'list_runtime_reference_records', capability: LITERATURE_REFERENCE_RECORDS_CAPABILITY, access: 'read'},
  {name: 'save_runtime_reference_record', capability: LITERATURE_REFERENCE_RECORDS_CAPABILITY, access: 'write'},
  {name: 'list_runtime_evidence_matrices', capability: LITERATURE_EVIDENCE_MATRIX_CAPABILITY, access: 'read'},
  {name: 'list_runtime_evidence_matrix_cells', capability: LITERATURE_EVIDENCE_MATRIX_CAPABILITY, access: 'read'},
  {name: 'save_runtime_evidence_matrix', capability: LITERATURE_EVIDENCE_MATRIX_CAPABILITY, access: 'write'},
  {name: 'save_runtime_evidence_matrix_cell', capability: LITERATURE_EVIDENCE_MATRIX_CAPABILITY, access: 'write'},
  {name: 'list_runtime_evidence_claims', capability: LITERATURE_EVIDENCE_READ_CAPABILITY, access: 'read'},
  {name: 'list_runtime_evidence_sources', capability: LITERATURE_EVIDENCE_READ_CAPABILITY, access: 'read'},
  {name: 'list_runtime_claim_evidence', capability: LITERATURE_EVIDENCE_READ_CAPABILITY, access: 'read'},
  {name: 'save_runtime_evidence_claim', capability: LITERATURE_EVIDENCE_WRITE_CAPABILITY, access: 'write'},
  {name: 'link_runtime_claim_to_anchor', capability: LITERATURE_EVIDENCE_WRITE_CAPABILITY, access: 'write'},
  {name: 'create_runtime_claim_with_evidence', capability: LITERATURE_EVIDENCE_WRITE_CAPABILITY, access: 'write'},
  {name: 'list_runtime_structured_reading_units', capability: LITERATURE_READING_UNITS_CAPABILITY, access: 'read'},
  {name: 'save_runtime_structured_reading_unit', capability: LITERATURE_READING_UNITS_CAPABILITY, access: 'write'},
  {name: 'search_runtime_research_concepts', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'read'},
  {name: 'save_runtime_research_concept', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'write'},
  {name: 'list_runtime_literature', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'},
  {name: 'list_runtime_literature_notes', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'},
  {name: 'list_runtime_reading_notes', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'},
  {name: 'get_runtime_reading_note', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'},
  {name: 'list_runtime_trashed_literature', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'},
  {name: 'get_runtime_literature_item', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'},
  // Read answering the Agent context resource search over the library; Core asks it instead of the item and attachment tables.
  {name: 'label_context_resource', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'},
  {name: 'describe_context_paper', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'},
  {name: 'inventory_context_group', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'},
  {name: 'check_context_member_owner', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'},
  {name: 'read_context_note_owners', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'},
  {name: 'read_context_owner_notes', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'},
  {name: 'read_context_paper_metadata', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'},
  {name: 'search_context_papers', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'},
  {name: 'save_runtime_literature_item', capability: LITERATURE_CATALOG_SAVE_CAPABILITY, access: 'write'},
  {name: 'create_runtime_literature_note', capability: LITERATURE_CATALOG_SAVE_CAPABILITY, access: 'write'},
  {name: 'create_runtime_reading_note', capability: LITERATURE_CATALOG_SAVE_CAPABILITY, access: 'write'},
  {name: 'update_runtime_reading_note', capability: LITERATURE_CATALOG_SAVE_CAPABILITY, access: 'write'},
  {name: 'set_runtime_reading_note_status', capability: LITERATURE_CATALOG_SAVE_CAPABILITY, access: 'write'},
  {name: 'apply_runtime_literature_lifecycle', capability: LITERATURE_LIFECYCLE_CAPABILITY, access: 'write'},
  {name: 'apply_runtime_literature_import_jobs', capability: LITERATURE_IMPORT_JOBS_CAPABILITY, access: 'write'},
  {name: 'apply_runtime_literature_metadata', capability: LITERATURE_METADATA_CAPABILITY, access: 'write'},
  {name: 'read_runtime_nal_network', capability: LITERATURE_NAL_BOOTSTRAP_CAPABILITY, access: 'read'},
  {name: 'ensure_runtime_nal_annotation', capability: LITERATURE_NAL_ANNOTATION_CAPABILITY, access: 'write'},
  {name: 'mutate_runtime_nal_network', capability: LITERATURE_NAL_MUTATION_CAPABILITY, access: 'write'},
  {name: 'attach_runtime_pdf_path', capability: LITERATURE_ATTACHMENTS_CAPABILITY, access: 'write'},
  {name: 'reveal_runtime_attachments_in_file_manager', capability: LITERATURE_ATTACHMENTS_CAPABILITY, access: 'read'},
  {name: 'start_runtime_pdf_import', capability: LITERATURE_PDF_IMPORT_CAPABILITY, access: 'write'},
  {name: 'preview_runtime_doi_metadata', capability: LITERATURE_DOI_PREVIEW_CAPABILITY, access: 'write'},
  {name: 'start_doi_preview', capability: LITERATURE_DOI_PREVIEW_CAPABILITY, access: 'write'},
  {name: 'advance_doi_preview', capability: LITERATURE_DOI_PREVIEW_CAPABILITY, access: 'write'},
  {name: 'inspect_doi_preview', capability: LITERATURE_DOI_PREVIEW_CAPABILITY, access: 'read'},
  {name: 'capture_runtime_research_concept_usage', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'write'},
  {name: 'list_runtime_definition_claims', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'read'},
  {name: 'list_runtime_research_object_revisions', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'read'},
  {name: 'search_runtime_relation_nodes', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'read'},
  {name: 'list_runtime_relation_assertions', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'read'},
  {name: 'save_runtime_definition_claim', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'write'},
  {name: 'save_runtime_relation_assertion', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'write'},
  {name: 'read_runtime_concept_identity', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'read'},
  {name: 'apply_runtime_concept_identity', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'write'},
  {name: 'analyze_runtime_concept_evolution', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'write'},
  {name: 'analyze_runtime_shared_foundations', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'write'},
  {name: 'get_runtime_concept_algorithm_run', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'read'},
  {name: 'preview_runtime_concept_retrieval', capability: LITERATURE_CONCEPTS_CAPABILITY, access: 'write'},
  {name: 'export_runtime_research_knowledge', capability: LITERATURE_RESEARCH_EXPORT_CAPABILITY, access: 'read'},
  {name: 'merge_runtime_duplicate_candidate', capability: LITERATURE_DUPLICATE_MERGE_CAPABILITY, access: 'write'},
  {name: 'undo_runtime_merge_operation', capability: LITERATURE_DUPLICATE_UNDO_CAPABILITY, access: 'write'},
  {name: 'check_reading_scope', capability: LITERATURE_READING_SESSIONS_CAPABILITY, access: 'read'},
  {name: 'lookup_reading_submission', capability: LITERATURE_READING_SESSIONS_CAPABILITY, access: 'read'},
  {name: 'prepare_reading_submission', capability: LITERATURE_READING_SESSIONS_CAPABILITY, access: 'write'},
  {name: 'handle_browser_capture', capability: CONNECTOR_CAPTURE_CAPABILITY, access: 'write'},
  {name: 'list_runtime_ai_candidates', capability: LITERATURE_AI_CANDIDATES_CAPABILITY, access: 'read'},
  {name: 'record_runtime_ai_evidence_inspection', capability: LITERATURE_AI_CANDIDATES_CAPABILITY, access: 'write'},
  {name: 'revise_runtime_ai_candidate', capability: LITERATURE_AI_CANDIDATES_CAPABILITY, access: 'write'},
  {name: 'confirm_runtime_ai_overview_fields', capability: LITERATURE_AI_CANDIDATES_CAPABILITY, access: 'write'},
  {name: 'undo_runtime_ai_overview_confirmation', capability: LITERATURE_AI_CANDIDATES_CAPABILITY, access: 'write'},
  {name: 'prepare_runtime_paper_reading_context', capability: LITERATURE_AI_CANDIDATES_CAPABILITY, access: 'read'},
  {name: 'read_context_structured_source', capability: LITERATURE_AI_CANDIDATES_CAPABILITY, access: 'read'},
  {name: 'get_runtime_latest_paper_analysis_workflow', capability: LITERATURE_AI_CANDIDATES_CAPABILITY, access: 'read'},
  {name: 'create_runtime_paper_analysis_workflow', capability: LITERATURE_AI_CANDIDATES_CAPABILITY, access: 'write'},
  {name: 'complete_runtime_paper_analysis_workflow', capability: LITERATURE_AI_CANDIDATES_CAPABILITY, access: 'write'},
  {name: 'fail_runtime_paper_analysis_workflow', capability: LITERATURE_AI_CANDIDATES_CAPABILITY, access: 'write'},
  {name: 'prepare_runtime_literature_ai_task', capability: LITERATURE_AI_CANDIDATES_CAPABILITY, access: 'read'},
  {name: 'commit_runtime_literature_ai_task', capability: LITERATURE_AI_CANDIDATES_CAPABILITY, access: 'write'},
  {name: 'list_runtime_structured_resources', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'write'},
  {name: 'get_runtime_structured_resource', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'read'},
  {name: 'get_runtime_structured_resource_version', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'read'},
  {name: 'get_runtime_structured_resource_sources', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'read'},
  {name: 'create_runtime_structured_template', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'write'},
  {name: 'write_runtime_structured_resource', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'write'},
  {name: 'review_runtime_structured_resource', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'write'},
  {name: 'restore_runtime_structured_resource_history', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'write'},
  {name: 'bind_runtime_structured_template', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'write'},
  {name: 'import_runtime_structured_legacy', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'write'},
  {name: 'import_runtime_structured_startup', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'write'},
  {name: 'read_runtime_structured_hbs', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'read'},
  {name: 'commit_runtime_structured_hbs', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'write'},
  {name: 'read_runtime_structured_hbs_preservation', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'read'},
  {name: 'save_runtime_structured_hbs_preservation', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'write'},
  {name: 'inspect_runtime_text_resource', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'read'},
  {name: 'write_runtime_text_resource', capability: LITERATURE_STRUCTURED_RESOURCES_CAPABILITY, access: 'write'},
  WORD_LIST_OPERATION,
  WORD_SAVE_OPERATION,
  WORD_DELETE_OPERATION,
];

export const LITERATURE_PLUGIN_DATA = {
  adopts: LITERATURE_ADOPTED_TABLES,
  foreignKeyTargets: LITERATURE_FOREIGN_KEY_TARGETS,
  triggers: LITERATURE_TRIGGERS,
  views: [] as readonly string[],
  // The export lists Core-owned note and AI run records through the public views of migrations 243 and 244.
  reads: ['core_projects_v1', 'core_project_members_v1', 'core_note_pages_v1', 'core_note_blocks_v1', 'core_tags_v1', 'core_content_objects_v1',
    'core_note_links_v1', 'core_note_page_tags_v1', 'core_project_note_pages_v1', 'core_project_reading_notes_v1', 'core_note_revisions_v1',
    'core_note_block_assets_v1', 'core_note_revision_assets_v1', 'core_reading_note_tags_v1', 'core_ai_runs_v1', 'core_ai_scope_items_v1',
    'core_ai_run_stages_v1', 'core_ai_evidence_bundles_v1', 'core_ai_candidates_v1', 'core_ai_candidate_revisions_v1',
    'core_ai_candidate_summary_versions_v1'] as readonly string[],
  participants: ['core.tags', 'core.project-members', 'core.notes', 'core.content-objects', 'core.docling', 'core.ai', 'core.ai-artifacts', 'core.hbs', 'core.os', 'core.http',
    'core.external-files', 'core.agent-sessions', 'core.semantic-search'] as readonly string[],
  migrations: [{version: 1, path: 'data/0001-doi-background.v1.sql'}] as readonly {readonly version: number; readonly path: string}[],
  statements: LITERATURE_STATEMENTS,
  operations: LITERATURE_BACKEND_OPERATIONS,
  onDelete: [] as readonly {readonly entity: string; readonly statements: readonly string[]}[],
  backgroundWork: [{name: 'doi_preview', capability: LITERATURE_DOI_PREVIEW_CAPABILITY,
    start: 'start_doi_preview', advance: 'advance_doi_preview', inspect: 'inspect_doi_preview'}],
  fileResults: [WORD_LIST_FILE_RESULT],
  modelTransforms: [
    {name: 'dictionary_explain', capability: LITERATURE_WORD_EXPLANATIONS_CAPABILITY,
      prepare: 'prepare_word_explanation', parse: 'parse_word_explanation'},
    {name: 'dictionary_follow_up', capability: LITERATURE_WORD_EXPLANATIONS_CAPABILITY,
      prepare: 'prepare_word_follow_up', parse: 'parse_word_follow_up'},
  ],
} as const;
