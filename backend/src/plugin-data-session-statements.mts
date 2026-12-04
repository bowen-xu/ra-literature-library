export interface SessionStatementFieldSpec {
  readonly dataType: 'text';
  readonly nullable: boolean;
}

export interface SessionStatementSpec {
  readonly id: string;
  readonly path: string;
  readonly access: 'read';
  readonly parameters: readonly SessionStatementFieldSpec[];
  readonly columns: readonly SessionStatementFieldSpec[];
}

const text: SessionStatementFieldSpec = {dataType: 'text', nullable: false};
const nullableText: SessionStatementFieldSpec = {dataType: 'text', nullable: true};

/** The scope of a reading session as this package saves it: the item a session is
 * bound to, and the scope a submission without sources keeps. */
export const LITERATURE_SESSION_STATEMENTS: readonly SessionStatementSpec[] = [
  {id: 'reading-scope-item', path: 'data/reading-scope-item.v1.sql', access: 'read', parameters: [text], columns: [nullableText]},
  {id: 'reading-scope-submission', path: 'data/reading-scope-submission.v1.sql', access: 'read', parameters: [text, text], columns: [text, text, text]},
];
