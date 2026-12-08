import {expect, it, vi} from 'vitest';
import type {PluginTransport} from '@research-assistant/workbench-sdk/transport';
import {createRuntimeLiteraturePort} from './literatureRuntime';
import {literatureLibraryManifest, literatureLibraryPackageManifest} from '../public/manifest';

const preview = {id: 'candidate', importJobId: 'job', itemId: null, sourceKind: 'doi.org:csl-json', sourceReference: '10.1000/example', draft: {}, diffs: []};
function fixture(packageKey: string | undefined = 'a'.repeat(64)) {
  const release = vi.fn(), settle = vi.fn(async () => ({kind: 'done'})), request = vi.fn(async () => preview);
  const startBackground = vi.fn(async () => ({workId: 'attempt'})), waitBackground = vi.fn(async () => preview);
  const transport = {packageKey, request, startBackground, waitBackground, isActive: () => true,
    onClose: () => () => {}, prepareSettlement: () => ({release, settle})} as unknown as PluginTransport;
  return {port: createRuntimeLiteraturePort(transport), startBackground, waitBackground, request, release, settle};
}
it('a packaged DOI uses the owned background attempt and preserves its cleanup settlement', async () => {
  const f = fixture();
  await expect(f.port.literature.previewDoi('10.1000/example')).resolves.toEqual(preview);
  expect(f.startBackground).toHaveBeenCalledExactlyOnceWith({capability: 'literature.doi-preview', name: 'doi_preview',
    requestId: expect.any(String), input: {doi: '10.1000/example'}});
  expect(f.waitBackground).toHaveBeenCalledExactlyOnceWith({capability: 'literature.doi-preview', name: 'doi_preview', workId: 'attempt'});
  expect(f.request).not.toHaveBeenCalled();
  await f.port.literature.rejectMetadataCandidate(preview.id);
  expect(f.settle).toHaveBeenCalledExactlyOnceWith({request: {kind: 'reject', candidateId: preview.id}});
});
it('committed failure identities survive the frontend error boundary', async () => {
  const f = fixture();
  f.waitBackground.mockRejectedValueOnce({code: 'connector_error', message: 'Synthetic DOI failure', jobId: 'job', resultId: 'result',
    importJobs: {headerCommitted: true, completedResultUpdates: 1, outcome: 'returned', phase: 'lookup-failure-recorded'}});
  await expect(f.port.literature.previewDoi('10.1000/example')).rejects.toMatchObject({code: 'connector_error', jobId: 'job', resultId: 'result',
    importJobs: {headerCommitted: true, completedResultUpdates: 1}});
  expect(f.release).toHaveBeenCalledOnce(); expect(f.request).not.toHaveBeenCalled();
});
it('Preview without a package identity keeps its explicit original adapter even if methods exist', async () => {
  const f = fixture(undefined);
  // A default parameter would select a package, so explicitly clear this host's identity.
  const noPackage = {packageKey: undefined, request: f.request, startBackground: f.startBackground, waitBackground: f.waitBackground,
    isActive: () => true, onClose: () => () => {}, prepareSettlement: () => ({release: f.release, settle: f.settle})} as unknown as PluginTransport;
  await expect(createRuntimeLiteraturePort(noPackage).literature.previewDoi('10.1000/example')).resolves.toEqual(preview);
  expect(f.startBackground).not.toHaveBeenCalled(); expect(f.waitBackground).not.toHaveBeenCalled();
  expect(f.request).toHaveBeenCalledWith(expect.objectContaining({operation: 'preview_runtime_doi_metadata'}));
});
it('only the packaged declaration requires the new host capability', () => {
  expect(literatureLibraryPackageManifest.consumes.required).toContainEqual({id: 'core.plugin-background-work', version: 1, provider: 'core'});
  expect(literatureLibraryManifest.consumes.required.some(item => item.id === 'core.plugin-background-work')).toBe(false);
});
