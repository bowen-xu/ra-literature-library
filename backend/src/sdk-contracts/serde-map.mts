/** Keep original BTreeMap ordering at the token boundary without changing DTOs. */
import {objectToTokens} from 'cborg';
import type {TypeEncoder} from 'cborg';
import {compareUnicode} from '@research-assistant/workbench-backend-sdk/rust-values';

const stringMaps = new WeakSet<object>();

export function retainStringMap<T extends object>(value: T): T {
  stringMaps.add(value);
  return value;
}

export const encodeStringMap: TypeEncoder = (value: unknown, _type, options, refStack) => {
  if (value === null || typeof value !== 'object' || !stringMaps.has(value)) return null;
  const entries = Object.entries(value).sort(([left], [right]) => compareUnicode(left, right));
  return objectToTokens(new Map(entries), options, refStack);
};
