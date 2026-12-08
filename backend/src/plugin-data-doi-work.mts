import type {StatementSpec} from './plugin-data-declaration.mts';
const text = {dataType: 'text', nullable: false} as const;
const nullableText = {dataType: 'text', nullable: true} as const;
const integer = {dataType: 'integer', nullable: false} as const;
const row = [text, text, text, text, integer, text, nullableText, text, text, nullableText, nullableText];
export const DOI_WORK_STATEMENTS: readonly StatementSpec[] = [
  ...['by-request', 'by-id'].map(name => ({id: `doi-work-${name}`, path: `data/doi-work-${name}.v1.sql`, access: 'read' as const, parameters: [text], columns: row})),
  {id: 'doi-work-insert', path: 'data/doi-work-insert.v1.sql', access: 'write', parameters: [text, text, text, text, text, text], columns: []},
  ...['publisher', 'succeed', 'fail'].map(name => ({id: `doi-work-${name}`, path: `data/doi-work-${name}.v1.sql`, access: 'write' as const, parameters: [text, text], columns: []})),
];
