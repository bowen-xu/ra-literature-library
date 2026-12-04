import assert from 'node:assert/strict';
import test from 'node:test';
import {MAX_EXPORT_RECORDS, prepareResearchExport, RESEARCH_EXPORT_DATASET_NAMES} from './research-export.mts';

const snapshot = () => ({applicationVersion: '0.7.6', exportedAt: '2026-11-13T00:00:00.000Z', datasets: RESEARCH_EXPORT_DATASET_NAMES.map(name => ({name, records: []}))});
test('preserves export manifest scope counts and reading markdown', () => {
  const source = snapshot();
  const rows = new Map(source.datasets.map(dataset => [dataset.name, dataset.records as unknown[]]));
  rows.get('claims')!.push({id: 'claim', statement: ' Claim Ω '}); rows.get('notePages')!.push({id: 'page', title: 'Reading document'}); rows.get('notePageBlocks')!.push({pageId: 'page', plainText: 'Reading note Ω'}); rows.get('readingNoteSources')!.push({pageId: 'page'}); rows.get('sourceAnchors')!.push({id: 'anchor', quoteExact: 'Quote Ω'});
  const result = prepareResearchExport({...source, datasets: source.datasets.map(dataset => ({...dataset, records: rows.get(dataset.name)! as never}))}); assert.equal('manifestJson' in result, true); if (!('manifestJson' in result)) return;
  const manifest = JSON.parse(result.manifestJson) as Record<string, unknown>; assert.equal(manifest.schemaVersion, 1); assert.equal(manifest.objectCount, 2); assert.equal(manifest.sourceCount, 1); assert.equal(manifest.recordCount, 5); assert.match(result.markdown, /Reading note Ω/u); assert.equal(result.objectCount, 2n);
});
test('rejects invalid dataset scope and record budgets', () => {const source = snapshot(); const invalid = prepareResearchExport({...source, datasets: [{...source.datasets[0]!, name: 'providerSettings'}, ...source.datasets.slice(1)]}); assert.deepEqual(invalid, {kind: 'invalidSnapshot'}); const large = prepareResearchExport({...source, datasets: source.datasets.map((dataset, index) => index === 0 ? {...dataset, records: Array.from({length: MAX_EXPORT_RECORDS + 1}, () => null)} : dataset)}); assert.deepEqual(large, {kind: 'tooLarge'});});
test('writes the original serde_json pretty manifest: a stored integer exactly, a stored real as a real', () => {
  const source = snapshot();
  const paper = {id: 'paper', issuedYear: 2020n, position: 9007199254740993n, confidence: 2, rawBibtex: null};
  const result = prepareResearchExport({...source, datasets: source.datasets.map(dataset => ({name: dataset.name, records: dataset.name === 'papers' ? [paper as never] : []}))});
  assert.equal('manifestJson' in result, true); if (!('manifestJson' in result)) return;
  assert.ok(result.manifestJson.startsWith('{\n  "schemaVersion": 1,\n  "applicationVersion": "0.7.6",\n  "exportedAt": "2026-11-13T00:00:00.000Z",\n  "scope": "all_research_knowledge",\n  "containsAiCandidateHistory": true,\n  "objectCount": 0,\n  "sourceCount": 0,\n  "recordCount": 1,\n  "datasets": [\n'), result.manifestJson.slice(0, 260));
  assert.ok(result.manifestJson.includes('{\n      "name": "papers",\n      "records": [\n        {\n          "id": "paper",\n          "issuedYear": 2020,\n          "position": 9007199254740993,\n          "confidence": 2.0,\n          "rawBibtex": null\n        }\n      ]\n    }'), result.manifestJson.slice(result.manifestJson.indexOf('"papers"') - 12, result.manifestJson.indexOf('"papers"') + 220));
  assert.ok(result.manifestJson.endsWith('\n  ]\n}'));
  // A text that is not well-formed Unicode is the original serialization refusal.
  const broken = prepareResearchExport({...source, datasets: source.datasets.map(dataset => ({name: dataset.name, records: dataset.name === 'papers' ? [{id: '\ud800'} as never] : []}))});
  assert.equal('kind' in broken && broken.kind === 'serialization', true);
});
