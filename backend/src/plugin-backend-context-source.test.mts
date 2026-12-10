import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {BackendFailure, type DataValue, type JsonValue, type OperationContext} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {createLiteratureContextSourceHandlers} from './plugin-backend-context-source.mts';
import {LITERATURE_AGENT} from './submission-kind.mts';
import {LITERATURE_BACKEND_OPERATIONS, LITERATURE_CATALOG_READ_CAPABILITY, LITERATURE_STATEMENTS} from './plugin-data-declaration.mts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const text = (value: string): DataValue => ({kind: 'text', value});
const ITEM = '10000000-0000-4000-8000-000000000e01', ATTACHMENT = '10000000-0000-4000-8000-000000000e02', SECOND = '10000000-0000-4000-8000-000000000e03';
const REQUEST: JsonValue = {question: 'search', kind: 'paper', query: 'Zephyr'};
const row = (item: string, attachment: string, title: string, name: string): readonly DataValue[] => [text(item), text(attachment), text(title), text(name)];

/** One search over the rows the test supplies; nothing else may be asked of Core. */
function search(request: JsonValue, rows: readonly (readonly DataValue[])[] = []) {
  const asked: string[] = [];
  const context: OperationContext = {
    operation: 'search_context_papers', access: 'read', payload: {request},
    async read(statement, args = []) {
      asked.push(`${statement} ${JSON.stringify(args)}`);
      return statement === 'catalog-context-search' ? [...rows] : [];
    },
    async write() {throw new Error('a read operation writes nothing');},
    async notifyDelete() {throw new Error('a read operation deletes nothing');},
    async callParticipant() {throw new Error('the search asks no participant');},
  };
  return {asked, read: () => createLiteratureContextSourceHandlers().search_context_papers!(context)};
}
/** The read ends with the failure the package declares for it. */
async function refused(read: Promise<unknown>, code: string): Promise<void> {
  await assert.rejects(read, (cause: unknown) => cause instanceof BackendFailure && cause.code === code);
}

test('the search is declared as the paper kind\'s question: one read operation over one statement, the search the Workbench ran over the same tables', () => {
  assert.deepEqual(LITERATURE_AGENT.contextSources, [
    {kind: 'paper', search: 'search_context_papers', label: 'label_context_resource', descriptor: 'describe_context_paper', structuredView: 'read_context_structured_source'},
    {kind: 'paperMetadata', operation: 'read_context_paper_metadata'},
    {kind: 'paperGroup', search: 'search_context_papers', label: 'label_context_resource', inventory: 'inventory_context_group', memberOwner: 'check_context_member_owner', noteOwners: 'read_context_note_owners', ownerNotes: 'read_context_owner_notes'},
  ]);
  assert.deepEqual(LITERATURE_BACKEND_OPERATIONS.filter(operation => operation.name === 'search_context_papers'),
    [{name: 'search_context_papers', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'}]);
  const column = {dataType: 'text', nullable: false};
  assert.deepEqual(LITERATURE_STATEMENTS.filter(statement => statement.id === 'catalog-context-search'),
    [{id: 'catalog-context-search', path: 'data/catalog-context-search.v1.sql', access: 'read', parameters: [column], columns: [column, column, column, column]}]);
  assert.equal(readFileSync(path.join(root, 'backend/data/catalog-context-search.v1.sql'), 'utf8'),
    'select i.id, a.id, i.title, a.display_name\n  from bibliographic_items i join attachments a on a.item_id = i.id\n' +
    " where i.trashed_at is null and a.attachment_kind = 'pdf'\n" +
    "   and instr(lower(i.title||' '||a.display_name), lower(?1)) > 0\n" +
    ' order by i.updated_at desc, a.id\n limit 60\n');
});

test('label question preserves resource identity and asks the matching fixed statement', async () => {
  const asked: string[] = [];
  const context: OperationContext = {
    operation: 'label_context_resource', access: 'read', payload: {request: {question: 'label', resource: {kind: 'paper', resourceId: ITEM}}},
    async read(statement, args = []) {asked.push(`${statement} ${JSON.stringify(args)}`); return [[text('first.pdf')]];},
    async write() {throw new Error('read must not write');}, async notifyDelete() {throw new Error('read must not delete');},
    async callParticipant() {throw new Error('read needs no participant');},
  };
  const handler = createLiteratureContextSourceHandlers().label_context_resource!;
  assert.deepEqual(await handler(context), {resource: {kind: 'paper', resourceId: ITEM}, label: 'first.pdf'});
  assert.deepEqual(asked, [`catalog-context-pdf-label ${JSON.stringify([text(ITEM), {kind: 'null', value: null}])}`]);
  const absent = {...context, payload: {request: {question: 'label', resource: {kind: 'paperGroup', resourceId: ITEM}}}, async read() {return [];}};
  assert.deepEqual(await handler(absent), {resource: {kind: 'paperGroup', resourceId: ITEM}, label: null});
});

test('inventory question keeps its owner and orders the package statement results', async () => {
  const asked: string[] = [];
  const context: OperationContext = {
    operation: 'inventory_context_group', access: 'read', payload: {request: {question: 'inventory', kind: 'paperGroup', resourceId: ITEM}},
    async read(statement, args = []) {asked.push(`${statement} ${JSON.stringify(args)}`); return [[text(ATTACHMENT), text('first.pdf')], [text(SECOND), text('second.pdf')]];},
    async write() {throw new Error('read must not write');}, async notifyDelete() {throw new Error('read must not delete');},
    async callParticipant() {throw new Error('read needs no participant');},
  };
  const handler = createLiteratureContextSourceHandlers().inventory_context_group!;
  assert.deepEqual(await handler(context), {kind: 'paperGroup', resourceId: ITEM, members: [{id: ATTACHMENT, label: 'first.pdf'}, {id: SECOND, label: 'second.pdf'}]});
  assert.deepEqual(asked, [`catalog-context-pdf-inventory ${JSON.stringify([text(ITEM)])}`]);
  await refused(handler({...context, payload: {request: {question: 'inventory', kind: 'noteGroup', resourceId: ITEM}}}), 'invalid_input');
});

test('memberOwner and noteOwners questions read the package statements and preserve ownership rules', async () => {
  const asked: string[] = [];
  const handlers = createLiteratureContextSourceHandlers();
  const baseContext: OperationContext = {
    operation: 'check_context_member_owner', access: 'read',
    payload: {request: {question: 'memberOwner', kind: 'paperGroup', resourceId: ITEM, memberId: ATTACHMENT}},
    async read(statement, args = []) {
      asked.push(`${statement} ${JSON.stringify(args)}`);
      if (statement === 'catalog-context-attachment-owner') return [[text(ITEM)]];
      if (statement === 'catalog-context-note-owners') return [[text(ITEM)], [text(SECOND)]];
      if (statement === 'catalog-context-owner-notes') return [[text(ATTACHMENT)], [text(SECOND)]];
      return [];
    },
    async write() {throw new Error('read must not write');}, async notifyDelete() {throw new Error('read must not delete');},
    async callParticipant() {throw new Error('read needs no participant');},
  };
  assert.deepEqual(await handlers.check_context_member_owner!(baseContext), {kind: 'paperGroup', resourceId: ITEM, memberId: ATTACHMENT, allowed: true});
  assert.deepEqual(await handlers.check_context_member_owner!({...baseContext, async read() {return [];}}), {kind: 'paperGroup', resourceId: ITEM, memberId: ATTACHMENT, allowed: true});
  assert.deepEqual(await handlers.check_context_member_owner!({...baseContext, async read() {return [[text(SECOND)]];}}), {kind: 'paperGroup', resourceId: ITEM, memberId: ATTACHMENT, allowed: false});
  await refused(handlers.check_context_member_owner!({...baseContext, payload: {request: {question: 'memberOwner', kind: 'noteGroup', resourceId: ITEM, memberId: ATTACHMENT}}}), 'invalid_input');

  const noteCtx: OperationContext = {...baseContext, operation: 'read_context_note_owners', payload: {request: {question: 'noteOwners', kind: 'paperGroup', noteId: ATTACHMENT}}};
  assert.deepEqual(await handlers.read_context_note_owners!(noteCtx), {kind: 'paperGroup', noteId: ATTACHMENT, ownerIds: [ITEM, SECOND]});
  await refused(handlers.read_context_note_owners!({...noteCtx, payload: {request: {question: 'noteOwners', kind: 'noteGroup', noteId: ATTACHMENT}}}), 'invalid_input');

  const ownerNotesCtx: OperationContext = {...baseContext, operation: 'read_context_owner_notes', payload: {request: {question: 'ownerNotes', kind: 'paperGroup', resourceId: ITEM}}};
  assert.deepEqual(await handlers.read_context_owner_notes!(ownerNotesCtx), {kind: 'paperGroup', resourceId: ITEM, noteIds: [ATTACHMENT, SECOND]});
  await refused(handlers.read_context_owner_notes!({...ownerNotesCtx, payload: {request: {question: 'ownerNotes', kind: 'noteGroup', resourceId: ITEM}}}), 'invalid_input');
  assert.deepEqual(asked, [
    `catalog-context-attachment-owner ${JSON.stringify([text(ATTACHMENT)])}`,
    `catalog-context-note-owners ${JSON.stringify([text(ATTACHMENT)])}`,
    `catalog-context-owner-notes ${JSON.stringify([text(ITEM)])}`,
  ]);

  const batchNotesCtx: OperationContext = {
    ...baseContext,
    operation: 'read_context_note_owners',
    payload: {request: {question: 'noteOwners', kind: 'paperGroup', noteIds: [ATTACHMENT, SECOND]}},
    async read(statement, args = []) {
      assert.equal(statement, 'catalog-context-sourced-notes');
      assert.deepEqual(args, [text(JSON.stringify([ATTACHMENT, SECOND]))]);
      return [[text(ATTACHMENT)]];
    },
  };
  assert.deepEqual(await handlers.read_context_note_owners!(batchNotesCtx), {
    kind: 'paperGroup',
    sourcedNoteIds: [ATTACHMENT],
  });

  const batchOwnersCtx: OperationContext = {
    ...baseContext,
    operation: 'read_context_owner_notes',
    payload: {request: {question: 'ownerNotes', kind: 'paperGroup', resourceIds: [ITEM, SECOND]}},
    async read(statement, args = []) {
      assert.equal(statement, 'catalog-context-batch-owner-notes');
      assert.deepEqual(args, [text(JSON.stringify([ITEM, SECOND]))]);
      return [[text(ITEM), text(ATTACHMENT)]];
    },
  };
  assert.deepEqual(await handlers.read_context_owner_notes!(batchOwnersCtx), {
    kind: 'paperGroup',
    items: [{resourceId: ITEM, noteIds: [ATTACHMENT]}, {resourceId: SECOND, noteIds: []}],
  });
});

test('paperGroup catalog search answers with metadata, PDF attachments, and reading-notes group parts', async () => {
  const asked: string[] = [];
  const context: OperationContext = {
    operation: 'search_context_papers',
    access: 'read',
    payload: {request: {question: 'search', kind: 'paperGroup', query: 'Needle'}},
    async read(statement, args = []) {
      asked.push(`${statement} ${JSON.stringify(args)}`);
      if (statement === 'context-catalog-papers') return [[text(ITEM), text('Needle Paper')]];
      if (statement === 'catalog-context-pdf-inventory') return [[text(ATTACHMENT), text('first.pdf')]];
      return [];
    },
    async write() {throw new Error('read must not write');},
    async notifyDelete() {throw new Error('read must not delete');},
    async callParticipant() {throw new Error('read needs no participant');},
  };
  const handler = createLiteratureContextSourceHandlers().search_context_papers!;
  assert.deepEqual(await handler(context), {
    candidates: [{
      label: 'Needle Paper',
      resource: {
        kind: 'paperGroup',
        resourceId: ITEM,
        newMemberAccess: 'readWrite',
        groupAccess: 'readWrite',
        parts: [
          {resource: {kind: 'paperMetadata', resourceId: ITEM}, label: '元数据', selected: true, access: 'readWrite'},
          {resource: {kind: 'paper', resourceId: ITEM, attachmentId: ATTACHMENT, pageIndex: null}, label: 'first.pdf', selected: true, access: 'readOnly'},
          {resource: {kind: 'paperNotes', resourceId: ITEM, excludedNoteIds: []}, label: '阅读笔记', selected: true, access: 'readWrite'},
        ],
      },
    }],
  });
  assert.deepEqual(asked, [
    'context-catalog-papers [{"kind":"text","value":"Needle"}]',
    `catalog-context-pdf-inventory ${JSON.stringify([text(ITEM)])}`,
  ]);
});

test('descriptor question resolves the active PDF attachment digest and item title', async () => {
  const asked: string[] = [];
  const handler = createLiteratureContextSourceHandlers().describe_context_paper!;
  const context: OperationContext = {
    operation: 'describe_context_paper', access: 'read',
    payload: {request: {question: 'descriptor', kind: 'paper', resourceId: ITEM, memberId: null}},
    async read(statement, args = []) {
      asked.push(`${statement} ${JSON.stringify(args)}`);
      return [[text(ATTACHMENT), text('a'.repeat(64)), text('Left Paper')]];
    },
    async write() {throw new Error('read must not write');}, async notifyDelete() {throw new Error('read must not delete');},
    async callParticipant() {throw new Error('read needs no participant');},
  };
  assert.deepEqual(await handler(context), {
    kind: 'paper',
    resourceId: ITEM,
    memberId: null,
    descriptor: {memberId: ATTACHMENT, contentSha256: 'a'.repeat(64), title: 'Left Paper'},
  });
  assert.deepEqual(await handler({...context, payload: {request: {question: 'descriptor', kind: 'paper', resourceId: ITEM, memberId: ATTACHMENT}}, async read() {return [];}}), {
    kind: 'paper',
    resourceId: ITEM,
    memberId: ATTACHMENT,
    descriptor: null,
  });
  assert.deepEqual(asked, [`catalog-context-pdf-descriptor ${JSON.stringify([text(ITEM), {kind: 'null', value: null}])}`]);
  assert.deepEqual(await handler({
    ...context,
    payload: {request: {question: 'descriptor', kind: 'paper', resourceId: null, memberId: ATTACHMENT}},
    async read(statement, args = []) {
      assert.equal(statement, 'catalog-context-attachment-descriptor');
      assert.deepEqual(args, [text(ATTACHMENT)]);
      return [[text(ATTACHMENT), text('b'.repeat(64)), text(ITEM)]];
    },
  }), {
    kind: 'paper',
    resourceId: null,
    memberId: ATTACHMENT,
    descriptor: {memberId: ATTACHMENT, contentSha256: 'b'.repeat(64), ownerId: ITEM},
  });
  const noteHandler = createLiteratureContextSourceHandlers().read_context_note_owners!;
  assert.deepEqual(await noteHandler({
    ...context,
    operation: 'read_context_note_owners',
    payload: {request: {question: 'noteOwners', kind: 'paperGroup', blockId: SECOND}},
    async read(statement, args = []) {
      assert.equal(statement, 'catalog-context-block-page');
      assert.deepEqual(args, [text(SECOND)]);
      return [[text(ATTACHMENT)]];
    },
  }), {kind: 'paperGroup', blockId: SECOND, pageId: ATTACHMENT});
  assert.deepEqual(await noteHandler({
    ...context,
    operation: 'read_context_note_owners',
    payload: {request: {question: 'noteOwners', kind: 'paperGroup', blockId: SECOND, readingSource: true}},
    async read(statement, args = []) {
      assert.equal(statement, 'catalog-context-reading-source');
      assert.deepEqual(args, [text(SECOND)]);
      return [[
        text(ATTACHMENT), text('highlight'), {kind: 'null', value: null}, text(ITEM), text('Left Paper'),
        text(ATTACHMENT), text('a'.repeat(64)), {kind: 'integer', value: 2n}, text('p.3'), text('[]'),
        text('quote'), text('pre'), text('suf'), {kind: 'null', value: null}, {kind: 'integer', value: 1n},
      ]];
    },
  }), {
    kind: 'paperGroup',
    blockId: SECOND,
    pageId: ATTACHMENT,
    readingSource: {
      pageId: ATTACHMENT,
      noteType: 'highlight',
      anchorId: null,
      sourceId: ITEM,
      sourceTitle: 'Left Paper',
      paperId: ITEM,
      paperTitle: 'Left Paper',
      attachmentId: ATTACHMENT,
      contentSha256: 'a'.repeat(64),
      pageIndex: '2',
      pageLabel: 'p.3',
      rects: '[]',
      quoteExact: 'quote',
      quotePrefix: 'pre',
      quoteSuffix: 'suf',
      selector: null,
      locatorVersion: '1',
    },
  });
  await refused(handler({...context, payload: {request: {question: 'descriptor', kind: 'paperGroup', resourceId: ITEM, memberId: null}}}), 'invalid_input');
  await refused(handler({...context, payload: {request: {question: 'descriptor', kind: 'paper', resourceId: ITEM, memberId: 7}}}), 'invalid_input');
  assert.deepEqual(await handler({
    ...context,
    payload: {request: {question: 'descriptor', kind: 'paper', claimId: SECOND}},
    async read(statement, args = []) {
      assert.equal(statement, 'evidence-write-revision');
      assert.deepEqual(args, [text(SECOND)]);
      return [[{kind: 'integer', value: 1n}]];
    },
  }), {kind: 'paper', claimId: SECOND, exists: true});
  assert.deepEqual(await handler({
    ...context,
    payload: {request: {question: 'descriptor', kind: 'paper', resourceId: ITEM, hostResources: true}},
    async read(statement, args = []) {
      assert.equal(statement, 'reading-evidence-validation-latest');
      assert.deepEqual(args, [text(ITEM)]);
      return [];
    },
  }), {kind: 'paper', resourceId: ITEM, contexts: []});
  assert.deepEqual(await handler({
    ...context,
    payload: {request: {question: 'descriptor', kind: 'paper', attachmentRecord: true, memberId: ATTACHMENT}},
    async read(statement, args = []) {
      assert.equal(statement, 'catalog-context-attachment-record');
      assert.deepEqual(args, [text(ATTACHMENT)]);
      return [[text(ATTACHMENT), text(ITEM), text('中文 α.pdf'), text('c'.repeat(64))]];
    },
  }), {
    kind: 'paper',
    memberId: ATTACHMENT,
    record: {memberId: ATTACHMENT, ownerId: ITEM, displayName: '中文 α.pdf', contentSha256: 'c'.repeat(64)},
  });
});

test('the search answers with each PDF attachment as the context names it, in the statement\'s order, with the label the search always gave', async () => {
  const {read, asked} = search(REQUEST, [row(ITEM, ATTACHMENT, 'Zephyr over the ridge', 'ridge.pdf'), row(ITEM, SECOND, 'Zephyr over the ridge', 'ridge-2.pdf')]);
  assert.deepEqual(await read(), {candidates: [
    {resource: {kind: 'paper', resourceId: ITEM, attachmentId: ATTACHMENT, pageIndex: null}, label: 'Zephyr over the ridge · ridge.pdf'},
    {resource: {kind: 'paper', resourceId: ITEM, attachmentId: SECOND, pageIndex: null}, label: 'Zephyr over the ridge · ridge-2.pdf'},
  ]});
  // The query is the statement's one bound parameter, and nothing else is read.
  assert.deepEqual(asked, ['catalog-context-search [{"kind":"text","value":"Zephyr"}]']);
  // No match: no candidate.
  assert.deepEqual(await search(REQUEST).read(), {candidates: []});
});

test('the search refuses another question or kind, a query it cannot read, and one over the bound, before it reads; a row it cannot read is its storage failure', async () => {
  // Another question, or a question about another kind: not this package's to answer.
  const others: readonly JsonValue[] = [{question: 'search', kind: 'manuscriptFile', query: 'x'}, {question: 'search', query: 'x'}, {question: 'list'}];
  for (const request of others) {
    const {read, asked} = search(request);
    await refused(read(), 'unavailable');
    assert.deepEqual(asked, []);
  }
  // A query that is not text, or over the bound Core keeps before it asks.
  const unreadable: readonly JsonValue[] = [{question: 'search', kind: 'paper', query: 7}, {question: 'search', kind: 'paper'}, {question: 'search', kind: 'paper', query: 'x'.repeat(513)}];
  for (const request of unreadable) {
    const {read, asked} = search(request);
    await refused(read(), 'invalid_input');
    assert.deepEqual(asked, []);
  }
  await refused(search(REQUEST, [[text(ITEM)]]).read(), 'storage_error');
});

test('paperMetadata content read projects sorted JSON from the three fixed statements and refuses missing items', async () => {
  const asked: string[] = [];
  const handler = createLiteratureContextSourceHandlers().read_context_paper_metadata!;
  const context: OperationContext = {
    operation: 'read_context_paper_metadata',
    access: 'read',
    payload: {request: {kind: 'paperMetadata', resourceId: ITEM}},
    async read(statement, args = []) {
      asked.push(`${statement} ${JSON.stringify(args)}`);
      if (statement === 'context-metadata-header') return [[text('{"title":"Helios Paper","year":2026}')]];
      if (statement === 'context-metadata-creators') return [[text('Ada Lovelace '), text('author')]];
      if (statement === 'context-metadata-identifiers') return [[text('doi'), text('10.1000/helios')]];
      return [];
    },
    async write() {throw new Error('read must not write');},
    async notifyDelete() {throw new Error('read must not delete');},
    async callParticipant() {throw new Error('read needs no participant');},
  };
  const result = await handler(context) as {sourceId: string; kind: string; resourceId: string; revision: string; anchor: string; text: string};
  assert.equal(result.sourceId, `paper:${ITEM}:metadata`);
  assert.equal(result.kind, 'paper');
  assert.equal(result.resourceId, ITEM);
  assert.equal(result.anchor, '{"content":"metadata"}');
  assert.equal(result.text, '{"creators":[["Ada Lovelace ","author"]],"identifiers":[["doi","10.1000/helios"]],"title":"Helios Paper","year":2026}');
  assert.ok(result.revision.startsWith('sha256:'));
  assert.deepEqual(asked, [
    `context-metadata-header ${JSON.stringify([text(ITEM)])}`,
    `context-metadata-creators ${JSON.stringify([text(ITEM)])}`,
    `context-metadata-identifiers ${JSON.stringify([text(ITEM)])}`,
  ]);
  await refused(handler({...context, async read() {return [];}}), 'not_found');
  await refused(handler({...context, payload: {request: {kind: 'paper', resourceId: ITEM}}}), 'unavailable');
});
