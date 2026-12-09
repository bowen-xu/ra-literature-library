import type {StatementFieldSpec, StatementSpec} from './plugin-data-declaration.mts';

const text: StatementFieldSpec = {dataType: 'text', nullable: false};
const nullableText: StatementFieldSpec = {dataType: 'text', nullable: true};
const integer: StatementFieldSpec = {dataType: 'integer', nullable: false};
const nullableInteger: StatementFieldSpec = {dataType: 'integer', nullable: true};
const real: StatementFieldSpec = {dataType: 'real', nullable: false};
const nullableReal: StatementFieldSpec = {dataType: 'real', nullable: true};

export const LITERATURE_RETRIEVAL_STATEMENTS: readonly StatementSpec[] = [
  {
    id: 'retrieval-paper-exists',
    path: 'data/concept-retrieval-paper-exists.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [integer],
  },
  {
    id: 'retrieval-lexical-search',
    path: 'data/concept-retrieval-lexical-search.v1.sql',
    access: 'read',
    parameters: [text, integer],
    columns: [text],
  },
  {
    id: 'retrieval-concept-identity',
    path: 'data/concept-retrieval-concept-identity.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [integer, text, text],
  },
  {
    id: 'retrieval-graph',
    path: 'data/concept-retrieval-graph.v1.sql',
    access: 'read',
    parameters: [text, integer],
    columns: [text, integer, text, text, text, text, text],
  },
  {
    id: 'retrieval-definition-sources',
    path: 'data/concept-retrieval-definition-sources.v1.sql',
    access: 'read',
    parameters: [text, integer],
    columns: [text, text, text, text, text, text, integer, integer, nullableText, text, text, text],
  },
  {
    id: 'retrieval-usage-sources',
    path: 'data/concept-retrieval-usage-sources.v1.sql',
    access: 'read',
    parameters: [text, integer],
    columns: [text, text, text, text, text, text, integer, integer, nullableText, text, text, text],
  },
  {
    id: 'retrieval-trace-insert',
    path: 'data/concept-retrieval-trace-insert.v1.sql',
    access: 'write',
    parameters: [text, nullableText, text, nullableText, nullableText, text, text, text, integer, integer, integer, integer],
    columns: [],
  },
  {
    id: 'retrieval-trace-expiry',
    path: 'data/concept-retrieval-trace-expiry.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text],
  },
  {
    id: 'retrieval-trace-seed-insert',
    path: 'data/concept-retrieval-trace-seed-insert.v1.sql',
    access: 'write',
    parameters: [text, text, integer, integer, nullableInteger, nullableInteger, nullableReal, real, text, text, text],
    columns: [],
  },
  {
    id: 'retrieval-trace-edge-insert',
    path: 'data/concept-retrieval-trace-edge-insert.v1.sql',
    access: 'write',
    parameters: [text, text, integer, text, text, text, text, text, integer, integer],
    columns: [],
  },
  {
    id: 'retrieval-trace-source-insert',
    path: 'data/concept-retrieval-trace-source-insert.v1.sql',
    access: 'write',
    parameters: [text, text, text, text, text, text, integer, text, text, text, text, integer, nullableText, integer, integer, nullableText],
    columns: [],
  },
];
