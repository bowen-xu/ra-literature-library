import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cleanDoiValue, prepareDoiField} from './plugin-backend-catalog.mts';

test('URL DOI decoding preserves malformed escapes while decoding valid ones', () => {
  const cases: readonly (readonly [string, string | null])[] = [
    ['https://doi.org/10.1000%2Fx%ZZ', '10.1000/x%ZZ'],
    ['http://doi.org/10.1000%2Fa%2', '10.1000/a%2'],
    ['https://doi.org/10.1000%2F%E2%82%AC%ZZ', '10.1000/€%ZZ'],
    ['https://doi.org/10.1000%2Fa%252Fb%ZZ', '10.1000/a%2Fb%ZZ'],
    ['https://doi.org/10.1000%2Fx%FF%ZZ', null],
    ['https://doi.org/10.1000/keep%2F%FF%ZZ', '10.1000/keep%2F%FF%ZZ'],
    ['doi:10.1000/a%2F%ZZ', '10.1000/a%2F%ZZ'],
  ];
  for (const [input, expected] of cases) assert.equal(cleanDoiValue(input), expected, input);
  assert.deepEqual(prepareDoiField('https://doi.org/10.1000%2Fx%ZZ'), {display:'10.1000/x%ZZ',normalized:'10.1000/x%zz'});
});

test('DOI whitespace and URL detection follow the original UTF-8 rules', () => {
  const cases: readonly (readonly [string, string | null])[] = [
    ['10.1000/abc', '10.1000/abc'],
    [' DOI: 10.1000/abc ', '10.1000/abc'],
    ['HTTPS://doi.org/10.1000%2Fabc', '10.1000/abc'],
    ['\u0085https://doi.org/10.1000%2Fabc\u0085', '10.1000/abc'],
    ['\uFEFFhttps://doi.org/10.1000%2Fabc', null],
    ['https://é.example/10.1000%2Fabc', null],
    ['http://é.example/10.1000%2Fabc', null],
    ['https://aé.example/10.1000%2Fabc', '10.1000/abc'],
    ['https://doi.org/10.1000%2Fx%ZZ', '10.1000/x%ZZ'],
  ];
  for (const [input, expected] of cases) assert.equal(cleanDoiValue(input), expected, JSON.stringify(input));
});

test('unrecognized DOI fallback follows the original Rust whitespace rule', () => {
  const cases: readonly (readonly [string, string])[] = [
    ['\u0085INVALID DOI\u0085', 'INVALID DOI'],
    ['\uFEFFINVALID DOI\uFEFF', '\uFEFFINVALID DOI\uFEFF'],
    ['\u0085\uFEFFINVALID DOI\uFEFF\u0085', '\uFEFFINVALID DOI\uFEFF'],
    ['\uFEFF\u0085INVALID DOI\u0085\uFEFF', '\uFEFF\u0085INVALID DOI\u0085\uFEFF'],
    ['\u00a0INVALID DOI\u00a0', 'INVALID DOI'],
    [' \t  ', ''],
  ];
  for (const [input, display] of cases) {
    assert.deepEqual(prepareDoiField(input), {display, normalized: display.toLowerCase()}, JSON.stringify(input));
  }
});
