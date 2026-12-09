import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {cleanDoiValue, prepareDoiField} from './plugin-backend-catalog.mts';
import {createLiteratureBrowserCaptureHandlers} from './plugin-backend-browser-capture.mts';

const textVal = (value: string): DataValue => ({kind: 'text', value});
const intVal = (value: bigint): DataValue => ({kind: 'integer', value});

test('DOI cleaning and normalization preserve original extraction, URL decoding, wrapper and whitespace rules', () => {
  assert.equal(cleanDoiValue('10.1088/1748-9326/11/4/048002'), '10.1088/1748-9326/11/4/048002');
  assert.equal(cleanDoiValue('10/aabbe'), '10/aabbe');
  assert.equal(cleanDoiValue('Foo bar 10.1088/1748-9326/11/4/048002. Foo bar'), '10.1088/1748-9326/11/4/048002');
  const expected = '10.1002/1096-9128(200005)12:6<375::AID-CPE480>3.0.CO;2-M';
  assert.equal(cleanDoiValue('HTTPS://DOI.ORG/10.1002/1096-9128(200005)12:6%3C375::AID-CPE480%3E3.0.CO;2-M'), expected);
  assert.equal(cleanDoiValue('Foo 10.1002/1096-9128(200005)12:6%3C375::AID-CPE480%3E3.0.CO;2-M. Bar'), expected);
  const doi = '10.1088/1748-9326/11/4/048002';
  assert.equal(cleanDoiValue(`Foo (${doi}) bar`), doi);
  assert.equal(cleanDoiValue(`Foo [${doi}] bar`), doi);
  assert.equal(cleanDoiValue('10.1000/example(with-parentheses)'), '10.1000/example(with-parentheses)');
  assert.equal(cleanDoiValue('10.1007/978-3-032-33195-3_ 30'), '10.1007/978-3-032-33195-3_30');
  assert.equal(cleanDoiValue('DOI: 10.1007/978-3-032-33195-3_\n30'), '10.1007/978-3-032-33195-3_30');
  assert.equal(cleanDoiValue('https://doi.org/10.1007/978-3-032-33195-3_\u00a030'), '10.1007/978-3-032-33195-3_30');
  assert.equal(cleanDoiValue('See 10.1007/978-3-032-33195-3_30 for details'), '10.1007/978-3-032-33195-3_30');
  assert.equal(cleanDoiValue('not a DOI'), null);
  assert.equal(prepareDoiField('HTTPS://DOI.ORG/10.1000/Example').normalized, '10.1000/example');
});

function createCaptureHarness() {
  const sessions = new Map<string, {sha: string; receipt: string}>();
  const items = new Map<string, {itemId: string; rawJson: string}>();
  const attachments = new Map<string, {sha: string; receipt: string}>();
  const attachedHashes = new Set<string>();
  const stagedCommits: Array<{stagingToken: string; mimeType: string}> = [];

  const handler = createLiteratureBrowserCaptureHandlers().handle_browser_capture!;

  async function call(payload: JsonValue): Promise<JsonValue> {
    const context: OperationContext = {
      operation: 'handle_browser_capture',
      access: 'write',
      payload,
      async notifyDelete() { return 0n; },
      async read(statementId, params = []) {
        const s = (i: number) => (params[i]?.kind === 'text' ? params[i].value : '');
        switch (statementId) {
          case 'browser-capture-session-receipt': {
            const entry = sessions.get(`${s(0)}:${s(1)}`);
            return entry ? [[textVal(entry.sha), textVal(entry.receipt)]] : [];
          }
          case 'browser-capture-status-receipt': {
            const entry = sessions.get(`${s(0)}:${s(1)}`);
            return entry ? [[textVal(entry.receipt)]] : [];
          }
          case 'browser-capture-status-attachments': {
            const prefix = `${s(0)}:${s(1)}:`;
            return [...attachments.entries()].filter(([k]) => k.startsWith(prefix)).map(([, v]) => [textVal(v.receipt)]);
          }
          case 'browser-capture-active-parent': {
            const entry = items.get(`${s(0)}:${s(1)}:${s(2)}`);
            return entry ? [[textVal(entry.itemId)]] : [];
          }
          case 'browser-capture-attachment-receipt': {
            const entry = attachments.get(`${s(0)}:${s(1)}:${s(2)}`);
            return entry ? [[textVal(entry.sha), textVal(entry.receipt)]] : [];
          }
          case 'attachment-same-item-hash':
            return [[intVal(attachedHashes.has(`${s(0)}:${s(1)}`) ? 1n : 0n)]];
          case 'attachment-other-items':
          case 'catalog-save-duplicate-doi-ids':
          case 'catalog-save-duplicate-title-ids':
            return [];
          default:
            throw new Error(`unexpected read: ${statementId}`);
        }
      },
      async write(statementId, params = []) {
        const s = (i: number) => (params[i]?.kind === 'text' ? params[i].value : '');
        switch (statementId) {
          case 'browser-capture-session-insert':
            sessions.set(`${s(0)}:${s(1)}`, {sha: s(3), receipt: '{}'});
            return 1n;
          case 'browser-capture-session-finish': {
            const entry = sessions.get(`${s(0)}:${s(1)}`);
            if (entry) entry.receipt = s(2);
            return 1n;
          }
          case 'browser-capture-item-insert':
            items.set(`${s(0)}:${s(1)}:${s(2)}`, {itemId: s(3), rawJson: s(5)});
            return 1n;
          case 'browser-capture-attachment-insert':
            attachments.set(`${s(0)}:${s(1)}:${s(2)}`, {sha: s(5), receipt: s(8)});
            return 1n;
          case 'attachment-insert':
            attachedHashes.add(`${s(1)}:${s(2)}`);
            return 1n;
          default:
            return 1n;
        }
      },
      async callParticipant(participant, action, participantPayload) {
        if (participant === 'core.content-objects' && action === 'commitStagedPayload') {
          const rec = participantPayload as {stagingToken: string; mimeType: string};
          stagedCommits.push(rec);
          return {sha256: 'a'.repeat(64), mimeType: rec.mimeType, byteSize: 128};
        }
        return {};
      },
    };
    return handler(context);
  }

  return {call, sessions, items, attachments, stagedCommits};
}

test('handle_browser_capture persists items, replays idempotently, rejects conflicts, and commits staged PDFs', async () => {
  const harness = createCaptureHarness();
  const payloadJson = JSON.stringify({
    sessionID: 'capture-1',
    uri: 'https://example.org/paper',
    items: [
      {id: 'parent', itemType: 'journalArticle', title: 'Ω Captured Paper', DOI: 'HTTPS://DOI.ORG/10.1000/Test', ISBN: '978-1 234'},
      {id: 17, itemType: 'future-type', title: 'Second Paper'},
    ],
  });

  const saved = await harness.call({route: 'saveItems', scope: 'receiver', payloadJson, sessionId: null, metadataJson: null, binary: null}) as Record<string, unknown>;
  assert.equal(saved.sessionID, 'capture-1');
  const savedItems = saved.items as Array<Record<string, unknown>>;
  assert.equal(savedItems.length, 2);
  assert.equal(savedItems[0]!.title, 'Ω Captured Paper');
  assert.equal(savedItems[1]!.itemType, 'document');
  assert.equal((savedItems[1]!.warnings as Array<Record<string, unknown>>)[0]!.originalItemType, 'future-type');

  // Idempotent replay returns exact same receipt
  const replayed = await harness.call({route: 'saveItems', scope: 'receiver', payloadJson, sessionId: null, metadataJson: null, binary: null});
  assert.deepEqual(replayed, saved);

  // Different content with same sessionID rejects with capture_conflict
  await assert.rejects(
    harness.call({route: 'saveItems', scope: 'receiver', payloadJson: JSON.stringify({sessionID: 'capture-1', items: [{id: 'parent', itemType: 'document', title: 'Changed'}]}), sessionId: null, metadataJson: null, binary: null}),
    (err: unknown) => err instanceof BackendFailure && err.code === 'capture_conflict',
  );

  // Attachment commit uses staged payload token and replays without re-committing
  const attachMeta = JSON.stringify({id: 'pdf-1', parentItemID: 'parent', title: 'paper.pdf', contentType: 'application/pdf', url: 'https://example.org/paper.pdf'});
  const binary = {byteSize: 128, startsWithPdf: true, sha256: 'a'.repeat(64), stagingToken: 'tok-1'};
  const attached = await harness.call({route: 'saveAttachment', scope: 'receiver', payloadJson: null, sessionId: 'capture-1', metadataJson: attachMeta, binary}) as Record<string, unknown>;
  assert.equal(attached.itemID, savedItems[0]!.itemID);
  assert.equal(attached.contentSha256, 'a'.repeat(64));
  assert.equal(harness.stagedCommits.length, 1);

  const attachedReplay = await harness.call({route: 'saveAttachment', scope: 'receiver', payloadJson: null, sessionId: 'capture-1', metadataJson: attachMeta, binary});
  assert.deepEqual(attachedReplay, attached);
  assert.equal(harness.stagedCommits.length, 1);

  // Missing parent rejects with not_found
  await assert.rejects(
    harness.call({
      route: 'saveAttachment', scope: 'receiver', payloadJson: null, sessionId: 'capture-1',
      metadataJson: JSON.stringify({id: 'pdf-2', parentItemID: 'missing', title: 'x.pdf', contentType: 'application/pdf'}),
      binary: {...binary, stagingToken: 'tok-2'},
    }),
    (err: unknown) => err instanceof BackendFailure && err.code === 'not_found',
  );

  // Session status, controls, standalone, and unsupported routes
  const status = await harness.call({route: 'sessionStatus', scope: 'receiver', payloadJson: JSON.stringify({sessionID: 'capture-1'}), sessionId: null, metadataJson: null, binary: null}) as Record<string, unknown>;
  assert.deepEqual(status.receipt, saved);
  assert.deepEqual(status.attachments, [attached]);

  assert.deepEqual(
    await harness.call({route: 'updateSession', scope: 'receiver', payloadJson: JSON.stringify({sessionID: 'capture-1', target: 'L1'}), sessionId: null, metadataJson: null, binary: null}),
    {sessionID: 'capture-1'},
  );
  await assert.rejects(
    harness.call({route: 'updateSession', scope: 'receiver', payloadJson: JSON.stringify({sessionID: 'capture-1', target: 'C1'}), sessionId: null, metadataJson: null, binary: null}),
    (err: unknown) => err instanceof BackendFailure && err.code === 'unsupported',
  );
  assert.equal(
    await harness.call({route: 'getRecognizedItem', scope: 'receiver', payloadJson: JSON.stringify({sessionID: 'capture-1'}), sessionId: null, metadataJson: null, binary: null}),
    null,
  );
  assert.equal(
    ((await harness.call({route: 'getSelectedCollection', scope: 'receiver', payloadJson: null, sessionId: null, metadataJson: null, binary: null})) as Record<string, unknown>).id,
    'L1',
  );

  const standalone = await harness.call({
    route: 'saveStandaloneAttachment', scope: 'receiver', payloadJson: null, sessionId: 'standalone-1',
    metadataJson: JSON.stringify({title: 'direct.pdf', contentType: 'application/pdf', url: 'https://example.org/direct.pdf'}),
    binary: {...binary, stagingToken: 'tok-3'},
  }) as Record<string, unknown>;
  assert.equal(standalone.canRecognize, false);
  assert.equal(standalone.metadataPending, true);
  assert.equal(harness.stagedCommits.length, 2);
});
