import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {imageIdentity, imageSet, projectPaperContextSnapshot, snapshotReady, type SnapshotProjectionInput} from './paper-context-snapshot.mts';
import {canonicalSnapshotJson, digestSnapshot, preview} from './paper-context-preview.mts';

const input = (): SnapshotProjectionInput => ({paperId: 'paper', attachmentStatuses: [{attachmentId: 'attachment', displayName: 'Paper.pdf', contentSha256: 'a'.repeat(64), parseRunId: 'parse', parseStatus: 'available'}], contextItems: [{id: 'item', attachmentId: 'attachment', contentSha256: 'a'.repeat(64), parseRunId: 'parse', rawRef: 'raw', kind: 'picture', label: null, pageIndex: 0, regions: [], charspan: null, sourceTextHash: null, text: null}], imageHashes: {item: 'b'.repeat(64)}});

test('paper context snapshot projects available Docling attachments and stable item order', () => {
  const result = projectPaperContextSnapshot(input()); assert.equal(typeof result, 'object'); if (typeof result === 'object') {assert.equal(result.contextSchemaVersion, 1); assert.equal(result.attachments[0]?.ordinal, 0); assert.equal(result.items[0]?.imageContentSha256, 'b'.repeat(64)); assert.equal(result.snapshotId, `paper-context-${result.contextHash}`);}
  assert.equal(snapshotReady(input().attachmentStatuses), true);
  assert.equal(snapshotReady([{...input().attachmentStatuses[0]!, parseStatus: 'pending'}]), false);
});

test('snapshot projection matches the original canonical bytes after persistence', () => {
  const item = {id: 'P1-T1', paperId: '论文', attachmentId: 'a', contentSha256: 'sha', parseRunId: 'run', rawRef: '#/texts/0', kind: 'text', label: null, pageIndex: 0, regions: [{pageIndex: 0, rect: {x: 0.014283342571969617, y: 0.2, width: 0.8, height: 0.1}}], charspan: [0, 3] as const, sourceTextHash: null, text: '汉字 α', tableJson: {some: {z: '汉', a: 1n}}};
  const projected = projectPaperContextSnapshot({paperId: '论文', attachmentStatuses: [{attachmentId: 'a', displayName: 'PDF display name', contentSha256: 'sha', parseRunId: 'run', parseStatus: 'available'}], contextItems: [item], imageHashes: {'P1-T1': 'image'}});
  assert.equal(typeof projected, 'object');
  if (typeof projected !== 'object') return;
  assert.equal(Object.hasOwn(projected.items[0]!, 'paperId'), false);
  const snapshot = {contextSchemaVersion: projected.contextSchemaVersion, paperId: '论文', attachments: projected.attachments, items: projected.items};
  assert.equal(canonicalSnapshotJson(snapshot), '{"contextSchemaVersion":1,"paperId":"论文","attachments":[{"attachmentId":"a","contentSha256":"sha","parseRunId":"run","ordinal":0}],"items":[{"id":"P1-T1","attachmentId":"a","contentSha256":"sha","parseRunId":"run","rawRef":"#/texts/0","kind":"text","label":null,"pageIndex":0,"regions":[{"pageIndex":0,"rect":{"x":0.014283342572,"y":0.2,"width":0.8,"height":0.1}}],"charspan":[0,3],"sourceTextHash":null,"text":"汉字 α","tableJson":{"a":1,"z":"汉"},"imageContentSha256":"image"}]}');
  assert.equal(projected.contextHash, '1384364ef3d51ddfc43d6eb10ab9a0c13923a648a4ed632badb74525c5b6bd92');
  assert.equal(digestSnapshot(structuredClone(snapshot)), projected.contextHash);
});

test('snapshot digest retains exact integers, field order and JSON number kinds', () => {
  const base = input();
  const projection = projectPaperContextSnapshot({...base, contextItems: [{...base.contextItems[0]!, tableJson: {some: {z: 9007199254740993n, a: 1.0}}}]});
  assert.equal(typeof projection, 'object');
  if (typeof projection !== 'object') return;
  const snapshot = {contextSchemaVersion: 1n, paperId: 'paper', attachments: [{ordinal: 0n, parseRunId: 'parse', contentSha256: 'a'.repeat(64), attachmentId: 'attachment'}], items: projection.items};
  const encoded = canonicalSnapshotJson(snapshot);
  assert.ok(encoded.includes('"tableJson":{"a":1.0,"z":9007199254740993}'));
  assert.equal(digestSnapshot(snapshot), projection.contextHash);
});

test('the old projected hash without its persisted input field remains unverified', () => {
  const base = input();
  const item = {...base.contextItems[0]!, paperId: 'paper', imageContentSha256: base.imageHashes.item!};
  const attachment = {attachmentId: 'attachment', contentSha256: 'a'.repeat(64), parseRunId: 'parse', ordinal: 0};
  const oldHash = createHash('sha256').update(JSON.stringify({contextSchemaVersion: 1, paperId: 'paper', attachments: [attachment], items: [item]})).digest('hex');
  const {paperId: _paperId, ...stored} = item;
  const snapshot = {contextSchemaVersion: 1, paperId: 'paper', attachments: [attachment], items: [stored]};
  assert.notEqual(digestSnapshot(snapshot), oldHash);
  assert.equal(preview({paperId: 'paper', snapshotId: `paper-context-${oldHash}`, expectedContextHash: oldHash}, snapshot), 'corrupt');
});

test('snapshot projection sorts item identities by Unicode scalar order', () => {
  const base = input();
  const projected = projectPaperContextSnapshot({...base, contextItems: ['a', 'Z', 'P2', 'P10', '\u{10000}', ''].map(id => ({...base.contextItems[0]!, id}))});
  assert.equal(typeof projected, 'object');
  if (typeof projected === 'object') assert.deepEqual(projected.items.map(item => item.id), ['P10', 'P2', 'Z', 'a', '', '\u{10000}']);
});

test('paper context snapshot preserves screenshot identity and set rules', () => {
  assert.equal(imageIdentity('item', ['item']), '图片截图包含重复结构化块 ID'); assert.equal(imageIdentity('item', []), null);
  assert.equal(imageSet(['a'], ['b']), '缺少结构化图片块 a 的截图'); assert.equal(imageSet(['a'], ['a']), null); assert.equal(imageSet(['a'], []), '图片截图数量与 Docling picture 结构块不一致');
});
