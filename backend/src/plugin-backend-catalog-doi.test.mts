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
