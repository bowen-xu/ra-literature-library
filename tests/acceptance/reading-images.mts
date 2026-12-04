// A reading submission over a snapshot that has a picture, prepared by the built
// literature package's own backend (plan 5.18, third step). The package states the
// picture by the hash of its image; Core reads the image from the content store,
// verifies it and keeps it in the submission's manifest. The manifest and the
// submission are read by their original bytes across a restart. A picture whose image
// is no longer in the store refuses the preparation before anything is written: no
// scope, no submission, no receipt. This is additional coverage of the preparation
// that moved into the package; the paired restart record of the third step is
// `reading-session-recovery.mts`. Real preparation, store and package; a synthetic
// model; synthetic data under `/tmp`. No provider is called.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {rm, unlink} from 'node:fs/promises';
import {join} from 'node:path';
import * as submission from '../../../../ra-workbench/services/core/src/agent/reading-submission.mts';
import {createProfile, type Profile} from './literature-backend-harness.mts';
import {PICTURE, PICTURE_SHA, openReading, requestOf, seed, type Item, type ReadingRuntime} from './reading-harness.mts';

let runtime: ReadingRuntime | undefined, profile: Profile | undefined;
try {
  profile = await createProfile();
  runtime = await openReading(profile);
  const item = await seed(runtime, {picture: true});

  /** What the application stored for the conversation: the image manifest, the submission, the scope, the receipt of the preparation. */
  const stored = async (item: Item) => {
    const guard = await runtime!.store.connection();
    try {
      const db = guard.raw;
      return {
        images: await db.all('select source_id,content_sha256,media_type,byte_size,ordinal from agent_submission_images where conversation_id=?1 order by ordinal', item.conversation),
        submissions: await db.all('select request_id,context_snapshot_id from agent_submissions where conversation_id=?1', item.conversation),
        scopes: await db.all('select request_id from agent_paper_submission_scopes where conversation_id=?1', item.conversation),
        receipts: await db.all("select request_id from plugin_operation_receipts where plugin_id='literature_library' and request_id in (select request_id from agent_submissions where conversation_id=?1)", item.conversation),
      };
    } finally {await guard.close();}
  };

  // 1. The text item is the submission's context; the picture is its image.
  const record = await runtime.prepare(item, 'What does the figure show?');
  assert.equal(record.input.context.length, 1, 'the picture is a context item of the submission');
  assert.match(record.input.context[0]!.sourceId, /^paper-source:/u, 'the context item is not a source of the snapshot');
  const prepared = await stored(item);
  assert.equal(prepared.submissions.length, 1, 'the submission was not stored');
  assert.equal(prepared.images.length, 1, 'the submission keeps no image');
  const image = prepared.images[0]!;
  assert.deepEqual([image.content_sha256, image.media_type, image.byte_size, image.ordinal], [PICTURE_SHA, 'image/png', PICTURE.byteLength, 0], 'the image manifest does not keep the picture\'s verified image');
  assert.notEqual(image.source_id, record.input.context[0]!.sourceId, 'the image is the context item');
  assert.equal(prepared.scopes.length, 1, 'the preparation saved no scope');
  assert.equal(prepared.receipts.length, 1, 'the preparation settled no receipt');

  // The application stops here and starts again on the same data.
  await runtime.close();
  runtime = await openReading(profile);
  assert.deepEqual(await stored(item), prepared, 'the submission or its image manifest changed across the restart');
  const receipt = {conversationId: item.conversation, requestId: record.request_id, paperId: item.id, paperContextSnapshotId: item.snapshot};
  assert.deepEqual(await submission.restore(runtime.reading, receipt), record, 'the submission is not read by its original bytes');
  assert.equal((await runtime.status(item, record.request_id, 'What does the figure show?')).kind, 'committed');

  // 2. A picture whose image is missing from the content store refuses the preparation, and nothing is written.
  const missing = await seed(runtime, {picture: true}), requestId = randomUUID(), text = 'And this one?';
  // The image is gone from the store; its object still names it.
  await unlink(join(runtime.store.contentDirectory(), 'ai-reading-images', PICTURE_SHA.slice(0, 2), PICTURE_SHA.slice(2, 4), `${PICTURE_SHA}.png`));
  await assert.rejects(submission.prepare(runtime.reading, runtime.models, requestOf(missing, requestId, text)),
    (cause: unknown) => cause instanceof submission.Error && cause.kind === 'Storage' && cause.detail instanceof submission.StorageFailure
      && cause.detail.code === 'DATA_SQL_UNAVAILABLE' && cause.detail.safeCause === 'submission_images_unavailable',
    'a picture without its image is not refused');
  assert.deepEqual(await stored(missing), {images: [], submissions: [], scopes: [], receipts: []}, 'the refused preparation left something behind');
  assert.equal((await runtime.status(missing, requestId, text)).kind, 'unconfirmed', 'the refused request is reported as settled');

  console.info(JSON.stringify({status: 'passed', realPreparation: true, realStore: true, realPackage: true, pictureInSnapshot: true, imageManifestAcrossRestart: true,
    missingImageRefused: true, nothingWrittenWhenRefused: true, syntheticModel: true, syntheticData: true}));
} finally {
  await runtime?.close();
  if (profile !== undefined) await rm(profile.root, {recursive: true, force: true});
}
