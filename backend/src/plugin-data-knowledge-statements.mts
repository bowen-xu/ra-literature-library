/** Statements of the manual research knowledge operations: definition claims,
 * object revisions, and relation assertions with their endpoint nodes. A `v2`
 * path reads Core metadata through the migration 243 public views instead of
 * the Core base table the original `v1` resource names. */

export interface KnowledgeStatementFieldSpec {
  readonly dataType: 'integer' | 'real' | 'text' | 'blob';
  readonly nullable: boolean;
}

export interface KnowledgeStatementSpec {
  readonly id: string;
  readonly path: string;
  readonly access: 'read' | 'write';
  readonly parameters: readonly KnowledgeStatementFieldSpec[];
  readonly columns: readonly KnowledgeStatementFieldSpec[];
}

const text: KnowledgeStatementFieldSpec = {dataType: 'text', nullable: false};
const nullableText: KnowledgeStatementFieldSpec = {dataType: 'text', nullable: true};
const integer: KnowledgeStatementFieldSpec = {dataType: 'integer', nullable: false};

const nodeColumns: readonly KnowledgeStatementFieldSpec[] = [text, text, text];

export const LITERATURE_KNOWLEDGE_STATEMENTS: readonly KnowledgeStatementSpec[] = [
  // Definition claims
  {id: 'definition-manual-list', path: 'data/definition-manual-list.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {
    id: 'definition-manual-current-revision', path: 'data/definition-manual-current-revision.v1.sql', access: 'read', parameters: [text], columns: [integer],
  },
  {
    id: 'definition-manual-update', path: 'data/definition-manual-update.v1.sql', access: 'write', parameters: [text, text, text, text, integer], columns: [],
  },
  // Object revisions
  {
    id: 'knowledge-manual-revisions', path: 'data/knowledge-manual-revisions.v1.sql', access: 'read', parameters: [text, text],
    columns: [text, text, text, integer, text, text, text, text],
  },
  // Relation assertions
  {id: 'relation-manual-list', path: 'data/relation-manual-list.v1.sql', access: 'read', parameters: [nullableText], columns: [text]},
  {
    id: 'relation-manual-read', path: 'data/relation-manual-read.v2.sql', access: 'read', parameters: [text],
    columns: [text, nullableText, nullableText, text, text, text, text, text, text, text, text, text, text, integer, integer, text, text],
  },
  {
    id: 'relation-manual-insert', path: 'data/relation-manual-insert.v1.sql', access: 'write',
    parameters: [text, nullableText, text, text, text, text, text, text, text, text], columns: [],
  },
  {
    id: 'relation-manual-update', path: 'data/relation-manual-update.v1.sql', access: 'write',
    parameters: [text, nullableText, text, text, text, text, text, text, text, text, integer, integer], columns: [],
  },
  {
    id: 'relation-manual-evidence-insert', path: 'data/relation-manual-evidence-insert.v1.sql', access: 'write',
    parameters: [text, text, text, text, text], columns: [],
  },
  // Endpoint nodes and the project and anchor a relation may name
  {id: 'relation-node-search-concept', path: 'data/relation-node-search-concept.v1.sql', access: 'read', parameters: [text], columns: nodeColumns},
  {id: 'relation-node-search-definition-claim', path: 'data/relation-node-search-definition_claim.v1.sql', access: 'read', parameters: [text], columns: nodeColumns},
  {id: 'relation-node-search-reading-unit', path: 'data/relation-node-search-reading_unit.v1.sql', access: 'read', parameters: [text], columns: nodeColumns},
  {id: 'relation-node-search-paper', path: 'data/relation-node-search-paper.v1.sql', access: 'read', parameters: [text], columns: nodeColumns},
  {id: 'relation-node-search-note-page', path: 'data/relation-node-search-note_page.v2.sql', access: 'read', parameters: [text], columns: nodeColumns},
  {id: 'relation-node-read-concept', path: 'data/relation-node-read-concept.v1.sql', access: 'read', parameters: [text], columns: nodeColumns},
  {id: 'relation-node-read-definition-claim', path: 'data/relation-node-read-definition_claim.v1.sql', access: 'read', parameters: [text], columns: nodeColumns},
  {id: 'relation-node-read-reading-unit', path: 'data/relation-node-read-reading_unit.v1.sql', access: 'read', parameters: [text], columns: nodeColumns},
  {id: 'relation-node-read-paper', path: 'data/relation-node-read-paper.v1.sql', access: 'read', parameters: [text], columns: nodeColumns},
  {id: 'relation-node-read-note-page', path: 'data/relation-node-read-note_page.v2.sql', access: 'read', parameters: [text], columns: nodeColumns},
  {id: 'kp-project-exists', path: 'data/knowledge-promotion-project-exists.v2.sql', access: 'read', parameters: [text], columns: [integer]},
  {id: 'kp-anchor-exists', path: 'data/knowledge-promotion-anchor-exists.v1.sql', access: 'read', parameters: [text], columns: [integer]},
];
