/** Statements of the concept algorithms: the evolution timeline of a concept's
 * accepted paper assertions, the shared-foundations comparison of selected
 * papers, and the run rows both store their results under. */

import type {KnowledgeStatementFieldSpec, KnowledgeStatementSpec} from './plugin-data-knowledge-statements.mts';

const text: KnowledgeStatementFieldSpec = {dataType: 'text', nullable: false};
const nullableText: KnowledgeStatementFieldSpec = {dataType: 'text', nullable: true};
const integer: KnowledgeStatementFieldSpec = {dataType: 'integer', nullable: false};
const nullableInteger: KnowledgeStatementFieldSpec = {dataType: 'integer', nullable: true};
const real: KnowledgeStatementFieldSpec = {dataType: 'real', nullable: false};

export const LITERATURE_ALGORITHM_STATEMENTS: readonly KnowledgeStatementSpec[] = [
  // The evolution timeline and its run rows
  {id: 'concept-algorithm-evolution-exists', path: 'data/concept-algorithm-evolution-exists.v1.sql', access: 'read', parameters: [text], columns: [integer]},
  {id: 'concept-algorithm-evolution-papers', path: 'data/concept-algorithm-evolution-papers.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {
    id: 'concept-algorithm-evolution-source', path: 'data/concept-algorithm-evolution-source.v1.sql', access: 'read', parameters: [text],
    columns: [text, integer, text, text, text, nullableInteger, text, integer, text, text, text, nullableText],
  },
  {
    id: 'concept-algorithm-evolution-insert', path: 'data/concept-algorithm-evolution-insert.v1.sql', access: 'write',
    parameters: [text, integer, text, integer, text, text, text, nullableInteger, text, integer, text, text, text, text, nullableText], columns: [],
  },
  // The shared-foundations comparison
  {id: 'concept-foundations-scope', path: 'data/concept-foundations-scope.v1.sql', access: 'read', parameters: [text], columns: [integer]},
  {id: 'concept-foundations-papers', path: 'data/concept-foundations-papers.v1.sql', access: 'read', parameters: [text], columns: [text, text]},
  {id: 'concept-foundations-sources', path: 'data/concept-foundations-sources.v1.sql', access: 'read', parameters: [text], columns: [text, text, integer, text]},
  {
    id: 'concept-foundations-insert', path: 'data/concept-foundations-insert.v1.sql', access: 'write',
    parameters: [text, integer, text, text, text, text, text, real, integer, integer, integer], columns: [],
  },
  // A run: its revision watermarks, the row itself and its results
  {id: 'concept-algorithm-run-concept-watermark', path: 'data/concept-algorithm-run-concept-watermark.v1.sql', access: 'read', parameters: [], columns: [integer]},
  {id: 'concept-algorithm-run-relation-watermark', path: 'data/concept-algorithm-run-relation-watermark.v1.sql', access: 'read', parameters: [], columns: [integer]},
  {
    id: 'concept-algorithm-run-insert', path: 'data/concept-algorithm-run-insert.v1.sql', access: 'write',
    parameters: [text, text, text, integer, text, text, integer, integer, text, text], columns: [],
  },
  {id: 'concept-algorithm-run-finish', path: 'data/concept-algorithm-run-finish.v1.sql', access: 'write', parameters: [text, integer], columns: []},
  {
    id: 'concept-algorithm-run-read', path: 'data/concept-algorithm-run-read.v1.sql', access: 'read', parameters: [text],
    columns: [text, text, text, integer, text, integer, integer, text, text, integer, text, text, nullableText],
  },
  {
    id: 'concept-algorithm-run-evolution', path: 'data/concept-algorithm-run-evolution.v1.sql', access: 'read', parameters: [text],
    columns: [integer, text, integer, text, text, text, nullableInteger, text, integer, text, text, text, text, nullableText],
  },
  {
    id: 'concept-algorithm-run-foundations', path: 'data/concept-algorithm-run-foundations.v1.sql', access: 'read', parameters: [text],
    columns: [integer, text, text, text, text, text, real, integer, integer, integer],
  },
];
