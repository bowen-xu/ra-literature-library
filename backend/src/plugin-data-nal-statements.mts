export interface LiteratureStatementFieldSpec {
  readonly dataType: 'integer' | 'real' | 'text' | 'blob';
  readonly nullable: boolean;
}

export interface LiteratureStatementSpec {
  readonly id: string;
  readonly path: string;
  readonly access: 'read' | 'write';
  readonly parameters: readonly LiteratureStatementFieldSpec[];
  readonly columns: readonly LiteratureStatementFieldSpec[];
}

const text: LiteratureStatementFieldSpec = {dataType: 'text', nullable: false};
const nullableText: LiteratureStatementFieldSpec = {dataType: 'text', nullable: true};
const integer: LiteratureStatementFieldSpec = {dataType: 'integer', nullable: false};

export const LITERATURE_NAL_STATEMENTS: readonly LiteratureStatementSpec[] = [
  // Trashed catalog reads
  {id: 'catalog-list-trash-ids', path: 'data/catalog-list-trash-ids.v1.sql', access: 'read', parameters: [], columns: [text]},
  {id: 'catalog-search-trash-fts-ids', path: 'data/catalog-search-trash-fts-ids.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'catalog-search-trash-year-ids', path: 'data/catalog-search-trash-year-ids.v1.sql', access: 'read', parameters: [integer], columns: [text]},
  // NAL state & mutations
  {id: 'nal-state-revision', path: 'data/nal-bootstrap-state-revision.v1.sql', access: 'read', parameters: [], columns: [integer]},
  {id: 'nal-state-concepts', path: 'data/nal-bootstrap-state-concepts.v1.sql', access: 'read', parameters: [], columns: [text, text, text, integer, text]},
  {id: 'nal-state-statements', path: 'data/nal-bootstrap-state-statements.v1.sql', access: 'read', parameters: [], columns: [text, text, text, text]},
  {id: 'nal-state-annotations', path: 'data/nal-bootstrap-state-annotations.v1.sql', access: 'read', parameters: [], columns: [text, text, text, text]},
  {id: 'nal-state-rules', path: 'data/nal-bootstrap-state-rules.v1.sql', access: 'read', parameters: [], columns: [text]},
  {id: 'nal-annotation-note-active', path: 'data/nal-annotation-note-active.v2.sql', access: 'read', parameters: [text], columns: [integer]},
  {id: 'nal-annotation-insert', path: 'data/nal-annotation-insert.v1.sql', access: 'write', parameters: [text, nullableText, nullableText, text], columns: []},
  {id: 'nal-annotation-revision-increment', path: 'data/nal-annotation-revision-increment.v1.sql', access: 'write', parameters: [], columns: []},
  {id: 'nal-concept-delete', path: 'data/nal-bootstrap-concept-delete.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'nal-concept-search-delete', path: 'data/nal-bootstrap-concept-search-delete.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'nal-statement-insert', path: 'data/nal-bootstrap-statement-insert.v1.sql', access: 'write', parameters: [text, text, text, text], columns: []},
  {id: 'nal-mutation-annotation-delete', path: 'data/nal-mutation-annotation-delete.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'nal-mutation-concept-kind-upsert', path: 'data/nal-mutation-concept-kind-upsert.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'nal-mutation-concept-kind-used', path: 'data/nal-mutation-concept-kind-used.v1.sql', access: 'read', parameters: [text], columns: [integer]},
  {id: 'nal-mutation-relation-kind', path: 'data/nal-mutation-relation-kind.v1.sql', access: 'read', parameters: [text], columns: [integer]},
  {id: 'nal-mutation-rule-delete', path: 'data/nal-mutation-rule-delete.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'nal-mutation-rule-insert', path: 'data/nal-mutation-rule-insert.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'nal-mutation-statement-delete', path: 'data/nal-mutation-statement-delete.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'nal-mutation-term-active-concept', path: 'data/nal-mutation-term-active-concept.v1.sql', access: 'read', parameters: [text], columns: [integer]},
  {id: 'nal-mutation-term-active-paper', path: 'data/nal-mutation-term-active-paper.v1.sql', access: 'read', parameters: [text], columns: [integer]},
  // Concept save
  {id: 'concepts-name-active', path: 'data/concepts-name-active.v1.sql', access: 'read', parameters: [text], columns: [integer]},
  {id: 'concepts-name-available', path: 'data/nal-bootstrap-concept-name-available.v1.sql', access: 'read', parameters: [text, nullableText], columns: [integer]},
  {id: 'concepts-merged', path: 'data/concepts-merged.v1.sql', access: 'read', parameters: [text], columns: [integer]},
  {id: 'concepts-current-revision', path: 'data/concepts-current-revision.v1.sql', access: 'read', parameters: [text], columns: [integer]},
  {id: 'concepts-alias-update', path: 'data/concepts-alias-update.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'concepts-preferred-upsert', path: 'data/concepts-preferred-upsert.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'concepts-update', path: 'data/concepts-update.v1.sql', access: 'write', parameters: [text, text, text, text, text, text, text, integer], columns: []},
  {id: 'concepts-insert', path: 'data/nal-bootstrap-concept-insert.v1.sql', access: 'write', parameters: [text, text, text, text, text, text, text, text], columns: []},
  {id: 'concepts-preferred-insert', path: 'data/nal-bootstrap-concept-preferred-insert.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'concepts-term-lookup', path: 'data/nal-bootstrap-term-lookup.v1.sql', access: 'read', parameters: [text, text], columns: [text]},
  {id: 'concepts-term-insert', path: 'data/nal-bootstrap-term-insert.v1.sql', access: 'write', parameters: [text, text, text, text, text], columns: []},
  {id: 'concepts-revision-insert', path: 'data/nal-bootstrap-research-revision-insert.v1.sql', access: 'write', parameters: [text, text, text, integer, text, text, text], columns: []},
  // External PDF attach, PDF batch import, and DOI metadata preview
  {id: 'attachment-active-parent', path: 'data/attachment-active-parent.v1.sql', access: 'read', parameters: [text], columns: [integer]},
  {id: 'attachment-same-item-hash', path: 'data/attachment-same-item-hash.v1.sql', access: 'read', parameters: [text, text], columns: [integer]},
  {id: 'attachment-insert', path: 'data/attachment-insert.v1.sql', access: 'write', parameters: [text, text, text, text, text], columns: []},
  {id: 'attachment-other-items', path: 'data/attachment-other-items.v1.sql', access: 'read', parameters: [text, text], columns: [text]},
  {id: 'pdf-import-create-header', path: 'data/pdf-import-create-header.v1.sql', access: 'write', parameters: [text, integer], columns: []},
  {id: 'pdf-import-mark-running', path: 'data/pdf-import-mark-running.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'pdf-import-progress', path: 'data/pdf-import-progress.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'doi-preview-candidate-insert', path: 'data/doi-preview-candidate-insert.v1.sql', access: 'write', parameters: [text, nullableText, text, text, text, text, text], columns: []},
  {id: 'doi-preview-job-queued', path: 'data/doi-preview-job-queued.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'doi-preview-result-failed', path: 'data/doi-preview-result-failed.v1.sql', access: 'write', parameters: [text, text], columns: []},
];
