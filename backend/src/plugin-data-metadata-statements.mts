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

export const LITERATURE_METADATA_STATEMENTS: readonly StatementSpec[] = [
  // Attachment read & remove (content bytes + GC via core.content-objects participant)
  {id: 'attachment-content-sha', path: 'data/attachment-content-sha.v2.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'attachment-remove-header', path: 'data/attachment-remove-header.v1.sql', access: 'read', parameters: [text, text], columns: [text]},
  {id: 'attachment-remove-referred-evidence', path: 'data/attachment-remove-referred-evidence.v1.sql', access: 'read', parameters: [text], columns: [integer]},
  {id: 'attachment-remove-detach-captures', path: 'data/attachment-remove-detach-captures.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'attachment-remove-delete', path: 'data/attachment-remove-delete.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'attachment-remove-fts', path: 'data/attachment-remove-fts.v1.sql', access: 'write', parameters: [text], columns: []},
  // Metadata updates, confirmation, and candidate review
  {id: 'metadata-candidate-header', path: 'data/metadata-candidate-header.v1.sql', access: 'read', parameters: [text], columns: [text, nullableText, text, nullableText, nullableText]},
  {id: 'metadata-candidate-applied', path: 'data/metadata-candidate-applied.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'metadata-candidate-rejected', path: 'data/metadata-candidate-rejected.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'metadata-candidate-provenance-upsert', path: 'data/metadata-candidate-provenance-upsert.v1.sql', access: 'write', parameters: [text, text, text, nullableText], columns: []},
  {id: 'metadata-confirm-field', path: 'data/metadata-confirm-field.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-confirm-current-field', path: 'data/metadata-confirm-current-field.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-derivation-title-year', path: 'data/metadata-derivation-title-year.v1.sql', access: 'read', parameters: [text], columns: [text, nullableInteger]},
  {id: 'metadata-item-timestamp', path: 'data/metadata-item-timestamp.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'metadata-job-cancelled', path: 'data/metadata-job-cancelled.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'metadata-job-completed', path: 'data/metadata-job-completed.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'metadata-provenance-confirmed', path: 'data/metadata-provenance-confirmed.v1.sql', access: 'read', parameters: [text, text], columns: [integer]},
  {id: 'metadata-provenance-upsert', path: 'data/metadata-provenance-upsert.v1.sql', access: 'write', parameters: [text, text, text, nullableText, integer], columns: []},
  {id: 'metadata-reject-import-result', path: 'data/metadata-reject-import-result.v1.sql', access: 'read', parameters: [text], columns: [nullableText]},
  {id: 'metadata-result-cancelled', path: 'data/metadata-result-cancelled.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'metadata-result-imported', path: 'data/metadata-result-imported.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-patch-item-type', path: 'data/metadata-patch-item-type.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-patch-title', path: 'data/metadata-patch-title.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-patch-abstract-text', path: 'data/metadata-patch-abstract-text.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-patch-issued-year', path: 'data/metadata-patch-issued-year.v1.sql', access: 'write', parameters: [text, nullableInteger], columns: []},
  {id: 'metadata-patch-container-title', path: 'data/metadata-patch-container-title.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-patch-conference-name', path: 'data/metadata-patch-conference-name.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-patch-proceedings-title', path: 'data/metadata-patch-proceedings-title.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-patch-place', path: 'data/metadata-patch-place.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-patch-volume', path: 'data/metadata-patch-volume.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-patch-issue', path: 'data/metadata-patch-issue.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-patch-pages', path: 'data/metadata-patch-pages.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-patch-url', path: 'data/metadata-patch-url.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-patch-language', path: 'data/metadata-patch-language.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'metadata-patch-bibtex-key', path: 'data/metadata-patch-bibtex-key.v1.sql', access: 'write', parameters: [text, text], columns: []},
];
