export interface SessionStatementFieldSpec {
  readonly dataType: 'text' | 'integer';
  readonly nullable: boolean;
}

export interface SessionStatementSpec {
  readonly id: string;
  readonly path: string;
  readonly access: 'read' | 'write';
  readonly parameters: readonly SessionStatementFieldSpec[];
  readonly columns: readonly SessionStatementFieldSpec[];
}

const text: SessionStatementFieldSpec = {dataType: 'text', nullable: false};
const nullableText: SessionStatementFieldSpec = {dataType: 'text', nullable: true};
const integer: SessionStatementFieldSpec = {dataType: 'integer', nullable: false};
const nullableInteger: SessionStatementFieldSpec = {dataType: 'integer', nullable: true};

/** The reading session as this package provides it: the item a session is bound to, the
 * scope a submission keeps, the frozen snapshot a submission takes its sources from, the
 * image objects and retrieval traces it names, and the scope row a preparation writes.
 * The snapshot and trace statements are the ones the host accepted as fixed grants; the
 * preparation runs them as statements of this package. */
export const LITERATURE_SESSION_STATEMENTS: readonly SessionStatementSpec[] = [
  {id: 'reading-scope-item', path: 'data/reading-scope-item.v1.sql', access: 'read', parameters: [text], columns: [nullableText]},
  {id: 'reading-scope-submission', path: 'data/reading-scope-submission.v1.sql', access: 'read', parameters: [text, text], columns: [text, text, text]},
  {id: 'reading-preparation-scope', path: 'data/reading-preparation-scope.v1.sql', access: 'read', parameters: [text, text], columns: [text, text, text, text]},
  {id: 'reading-preparation-scope-insert', path: 'data/reading-preparation-scope-insert.v1.sql', access: 'write', parameters: [text, text, text, text, text, text], columns: []},
  // The snapshot: its header with the item, its budget, then its rows in the order the host reads them.
  {id: 'paper-context-preview-header', path: 'data/paper-context-preview-header.v1.sql', access: 'read', parameters: [text], columns: [text, text, integer]},
  {id: 'paper-context-preview-items-budget', path: 'data/paper-context-preview-items-budget.v1.sql', access: 'read', parameters: [text], columns: [integer, integer, integer]},
  {id: 'paper-context-preview-attachments-budget', path: 'data/paper-context-preview-attachments-budget.v1.sql', access: 'read', parameters: [text], columns: [integer, integer]},
  {id: 'paper-context-snapshot-load-header', path: 'data/paper-context-snapshot-load-header.v1.sql', access: 'read', parameters: [text], columns: [text, text, text, integer, text]},
  {id: 'paper-context-snapshot-load-attachments', path: 'data/paper-context-snapshot-load-attachments.v1.sql', access: 'read', parameters: [text], columns: [text, text, text, integer]},
  {id: 'paper-context-snapshot-load-items', path: 'data/paper-context-snapshot-load-items.v1.sql', access: 'read', parameters: [text],
    columns: [text, text, text, text, text, text, nullableText, nullableInteger, text, nullableText, nullableText, nullableText, nullableText, nullableText]},
  // An image object of the content store by its hash, and the retrieval trace a submission consumes.
  {id: 'reading-image-object', path: 'data/reading-image-object.v1.sql', access: 'read', parameters: [text], columns: [text, integer]},
  {id: 'trace-read', path: 'data/trace-read.v1.sql', access: 'read', parameters: [text], columns: [nullableText, text, text, text, text, integer]},
  {id: 'trace-mark-sent', path: 'data/trace-mark-sent.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'trace-expire', path: 'data/trace-expire.v1.sql', access: 'write', parameters: [text], columns: []},
];
