type FieldType = 'text' | 'integer' | 'real';
interface FieldSpec {readonly dataType: FieldType; readonly nullable: boolean}
interface StatementSpec {
  readonly id: string;
  readonly path: string;
  readonly access: 'read' | 'write';
  readonly parameters: readonly FieldSpec[];
  readonly columns: readonly FieldSpec[];
}

const text: FieldSpec = {dataType: 'text', nullable: false};
const nullableText: FieldSpec = {dataType: 'text', nullable: true};
const integer: FieldSpec = {dataType: 'integer', nullable: false};
const nullableInteger: FieldSpec = {dataType: 'integer', nullable: true};
const real: FieldSpec = {dataType: 'real', nullable: false};

export const LITERATURE_CATALOG_STATEMENTS: readonly StatementSpec[] = [
  // Catalog Read (Core read views v2 + literature tables v1)
  // Current resource labels for the context recommendation.
  {id: 'catalog-context-label', path: 'data/catalog-context-label.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'catalog-context-pdf-label', path: 'data/catalog-context-pdf-label.v1.sql', access: 'read', parameters: [text, nullableText], columns: [text]},
  {id: 'catalog-context-pdf-descriptor', path: 'data/catalog-context-pdf-descriptor.v1.sql', access: 'read', parameters: [text, nullableText], columns: [text, text, text]},
  {id: 'catalog-context-attachment-descriptor', path: 'data/catalog-context-attachment-descriptor.v1.sql', access: 'read', parameters: [text], columns: [text, text, text]},
  {id: 'catalog-context-attachment-record', path: 'data/catalog-context-attachment-record.v1.sql', access: 'read', parameters: [text], columns: [text, text, text, text]},
  {id: 'catalog-context-pdf-inventory', path: 'data/catalog-context-pdf-inventory.v1.sql', access: 'read', parameters: [text], columns: [text, text]},
  {id: 'catalog-context-attachment-owner', path: 'data/catalog-context-attachment-owner.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'catalog-context-note-owners', path: 'data/catalog-context-note-owners.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'catalog-context-block-page', path: 'data/catalog-context-block-page.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {
    id: 'catalog-context-reading-source',
    path: 'data/catalog-context-reading-source.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text, text, nullableText, text, text, text, text, integer, nullableText, text, text, text, text, nullableText, integer],
  },
  {id: 'catalog-context-sourced-notes', path: 'data/catalog-context-sourced-notes.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'catalog-context-owner-notes', path: 'data/catalog-context-owner-notes.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'catalog-context-batch-owner-notes', path: 'data/catalog-context-batch-owner-notes.v1.sql', access: 'read', parameters: [text], columns: [text, text]},
  {id: 'context-catalog-papers', path: 'data/context-catalog-papers.v1.sql', access: 'read', parameters: [text], columns: [text, text]},
  {id: 'context-metadata-header', path: 'data/context-metadata-header.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'context-metadata-creators', path: 'data/context-metadata-creators.v1.sql', access: 'read', parameters: [text], columns: [text, text]},
  {id: 'context-metadata-identifiers', path: 'data/context-metadata-identifiers.v1.sql', access: 'read', parameters: [text], columns: [text, text]},
  {id: 'reading-evidence-validation-latest', path: 'data/reading-evidence-validation-latest.v1.sql', access: 'read', parameters: [text], columns: [text]},
  // The Agent context resource search's candidates (`plugin-backend-context-source.mts`): the PDF
  // attachments of the items that are not in the trash whose title or attachment name contains a query.
  {id: 'catalog-context-search', path: 'data/catalog-context-search.v1.sql', access: 'read', parameters: [text], columns: [text, text, text, text]},
  {id: 'catalog-list-active-ids', path: 'data/catalog-list-active-ids.v1.sql', access: 'read', parameters: [], columns: [text]},
  {id: 'catalog-search-fts-ids', path: 'data/catalog-search-fts-ids.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'catalog-search-year-ids', path: 'data/catalog-search-year-ids.v1.sql', access: 'read', parameters: [integer], columns: [text]},
  {
    id: 'catalog-item-main',
    path: 'data/catalog-item-main.v1.sql',
    access: 'read',
    parameters: [text, integer],
    columns: [
      text, text, text, text, nullableInteger, text, text, text, text, text,
      text, text, text, text, text, text, nullableText, text, text, text, nullableText,
    ],
  },
  {id: 'catalog-item-creators', path: 'data/catalog-item-creators.v1.sql', access: 'read', parameters: [text], columns: [text, text, text, text]},
  {id: 'catalog-item-tags', path: 'data/catalog-item-tags.v2.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'catalog-item-attachments', path: 'data/catalog-item-attachments.v2.sql', access: 'read', parameters: [text], columns: [text, text, text, integer, text]},
  {id: 'catalog-item-project-ids', path: 'data/catalog-item-project-ids.v2.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'catalog-item-metadata-sources', path: 'data/catalog-item-metadata-sources.v1.sql', access: 'read', parameters: [text], columns: [text, text, integer]},
  // Catalog Save (tags ensured via core.tags participant)
  {
    id: 'catalog-save-item-upsert',
    path: 'data/catalog-save-item-upsert.v1.sql',
    access: 'write',
    parameters: [
      text, text, text, text, nullableInteger, text, text, text,
      text, text, text, text, text, text, text, nullableText,
    ],
    columns: [],
  },
  {id: 'catalog-save-creators-delete', path: 'data/catalog-save-creators-delete.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'catalog-save-creator-insert', path: 'data/catalog-save-creator-insert.v1.sql', access: 'write', parameters: [text, text, text, text], columns: []},
  {id: 'catalog-save-item-creator-insert', path: 'data/catalog-save-item-creator-insert.v1.sql', access: 'write', parameters: [text, text, text, integer], columns: []},
  {id: 'catalog-save-doi-delete', path: 'data/catalog-save-doi-delete.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'catalog-save-doi-insert', path: 'data/catalog-save-doi-insert.v1.sql', access: 'write', parameters: [text, text, text, text], columns: []},
  {id: 'catalog-save-tags-delete', path: 'data/catalog-save-tags-delete.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'catalog-save-item-tag-insert', path: 'data/catalog-save-item-tag-insert.v2.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'catalog-save-provenance-upsert', path: 'data/catalog-save-provenance-upsert.v1.sql', access: 'write', parameters: [text, text, text, integer], columns: []},
  {id: 'catalog-save-search-delete', path: 'data/catalog-save-search-delete.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'catalog-save-search-insert', path: 'data/catalog-save-search-insert.v2.sql', access: 'write', parameters: [text], columns: []},
  {id: 'catalog-save-duplicate-doi-ids', path: 'data/catalog-save-duplicate-doi-ids.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'catalog-save-duplicate-title-ids', path: 'data/catalog-save-duplicate-title-ids.v1.sql', access: 'read', parameters: [text, text, nullableInteger], columns: [text]},
  {id: 'catalog-save-duplicate-insert', path: 'data/catalog-save-duplicate-insert.v1.sql', access: 'write', parameters: [text, text, text, text, real], columns: []},
  // Literature Lifecycle (setProjects uses core.project-members participant)
  {id: 'lifecycle-archive', path: 'data/literature-lifecycle-archive.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'lifecycle-restore', path: 'data/literature-lifecycle-restore.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'lifecycle-trash', path: 'data/literature-lifecycle-trash.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'lifecycle-restore-trash', path: 'data/literature-lifecycle-restore-trash.v1.sql', access: 'write', parameters: [text], columns: []},
  // Import Jobs
  {id: 'import-jobs-list-ids', path: 'data/import-jobs-list-ids.v1.sql', access: 'read', parameters: [], columns: [text]},
  {id: 'import-jobs-header', path: 'data/import-jobs-header.v1.sql', access: 'read', parameters: [text], columns: [text, text, text, integer, integer, integer, text, text]},
  {id: 'import-jobs-results', path: 'data/import-jobs-results.v1.sql', access: 'read', parameters: [text], columns: [text, text, text, nullableText, nullableText]},
  {id: 'import-jobs-cancel', path: 'data/import-jobs-cancel.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'import-jobs-create-header', path: 'data/import-jobs-create-header.v1.sql', access: 'write', parameters: [text, text, integer], columns: []},
  {id: 'import-jobs-insert-pending', path: 'data/import-jobs-insert-pending.v1.sql', access: 'write', parameters: [text, text, text, text], columns: []},
  {id: 'import-jobs-result', path: 'data/import-jobs-result.v1.sql', access: 'write', parameters: [text, text, nullableText, nullableText], columns: []},
  {id: 'import-jobs-counts', path: 'data/import-jobs-counts.v1.sql', access: 'read', parameters: [text], columns: [integer, integer]},
  {id: 'import-jobs-finish', path: 'data/import-jobs-finish.v1.sql', access: 'write', parameters: [text, text], columns: []},
];
