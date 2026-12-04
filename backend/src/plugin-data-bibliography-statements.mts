export interface BibliographyStatementFieldSpec {
  readonly dataType: 'integer' | 'real' | 'text' | 'blob';
  readonly nullable: boolean;
}

export interface BibliographyStatementSpec {
  readonly id: string;
  readonly path: string;
  readonly access: 'read' | 'write';
  readonly parameters: readonly BibliographyStatementFieldSpec[];
  readonly columns: readonly BibliographyStatementFieldSpec[];
}

const text: BibliographyStatementFieldSpec = {dataType: 'text', nullable: false};
const nullableText: BibliographyStatementFieldSpec = {dataType: 'text', nullable: true};
const integer: BibliographyStatementFieldSpec = {dataType: 'integer', nullable: false};
const nullableInteger: BibliographyStatementFieldSpec = {dataType: 'integer', nullable: true};

/** The original reviewed `literature.bibliography.*` SQL resources, served by
 * this package for other plugins' citation workflows. */
export const LITERATURE_BIBLIOGRAPHY_STATEMENTS: readonly BibliographyStatementSpec[] = [
  {id: 'catalog-bibliography-match-doi', path: 'data/catalog-bibliography-match-doi.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'catalog-bibliography-match-title', path: 'data/catalog-bibliography-match-title.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'catalog-bibliography-match-title-fallback', path: 'data/catalog-bibliography-match-title-fallback.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {
    id: 'catalog-bibliography-citation-search',
    path: 'data/catalog-bibliography-citation-search.v2.sql',
    access: 'read',
    parameters: [text, integer, text, text],
    columns: [text, text, nullableInteger, text, text, text, integer, integer, nullableText],
  },
  {id: 'catalog-bibliography-imported-key', path: 'data/catalog-bibliography-imported-key.v1.sql', access: 'read', parameters: [text], columns: [nullableText]},
  {id: 'catalog-bibliography-source-exists', path: 'data/catalog-bibliography-source-exists.v1.sql', access: 'read', parameters: [text], columns: [integer]},
];
