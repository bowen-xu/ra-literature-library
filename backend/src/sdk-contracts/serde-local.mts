/** Runtime port of the original Serde field/enum contracts. */
import type {JsonValue} from '@research-assistant/workbench-backend-sdk/json-wire';
import {encodeJsonValue} from '@research-assistant/workbench-backend-sdk/json-wire';
import {I64_MIN, U64_MAX, toI64, toU64} from '@research-assistant/workbench-backend-sdk/integers';
import {decodeSerdeJson, decodeSerdeJsonStream, readF32, readI64, readJsonNumber, readString, readU32, readU64, serdeObject, type JsonReadPort} from './serde-json.mts';
import {inheritJsonLocation, jsonValueLocation, knownJsonDiagnostic, retainJsonDiagnostic} from './json-diagnostic.mts';
import type {JsonErrorDiagnostic} from './json-diagnostic.mts';
import {retainStringMap} from './serde-map.mts';
export type {JsonOption} from './binary-serde.mts';

export type SerdeResult<T, E> = {readonly Ok: T} | {readonly Err: E};
export interface Field {
  readonly shape: Shape;
  readonly aliases?: readonly string[];
  readonly default?: JsonValue;
  readonly skipNone?: boolean;
  readonly skipEmpty?: boolean;
  /** Original field-specific skip_serializing_if predicate; decode defaults are independent. */
  readonly skipIf?: (value: unknown) => boolean;
  readonly skipSerialize?: boolean;
  readonly required?: boolean;
  readonly flatten?: boolean;
}
export type Shape = {readonly kind: 'string' | 'uuid' | 'bool' | 'i64' | 'u64' | 'usize' | 'i32' | 'u32' | 'u16' | 'u8' | 'f64' | 'f32' | 'json' | 'unit'}
  | {readonly kind: 'validated';readonly shape:Shape;readonly validate:(value:unknown)=>void}
  | {readonly kind:'transform';readonly shape:Shape;readonly decode:(value:unknown)=>unknown;readonly encode:(value:unknown)=>unknown}
  | {readonly kind:'mode';readonly human:Shape;readonly binary:Shape}
  | {readonly kind:'jsonOption';readonly binaryTagged:boolean}
  | {readonly kind:'custom';readonly read:(value:unknown)=>unknown;readonly write:(value:unknown)=>JsonValue}
  | {readonly kind: 'ref'; readonly resolve: () => Shape}
  | {readonly kind: 'option' | 'presentOption' | 'array'; readonly item: Shape}
  | {readonly kind:'stringEnum';readonly shape:Shape}
  | {readonly kind: 'tuple'; readonly items: readonly Shape[]}
  | {readonly kind: 'map'; readonly item: Shape}
  | {readonly kind: 'struct'; readonly fields: Readonly<Record<string, Field>>; readonly denyUnknown: boolean}
  | {readonly kind: 'enum'; readonly variants: readonly Variant[]; readonly tag?: string; readonly content?: string; readonly denyUnknown?: boolean; readonly untagged?: boolean;readonly retainVariant?:boolean;readonly requireContent?:boolean};
export interface Variant {
  readonly name: string;
  readonly aliases?: readonly string[];
  readonly shape: Shape;
  readonly unit?: boolean;
}
export interface Serde<T> {
  readonly shape: Shape;
  decode(bytes: Uint8Array): T;
  /** Optional bounded-source decoder used by streaming payload owners. */
  readonly decodeStream?: (source: JsonReadPort) => T;
  encode(value: T): Uint8Array;
}
export class SerdeError extends Error {
  readonly code = 'InvalidSerdeValue';
  readonly hasLocation: boolean;
  constructor(diagnostic?: JsonErrorDiagnostic) {
    super('invalid serialized contract value'); this.name = 'SerdeError';
    this.hasLocation = diagnostic !== undefined;
    retainJsonDiagnostic(this, diagnostic ?? {category: 'data', line: 0, column: 0});
  }
}

export function defineSerde<T>(shape: Shape): Serde<T> {
  return {shape,
    decode(bytes) {
      try {
        let location: JsonErrorDiagnostic | undefined;
        const value = decodeSerdeJson(bytes, observed => {location = observed;});
        return readShapeAt(shape, value, location) as T;
      } catch (error) {throw error instanceof SerdeError ? error : new SerdeError(knownJsonDiagnostic(error));}
    },
    decodeStream(source) {
      try {
        let location: JsonErrorDiagnostic | undefined;
        const value = decodeSerdeJsonStream(source, observed => {location = observed;});
        return readShapeAt(shape, value, location) as T;
      } catch (error) {throw error instanceof SerdeError ? error : new SerdeError(knownJsonDiagnostic(error));}
    },
    encode(value) {try {return encodeJsonValue(writeShape(shape, value));} catch {throw new SerdeError();}},
  };
}

export function readShape(shape: Shape, value: unknown): unknown {
  return readShapeAt(shape, value, jsonValueLocation(value));
}

function readShapeAt(shape: Shape, value: unknown, location?: JsonErrorDiagnostic): unknown {
  try {return readShapeValue(shape, value);}
  catch (error) {
    if (error instanceof SerdeError && error.hasLocation) throw error;
    const diagnostic = error instanceof SerdeError ? undefined : knownJsonDiagnostic(error);
    throw new SerdeError(diagnostic ?? location);
  }
}

function readShapeValue(shape: Shape, value: unknown): unknown {
  switch (shape.kind) {
    case 'custom':return shape.read(value);
    case 'mode':return readShape(shape.human,value);
    case 'jsonOption':return value===null||value===undefined?null:{some:readDynamicJson(value)};
    case 'presentOption': if(value===null||value===undefined)throw new SerdeError();return readShape(shape.item,value);
    case 'stringEnum':if(typeof value!=='string')throw new SerdeError();return readShape(shape.shape,value);
    case 'transform':return shape.decode(readShape(shape.shape,value));
    case 'validated':{const parsed=readShape(shape.shape,value);shape.validate(parsed);return parsed;}
    case 'ref': return readShape(shape.resolve(), value);
    case 'string': return readString(value);
    case 'uuid':return normalizeUuid(readString(value));
    case 'bool': if (typeof value !== 'boolean') throw new SerdeError(); return value;
    case 'i64': return readI64(value);
    case 'u64': case 'usize': return readU64(value);
    case 'u32': return readU32(value);
    case 'i32': {const n = readI64(value); if (n < -2147483648n || n > 2147483647n) throw new SerdeError(); return Number(n);}
    case 'u16': {const n = readU32(value); if (n > 65535) throw new SerdeError(); return n;}
    case 'u8': {const n = readU32(value); if (n > 255) throw new SerdeError(); return n;}
    case 'f32': return readF32(value);
    case 'f64': return readFloat64(value);
    case 'unit': if (value !== null) throw new SerdeError(); return null;
    case 'json': return readDynamicJson(value);
    case 'option': return value === null || value === undefined ? null : readShape(shape.item, value);
    case 'array': if (!Array.isArray(value)) throw new SerdeError(); return value.map((item, index) => readShapeAt(shape.item, item, jsonValueLocation(value, index)));
    case 'tuple': {
      if (!Array.isArray(value) || value.length !== shape.items.length) throw new SerdeError();
      return shape.items.map((item, index) => readShapeAt(item, value[index], jsonValueLocation(value, index)));
    }
    case 'map': {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new SerdeError();
      return safeObject(Object.entries(value).map(([key, item]) => [key, readShapeAt(shape.item, item, jsonValueLocation(value, key))]));
    }
    case 'struct': return readStruct(shape, value);
    case 'enum': return readEnum(shape, value);
  }
}

function resolvedShape(shape:Shape):Shape {
  if(shape.kind==='ref')return resolvedShape(shape.resolve());
  if(shape.kind==='mode')return resolvedShape(shape.human);
  if(shape.kind==='validated'||shape.kind==='transform')return resolvedShape(shape.shape);
  return shape;
}
function flattenedKeys(shape:Shape):readonly string[] {
  const resolved=resolvedShape(shape);
  if(resolved.kind==='struct')return Object.entries(resolved.fields).flatMap(([key,field])=>field.flatten?flattenedKeys(field.shape):[key,...(field.aliases??[])]);
  if(resolved.kind==='enum')return [...new Set([...(resolved.tag===undefined?[]:[resolved.tag]),...(resolved.content===undefined?[]:[resolved.content]),...resolved.variants.flatMap(variant=>flattenedKeys(variant.shape))])];
  return [];
}
function readStruct(shape: Extract<Shape, {kind: 'struct'}>, value: unknown): object {
  const declared=Object.entries(shape.fields);
  const direct=declared.filter(([,field])=>!field.flatten).flatMap(([key,field])=>[key,...(field.aliases??[])]);
  const keys=declared.flatMap(([key,field])=>field.flatten?flattenedKeys(field.shape):[key,...(field.aliases??[])]);
  // Derived Serde structs accept their original field sequence as well as maps.
  // Flattened structs retain the original map-only boundary.
  let input=value;
  if(Array.isArray(value)&&!declared.some(([,field])=>field.flatten)){
    if(value.length>declared.length)throw new SerdeError();
    const sequence=safeObject(value.map((item,index)=>{const field=declared[index];if(field===undefined)throw new SerdeError();return[field[0],item];}));
    inheritJsonLocation(sequence, value);
    input=sequence;
  }
  const object=serdeObject(input,keys,[]);
  const unknown = shape.denyUnknown ? Object.keys(object).find(key => !keys.includes(key)) : undefined;
  if (unknown !== undefined) throw new SerdeError(jsonValueLocation(object, unknown, true));
  const result:[string,unknown][]=[];
  for(const [key,field] of declared){
    if(field.flatten){const nested=safeObject(Object.entries(object).filter(([name])=>!direct.includes(name)));inheritJsonLocation(nested, object);result.push([key,readShape(field.shape,nested)]);continue;}
    const present=[key,...(field.aliases??[])].filter(name=>Object.hasOwn(object,name));
    if(present.length>1)throw new SerdeError();const name=present[0];
    if(name===undefined){
      if('default' in field)result.push([key,field.default]);
      else if(!field.required&&(field.shape.kind==='option'||field.shape.kind==='jsonOption'))result.push([key,null]);
      else throw new SerdeError();
    }else result.push([key,readShapeAt(field.shape,object[name],jsonValueLocation(value,Array.isArray(value)?declared.findIndex(([fieldKey])=>fieldKey===key):name))]);
  }
  return safeObject(result);
}

function readEnum(shape: Extract<Shape, {kind: 'enum'}>, value: unknown): unknown {
  if (shape.untagged) {
    for (const variant of shape.variants) {
      try {const parsed=readShape(variant.shape,value);return shape.retainVariant?safeObject([[variant.name,parsed]]):parsed;} catch (error) {if (!(error instanceof Error)) throw error;}
    }
    throw new SerdeError();
  }
  if (shape.tag !== undefined) {
    const fields = [shape.tag, ...(shape.content === undefined ? [] : [shape.content])];
    const tagged = serdeObject(value, fields, [shape.tag]);
    const variant = findVariant(shape, tagged[shape.tag]);
    if (shape.content !== undefined) {
      if (shape.denyUnknown && Object.keys(tagged).some((key) => !fields.includes(key))) throw new SerdeError();
      if (variant.unit && !shape.requireContent && !Object.hasOwn(tagged, shape.content)) return safeObject([[shape.tag, variant.name]]);
      if (!Object.hasOwn(tagged, shape.content)) throw new SerdeError();
      const decoded = readShapeAt(variant.shape, tagged[shape.content], jsonValueLocation(value, shape.content));
      return variant.unit ? safeObject([[shape.tag, variant.name]])
        : safeObject([[shape.tag, variant.name], [shape.content, decoded]]);
    }
    if (variant.unit) {if(shape.denyUnknown&&Object.keys(tagged).some(key=>key!==shape.tag))throw new SerdeError();return safeObject([[shape.tag, variant.name]]);}
    const payload=resolvedShape(variant.shape);
    if(payload.kind==='custom'||payload.kind==='transform'||payload.kind==='map'){
      // Serde's internally tagged newtype receives a map with the tag removed;
      // custom deserialization is not restricted to a derived struct shape.
      const input=safeObject(Object.entries(tagged).filter(([key])=>key!==shape.tag));
      inheritJsonLocation(input,value);
      const decoded=readShape(variant.shape,input);
      if(decoded===null||typeof decoded!=='object'||Array.isArray(decoded))throw new SerdeError();
      return safeObject([[shape.tag,variant.name],...Object.entries(decoded).filter(([key])=>key!==shape.tag)]);
    }
    if(payload.kind!=='struct')throw new SerdeError();
    const withTag:Shape={kind:'struct',denyUnknown:payload.denyUnknown,
      fields:{[shape.tag]:{shape:{kind:'string'}},...payload.fields}};
    return {...readShape(withTag, value) as object, [shape.tag]: variant.name};
  }
  if (typeof value === 'string') {
    const variant = findVariant(shape, value);
    if (!variant.unit) throw new SerdeError();
    return variant.name;
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 1) throw new SerdeError();
  const key = Object.keys(value)[0];
  const variant = findVariant(shape, key);
  if (key === undefined) throw new SerdeError();
  const decoded=readShapeAt(variant.shape,(value as Record<string,unknown>)[key],jsonValueLocation(value,key));
  return variant.unit?variant.name:safeObject([[variant.name,decoded]]);
}

function findVariant(shape: Extract<Shape, {kind: 'enum'}>, name: unknown): Variant {
  const found = shape.variants.find((variant) => variant.name === name || variant.aliases?.some((alias) => alias === name));
  if (!found) throw new SerdeError();
  return found;
}

export function writeShape(shape: Shape, value: unknown): JsonValue {
  switch (shape.kind) {
    case 'custom':return shape.write(value);
    case 'mode':return writeShape(shape.human,value);
    case 'jsonOption':return value===null||value===undefined?null:writeDynamicJson((value as {some:JsonValue}).some);
    case 'presentOption':return value===null||value===undefined?null:writeShape(shape.item,value);
    case 'stringEnum':if(typeof value!=='string')throw new SerdeError();return writeShape(shape.shape,value);
    case 'transform':return writeShape(shape.shape,shape.encode(value));
    case 'validated':shape.validate(value);return writeShape(shape.shape,value);
    case 'ref': return writeShape(shape.resolve(), value);
    case 'uuid':return normalizeUuid(readString(value));
    case 'string': return readString(value);
    case 'bool': if (typeof value !== 'boolean') throw new SerdeError(); return value;
    case 'i64': if (!isIntegerInput(value)) throw new SerdeError(); return toI64(value);
    case 'u64': case 'usize': if (!isIntegerInput(value)) throw new SerdeError(); return toU64(value);
    case 'u32': case 'i32': case 'u16': case 'u8': {
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || Object.is(value, -0)) throw new SerdeError();
      const low = shape.kind === 'i32' ? -2147483648 : 0;
      const high = shape.kind === 'i32' ? 2147483647 : shape.kind === 'u8' ? 255 : shape.kind === 'u16' ? 65535 : 4294967295;
      if (value < low || value > high) throw new SerdeError(); return BigInt(value);
    }
    case 'f64': case 'f32': {
      if (typeof value !== 'number') throw new SerdeError();
      const number = shape.kind === 'f32' ? Math.fround(value) : value;
      return Number.isFinite(number) ? number : null;
    }
    case 'unit': if (value !== null) throw new SerdeError(); return null;
    case 'json': return writeDynamicJson(value);
    case 'option': return value === null || value === undefined ? null : writeShape(shape.item, value);
    case 'array': if (!Array.isArray(value)) throw new SerdeError(); return value.map((item) => writeShape(shape.item, item));
    case 'tuple': {
      if (!Array.isArray(value) || value.length !== shape.items.length) throw new SerdeError();
      return shape.items.map((item, index) => writeShape(item, value[index]));
    }
    case 'map': {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new SerdeError();
      return retainStringMap(safeObject(Object.entries(value).sort(([a], [b]) => compareUnicode(a, b))
        .map(([key, item]) => [key, writeShape(shape.item, item)]))) as JsonValue;
    }
    case 'struct': {
      if (value === null || typeof value !== 'object') throw new SerdeError();
      const object = value as Record<string, unknown>;
      const entries: [string, JsonValue][] = [];
      for (const [key, field] of Object.entries(shape.fields)) {
        if (field.skipSerialize || field.skipIf?.(object[key]) || (field.skipNone && (object[key] === null || object[key] === undefined))) continue;
        const encoded=writeShape(field.shape,object[key]);
        if(field.skipEmpty&&((typeof encoded==='string'||Array.isArray(encoded))?encoded.length===0:encoded!==null&&typeof encoded==='object'&&Object.keys(encoded).length===0))continue;
        if(field.flatten){if(encoded===null||typeof encoded!=='object'||Array.isArray(encoded))throw new SerdeError();entries.push(...Object.entries(encoded));}
        else entries.push([key,encoded]);
      }
      return safeObject(entries) as JsonValue;
    }
    case 'enum': return writeEnum(shape, value);
  }
}

function writeEnum(shape: Extract<Shape, {kind: 'enum'}>, value: unknown): JsonValue {
  if(shape.untagged&&shape.retainVariant){if(value===null||typeof value!=='object'||Object.keys(value).length!==1)throw new SerdeError();const [key,item]=Object.entries(value)[0]??[];const variant=findVariant(shape,key);return writeShape(variant.shape,item);}
  if (shape.untagged) {
    for (const variant of shape.variants) {
      try {return writeShape(variant.shape, value);} catch (error) {if (!(error instanceof Error)) throw error;}
    }
    throw new SerdeError();
  }
  if (shape.tag !== undefined) {
    if (value === null || typeof value !== 'object') throw new SerdeError();
    const object = value as Record<string, unknown>;
    const variant = findVariant(shape, object[shape.tag]);
    const entries: [string, JsonValue][] = [[shape.tag, variant.name]];
    if (variant.unit) return safeObject(entries) as JsonValue;
    if (shape.content !== undefined) entries.push([shape.content, writeShape(variant.shape, object[shape.content])]);
    else {
      const fields = writeShape(variant.shape, object);
      if (fields === null || typeof fields !== 'object' || Array.isArray(fields)) throw new SerdeError();
      entries.push(...Object.entries(fields));
    }
    return safeObject(entries) as JsonValue;
  }
  if (typeof value === 'string') {const variant = findVariant(shape, value); if (!variant.unit) throw new SerdeError(); return variant.name;}
  if (value === null || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 1) throw new SerdeError();
  const [key, item] = Object.entries(value)[0] ?? [];
  const variant = findVariant(shape, key);
  return safeObject([[variant.name, writeShape(variant.shape, item)]]) as JsonValue;
}

function isIntegerInput(value: unknown): value is string | number | bigint {
  return typeof value === 'bigint' || typeof value === 'number' || typeof value === 'string';
}
/** serde_json::Value owns BTreeMap objects, independently of enclosing DTO fields. */
function writeDynamicJson(value: unknown): JsonValue {
  if (value === null || typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') return value;
  if (Array.isArray(value)) return value.map(writeDynamicJson);
  if (typeof value !== 'object') throw new SerdeError();
  return retainStringMap(safeObject(Object.entries(value).map(([key, item]) => [key, writeDynamicJson(item)]))) as JsonValue;
}

function safeObject(entries: readonly (readonly [string, unknown])[]): object {
  const object = {};
  for (const [key, value] of entries) Object.defineProperty(object, key, {value, enumerable: true, writable: true, configurable: true});
  return object;
}
function compareUnicode(a: string, b: string): number {
  const left = [...a]; const right = [...b];
  for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
    const x = left[index]?.codePointAt(0) ?? 0; const y = right[index]?.codePointAt(0) ?? 0;
    if (x !== y) return x - y;
  }
  return left.length - right.length;
}

function readFloat64(value: unknown): number {
  // Use the same retained numeric token adapter as typed integer readers.
  const numeric = readJsonNumber(value);
  if (numeric === undefined || !Number.isFinite(Number(numeric.value))) throw new SerdeError();
  return Number(numeric.value);
}
function readDynamicJson(value: unknown): JsonValue {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(readDynamicJson);
  const numeric = readJsonNumber(value);
  if (numeric !== undefined) {
    if (!numeric.integer) return Number(numeric.value);
    const integer = BigInt(numeric.value);
    if (integer >= I64_MIN && integer <= U64_MAX) return integer;
    const float = Number(integer);
    if (!Number.isFinite(float)) throw new SerdeError();
    return float;
  }
  if (typeof value !== 'object') throw new SerdeError();
  return safeObject(Object.entries(value).map(([key, item]) => [key, readDynamicJson(item)])) as JsonValue;
}


/** uuid::Uuid parse compatibility; Serde writes canonical lowercase hyphenation. */
export function normalizeUuid(value:string):string{
 let text=value;if(text.startsWith('urn:uuid:'))text=text.slice(9);
 else if(text.startsWith('{')&&text.endsWith('}'))text=text.slice(1,-1);
 const simple=/^[0-9a-fA-F]{32}(?![\s\S])/u;
 const hyphenated=/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}(?![\s\S])/u;
 if(!simple.test(text)&&!hyphenated.test(text))throw new SerdeError();
 if((value.startsWith('{')||value.startsWith('urn:uuid:'))&&!hyphenated.test(text))throw new SerdeError();
 const hex=text.replaceAll('-','').toLowerCase();return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
}
