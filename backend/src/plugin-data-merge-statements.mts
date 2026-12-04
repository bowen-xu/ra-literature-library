export interface MergeStatementFieldSpec {
  readonly dataType: 'integer' | 'real' | 'text' | 'blob';
  readonly nullable: boolean;
}

export interface MergeStatementSpec {
  readonly id: string;
  readonly path: string;
  readonly access: 'read' | 'write';
  readonly parameters: readonly MergeStatementFieldSpec[];
  readonly columns: readonly MergeStatementFieldSpec[];
}

const text: MergeStatementFieldSpec = {dataType: 'text', nullable: false};
const nullableText: MergeStatementFieldSpec = {dataType: 'text', nullable: true};
const integer: MergeStatementFieldSpec = {dataType: 'integer', nullable: false};

export const LITERATURE_MERGE_CAPTURE_STATEMENTS: readonly MergeStatementSpec[] = [
  // Concept usage capture
  {id: 'concept-capture-anchor-quote', path: 'data/concept-capture-anchor-quote.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'kp-canonical-concept', path: 'data/knowledge-promotion-canonical-concept.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'kp-alias-insert', path: 'data/knowledge-promotion-alias-insert.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'kp-concept-revision-update', path: 'data/knowledge-promotion-concept-revision-update.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'kp-definition-insert', path: 'data/knowledge-promotion-definition-insert.v1.sql', access: 'write', parameters: [text, text, text, text, text], columns: []},
  {id: 'kp-definition-evidence-insert', path: 'data/knowledge-promotion-definition-evidence-insert.v1.sql', access: 'write', parameters: [text, text, text], columns: []},
  {id: 'kp-definition-read', path: 'data/knowledge-promotion-definition-read.v1.sql', access: 'read', parameters: [text], columns: [text, text, text, text, text, text, integer, integer, text, text]},
  {id: 'kp-term-usage-lookup', path: 'data/knowledge-promotion-term-usage-lookup.v1.sql', access: 'read', parameters: [text, text, nullableText], columns: [text]},
  {id: 'kp-term-usage-insert', path: 'data/knowledge-promotion-term-usage-insert.v1.sql', access: 'write', parameters: [text, text, nullableText, text, text, text], columns: []},
  {id: 'kp-term-usage-read', path: 'data/knowledge-promotion-term-usage-read.v1.sql', access: 'read', parameters: [text], columns: [text, text, nullableText, text, text, text, nullableText, nullableText, integer, nullableText, text, text, text, integer, text, text]},
  // Duplicate merge
  {id: 'dup-merge-header', path: 'data/duplicate-merge-outer-header.v1.sql', access: 'read', parameters: [text], columns: [text, text]},
  {id: 'dup-merge-archived-at', path: 'data/duplicate-merge-outer-archived-at.v1.sql', access: 'read', parameters: [text], columns: [nullableText]},
  {id: 'dup-merge-attachments', path: 'data/duplicate-merge-outer-attachments.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'dup-merge-identifiers', path: 'data/duplicate-merge-outer-identifiers.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'dup-merge-anchors', path: 'data/duplicate-merge-outer-anchors.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {id: 'dup-merge-added-projects', path: 'data/duplicate-merge-outer-added-projects.v2.sql', access: 'read', parameters: [text, text], columns: [text]},
  {id: 'dup-merge-added-tags', path: 'data/duplicate-merge-outer-added-tags.v1.sql', access: 'read', parameters: [text, text], columns: [text]},
  {id: 'dup-merge-added-provenance', path: 'data/duplicate-merge-outer-added-provenance.v1.sql', access: 'read', parameters: [text, text], columns: [text]},
  {id: 'dup-merge-insert-tag', path: 'data/duplicate-merge-outer-insert-tag.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'dup-merge-insert-provenance', path: 'data/duplicate-merge-outer-insert-provenance.v1.sql', access: 'write', parameters: [text, text, text], columns: []},
  {id: 'dup-merge-move-reading-states', path: 'data/duplicate-merge-outer-move-reading-states.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'dup-merge-move-attachments', path: 'data/duplicate-merge-outer-move-attachments.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'dup-merge-move-identifiers', path: 'data/duplicate-merge-outer-move-identifiers.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'dup-merge-move-anchors', path: 'data/duplicate-merge-outer-move-anchors.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'dup-merge-move-reading-sources', path: 'data/duplicate-merge-outer-move-reading-sources.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'dup-merge-archive-source', path: 'data/duplicate-merge-outer-archive-source.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'dup-merge-mark-candidate', path: 'data/duplicate-merge-outer-mark-candidate.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'dup-merge-titles', path: 'data/duplicate-merge-outer-titles.v1.sql', access: 'read', parameters: [text, text], columns: [text, text]},
  {id: 'dup-merge-timestamp', path: 'data/duplicate-merge-outer-timestamp.v1.sql', access: 'read', parameters: [], columns: [text]},
  {id: 'dup-merge-history-insert', path: 'data/duplicate-merge-outer-history-insert.v1.sql', access: 'write', parameters: [text, text, text, text, text], columns: []},
  {id: 'dup-merge-copy-memberships', path: 'data/duplicate-merge-copy-memberships.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'dup-merge-copy-assignments', path: 'data/duplicate-merge-copy-assignments.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'dup-merge-nal-target', path: 'data/duplicate-merge-nal-target.v1.sql', access: 'read', parameters: [text, text], columns: [text]},
  {id: 'dup-merge-insert-annotation', path: 'data/duplicate-merge-insert-annotation.v1.sql', access: 'write', parameters: [text, text, text], columns: []},
  // Duplicate undo
  {id: 'dup-undo-header', path: 'data/duplicate-undo-header.v1.sql', access: 'read', parameters: [text], columns: [text, text, text]},
  {id: 'dup-undo-collection-memberships', path: 'data/duplicate-undo-collection-memberships.v1.sql', access: 'read', parameters: [], columns: [text, text]},
  {id: 'dup-undo-collection-assignments', path: 'data/duplicate-undo-collection-assignments.v1.sql', access: 'read', parameters: [], columns: [text, text]},
  {id: 'dup-undo-delete-annotation', path: 'data/duplicate-undo-delete-annotation.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'dup-undo-delete-statement', path: 'data/duplicate-undo-delete-statement.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'dup-undo-delete-membership', path: 'data/duplicate-undo-delete-membership.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'dup-undo-delete-assignment', path: 'data/duplicate-undo-delete-assignment.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'dup-undo-increment-collection-revision', path: 'data/duplicate-undo-increment-collection-revision.v1.sql', access: 'write', parameters: [], columns: []},
  {id: 'dup-undo-restore-reading-state', path: 'data/duplicate-undo-restore-reading-state.v1.sql', access: 'write', parameters: [text, text, text], columns: []},
  {id: 'dup-undo-restore-attachment', path: 'data/duplicate-undo-restore-attachment.v1.sql', access: 'write', parameters: [text, text, text], columns: []},
  {id: 'dup-undo-restore-identifier', path: 'data/duplicate-undo-restore-identifier.v1.sql', access: 'write', parameters: [text, text, text], columns: []},
  {id: 'dup-undo-restore-anchor', path: 'data/duplicate-undo-restore-anchor.v1.sql', access: 'write', parameters: [text, text, text], columns: []},
  {id: 'dup-undo-restore-reading-sources', path: 'data/duplicate-undo-restore-reading-sources.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'dup-undo-delete-provenance', path: 'data/duplicate-undo-delete-provenance.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'dup-undo-delete-tag', path: 'data/duplicate-undo-delete-tag.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'dup-undo-restore-archive', path: 'data/duplicate-undo-restore-archive.v1.sql', access: 'write', parameters: [text, nullableText], columns: []},
  {id: 'dup-undo-reset-candidate', path: 'data/duplicate-undo-reset-candidate.v1.sql', access: 'write', parameters: [text], columns: []},
  {id: 'dup-undo-mark-undone', path: 'data/duplicate-undo-mark-undone.v1.sql', access: 'write', parameters: [text], columns: []},
];
