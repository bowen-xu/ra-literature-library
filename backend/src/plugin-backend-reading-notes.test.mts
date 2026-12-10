import assert from 'node:assert/strict';
import test from 'node:test';
import type {DataValue, JsonValue, OperationContext} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {createLiteratureReadingNoteHandlers} from './plugin-backend-reading-notes.mts';

function makeRow(values: readonly (string | number | bigint | null)[]): readonly DataValue[] {
  return values.map(v =>
    v === null ? {kind: 'null', value: null}
      : typeof v === 'string' ? {kind: 'text', value: v}
      : {kind: 'integer', value: BigInt(v)});
}

test('create, get, list, update position/color, and set status of reading notes via core.notes participant', async () => {
  const handlers = createLiteratureReadingNoteHandlers();
  const sha = 'a'.repeat(64);
  const pages = new Map<string, {id: string; title: string; status: string; isFavorite: boolean; revision: number; projectIds: string[]; tagIds: string[]; createdAt: string; updatedAt: string; trashedAt: string | null; body: string}>();
  const sources = new Map<string, {blockId: string; pageId: string; noteType: string; color: string; anchorId: string; paperId: string; paperTitle: string; attachmentId: string; sha256: string; pageIndex: number; pageLabel: string | null; rectsJson: string; quoteExact: string; quotePrefix: string; quoteSuffix: string; selectorJson: string | null}>();

  const makeContext = (payload: JsonValue): OperationContext => ({
    operation: 'test',
    access: 'write',
    payload,
    async notifyDelete() {return 0n;},
    async read(statementId, params = []) {
      if (statementId === 'reading-notes-attachment-lookup') {
        return [makeRow([sha, 'Synthetic Paper', 'paper.pdf'])];
      }
      if (statementId === 'reading-notes-get') {
        const key = params[0]?.kind === 'text' ? params[0].value : '';
        const found = [...sources.values()].find(s => s.blockId === key || s.pageId === key);
        if (!found) return [];
        return [makeRow([found.blockId, found.pageId, found.noteType, found.color, found.anchorId, found.paperId, found.paperTitle, found.attachmentId, found.sha256, found.pageIndex, found.pageLabel, found.rectsJson, found.quoteExact, found.quotePrefix, found.quoteSuffix, found.selectorJson, 1, 0, sha])];
      }
      if (statementId === 'reading-notes-list') {
        return [...sources.values()].map(found => makeRow([found.blockId, found.pageId, found.noteType, found.color, found.anchorId, found.paperId, found.paperTitle, found.attachmentId, found.sha256, found.pageIndex, found.pageLabel, found.rectsJson, found.quoteExact, found.quotePrefix, found.quoteSuffix, found.selectorJson, 1, 0, sha]));
      }
      return [];
    },
    async write(statementId, params = []) {
      if (statementId === 'reading-notes-source-insert') {
        const t = (i: number) => (params[i]?.kind === 'text' ? params[i]!.value : '');
        const ot = (i: number) => (params[i]?.kind === 'text' ? params[i]!.value : null);
        const n = (i: number) => (params[i]?.kind === 'integer' ? Number(params[i]!.value) : 0);
        sources.set(t(0), {blockId: t(0), pageId: t(1), noteType: t(2), color: t(3), anchorId: ot(4) ?? '', paperId: t(5), paperTitle: t(6), attachmentId: t(7), sha256: t(9), pageIndex: n(10), pageLabel: ot(11), rectsJson: t(12), quoteExact: t(13), quotePrefix: t(14), quoteSuffix: t(15), selectorJson: ot(16)});
        return 1n;
      }
      if (statementId === 'reading-notes-update-anchor-position') return 1n;
      if (statementId === 'reading-notes-update-source-position') {
        const pageId = params[0]?.kind === 'text' ? params[0].value : '';
        const found = [...sources.values()].find(s => s.pageId === pageId);
        if (found) {
          found.rectsJson = params[1]?.kind === 'text' ? params[1].value : found.rectsJson;
          found.selectorJson = params[2]?.kind === 'text' ? params[2].value : null;
        }
        return 1n;
      }
      if (statementId === 'reading-notes-update-color') {
        const pageId = params[0]?.kind === 'text' ? params[0].value : '';
        const found = [...sources.values()].find(s => s.pageId === pageId);
        if (found && params[1]?.kind === 'text') found.color = params[1].value;
        return 1n;
      }
      return 1n;
    },
    async callParticipant(participant, action, p) {
      assert.equal(participant, 'core.notes');
      const rec = p as Record<string, unknown>;
      if (action === 'createPageWithBody') {
        const id = `page-${pages.size + 1}`;
        pages.set(id, {id, title: String(rec.title), status: 'active', isFavorite: false, revision: 0, projectIds: [], tagIds: [], createdAt: '2026', updatedAt: '2026', trashedAt: null, body: String(rec.body ?? '')});
        return {id};
      }
      if (action === 'getPageWithBody') return (pages.get(String(rec.id)) ?? null) as unknown as JsonValue;
      if (action === 'updatePage') {
        const page = pages.get(String(rec.pageId))!;
        page.revision += 1;
        if (typeof rec.isFavorite === 'boolean') page.isFavorite = rec.isFavorite;
        return {id: page.id, revision: page.revision};
      }
      if (action === 'setPageStatus') {
        const page = pages.get(String(rec.id))!;
        page.status = String(rec.status);
        page.revision += 1;
        return {id: page.id, status: page.status, revision: page.revision};
      }
      if (action === 'filterPages') {
        const ids = rec.pageIds as string[];
        const status = String(rec.status);
        return {matches: ids.filter(id => pages.get(id)?.status === status).map(pageId => ({pageId, bodyMatches: true}))};
      }
      throw new Error(`unexpected participant action ${action}`);
    },
  });

  const rect = {x: 0.2, y: 0.3, width: 0.1, height: 0.05};
  const created = await handlers.create_runtime_reading_note!(makeContext({
    draft: {itemId: 'paper-1', attachmentId: 'att-1', noteType: 'annotation', body: 'Sticky note', pageIndex: 2, pageLabel: 'iii', rects: [rect], quoteExact: '', selector: {schemaVersion: 2, attachmentSha256: sha, segments: [{pageIndex: 2, rects: [rect], exactText: ''}]}},
  })) as Record<string, unknown>;
  assert.equal(created.body, 'Sticky note');
  assert.equal(created.noteType, 'annotation');
  assert.equal((created.source as Record<string, unknown>).state, 'exact');

  const updated = await handlers.update_runtime_reading_note!(makeContext({
    request: {id: created.id as string, expectedRevision: 0, color: '#123456', position: {x: 0.5, y: 0.6, width: 0.05, height: 0.05}},
  })) as Record<string, unknown>;
  assert.equal(updated.color, '#123456');
  assert.equal(updated.revision, 1);
  assert.equal(((updated.source as Record<string, unknown>).rects as {x: number}[])[0]!.x, 0.5);

  const listed = await handlers.list_runtime_reading_notes!(makeContext({query: {paperId: 'paper-1', status: 'active'}})) as unknown[];
  assert.equal(listed.length, 1);

  const trashed = await handlers.set_runtime_reading_note_status!(makeContext({
    request: {id: created.id as string, status: 'trashed', expectedRevision: 1},
  })) as Record<string, unknown>;
  assert.equal(trashed.status, 'trashed');
  assert.equal(trashed.revision, 2);
});
