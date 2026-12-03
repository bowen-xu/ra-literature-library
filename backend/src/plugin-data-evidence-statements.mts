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

export const LITERATURE_EVIDENCE_STATEMENTS: readonly StatementSpec[] = [
  // Evidence Read (Core public read views v2 + links v1)
  {
    id: 'evidence-read-claims',
    path: 'data/evidence-read-claims.v2.sql',
    access: 'read',
    parameters: [nullableText],
    columns: [text, nullableText, nullableText, text, text, text, text, integer, integer, text, text],
  },
  {
    id: 'evidence-read-source',
    path: 'data/evidence-read-source.v2.sql',
    access: 'read',
    parameters: [text],
    columns: [text, nullableText, text, text, text, text, text, integer, nullableText, text, text, text, text, nullableText, text, text],
  },
  {
    id: 'evidence-read-sources',
    path: 'data/evidence-read-sources.v2.sql',
    access: 'read',
    parameters: [nullableText],
    columns: [text, nullableText, text, text, text, text, text, integer, nullableText, text, text, text, text, nullableText, text, text],
  },
  {
    id: 'evidence-read-links',
    path: 'data/evidence-read-links.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text, text, text, text, text],
  },
  // Evidence Write
  {
    id: 'evidence-write-claim',
    path: 'data/evidence-write-claim.v2.sql',
    access: 'read',
    parameters: [text],
    columns: [text, nullableText, nullableText, text, text, text, text, integer, integer, text, text],
  },
  {
    id: 'evidence-write-revision',
    path: 'data/evidence-write-revision.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [integer],
  },
  {
    id: 'evidence-write-insert',
    path: 'data/evidence-write-insert.v1.sql',
    access: 'write',
    parameters: [text, nullableText, text, text],
    columns: [],
  },
  {
    id: 'evidence-write-update',
    path: 'data/evidence-write-update.v1.sql',
    access: 'write',
    parameters: [text, nullableText, text, text, integer],
    columns: [],
  },
  {
    id: 'evidence-write-history',
    path: 'data/evidence-write-history.v1.sql',
    access: 'write',
    parameters: [text, text, integer, text, text],
    columns: [],
  },
  {
    id: 'evidence-write-link-upsert',
    path: 'data/evidence-write-link-upsert.v1.sql',
    access: 'write',
    parameters: [text, text, text, text, text],
    columns: [],
  },
  {
    id: 'evidence-write-link-lookup',
    path: 'data/evidence-write-link-lookup.v1.sql',
    access: 'read',
    parameters: [text, text, text],
    columns: [text, text],
  },
  // Evidence Matrix Save (uses core_project_members_v1)
  {
    id: 'evidence-matrix-project-belongs',
    path: 'data/evidence-matrix-project-belongs.v2.sql',
    access: 'read',
    parameters: [text, text],
    columns: [integer],
  },
  {
    id: 'evidence-matrix-insert',
    path: 'data/evidence-matrix-insert.v1.sql',
    access: 'write',
    parameters: [text, text, text, text, text],
    columns: [],
  },
  {
    id: 'evidence-matrix-header',
    path: 'data/evidence-matrix-header.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text, integer],
  },
  {
    id: 'evidence-matrix-update',
    path: 'data/evidence-matrix-update.v1.sql',
    access: 'write',
    parameters: [text, text, text, text, integer, integer],
    columns: [],
  },
  {
    id: 'evidence-matrix-revision',
    path: 'data/evidence-matrix-revision.v1.sql',
    access: 'write',
    parameters: [text, text, integer, text, text],
    columns: [],
  },
  // Structured Reading Units
  {
    id: 'reading-units-list',
    path: 'data/reading-units-list.v1.sql',
    access: 'read',
    parameters: [nullableText, nullableText],
    columns: [text],
  },
  {
    id: 'reading-units-read',
    path: 'data/reading-units-read.v2.sql',
    access: 'read',
    parameters: [text],
    columns: [text, nullableText, nullableText, nullableText, nullableText, text, text, text, text, text, integer, integer, text, text],
  },
  {
    id: 'reading-units-template-read',
    path: 'data/reading-units-template-read.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text, text],
  },
  {
    id: 'reading-units-current-revision',
    path: 'data/reading-units-current-revision.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [integer],
  },
  {
    id: 'reading-units-insert',
    path: 'data/reading-units-insert.v1.sql',
    access: 'write',
    parameters: [text, nullableText, nullableText, text, text, text, text],
    columns: [],
  },
  {
    id: 'reading-units-update',
    path: 'data/reading-units-update.v1.sql',
    access: 'write',
    parameters: [text, nullableText, nullableText, text, text, text, text, integer],
    columns: [],
  },
  {
    id: 'reading-units-evidence-upsert',
    path: 'data/reading-units-evidence-upsert.v1.sql',
    access: 'write',
    parameters: [text, text, text, text, text],
    columns: [],
  },
  {
    id: 'research-revision-insert',
    path: 'data/nal-bootstrap-research-revision-insert.v1.sql',
    access: 'write',
    parameters: [text, text, text, integer, text, text, text],
    columns: [],
  },
  // Research Concepts Search
  {
    id: 'concepts-search',
    path: 'data/concepts-search.v1.sql',
    access: 'read',
    parameters: [text, text],
    columns: [text],
  },
  {
    id: 'concepts-main',
    path: 'data/nal-bootstrap-concept-main.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text, text, text, text, text, text, text, integer, integer, integer, text, text],
  },
  {
    id: 'concepts-terms',
    path: 'data/nal-bootstrap-concept-terms.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text, text],
  },
  {
    id: 'concepts-term-read',
    path: 'data/nal-bootstrap-term-read.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text, text, text, text, text, integer, text, text],
  },
];
