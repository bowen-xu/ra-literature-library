import {readJsonNumber} from './serde-json.mts';
/** Original binary-only Serde adapters; human JSON profiles remain unchanged. */
import type {Shape} from '@research-assistant/workbench-backend-sdk/serde';
import {writeShape} from '@research-assistant/workbench-backend-sdk/serde';

export type JsonOption = {readonly some: import('@research-assistant/workbench-backend-sdk/json-wire').JsonValue} | null;

// The numeric array is valid internal Serde output. Only this WeakMap-owned
// token is encoded as a CBOR byte string; ordinary arrays stay ordinary arrays.
const byteStrings = new WeakMap<object, Uint8Array>();
export function retainedBinaryByteString(value: unknown): Uint8Array | undefined {
  return value !== null && typeof value === 'object' ? byteStrings.get(value) : undefined;
}

/** Resolve explicit binary profiles lazily, preserving recursive model references. */
export function binaryShape(shape: Shape): Shape {
  if(shape.kind==='uuid')return{kind:'custom',read(value){
    if(!(value instanceof Uint8Array)||value.length!==16)throw new Error('invalid binary UUID');
    const hex=Array.from(value,byte=>byte.toString(16).padStart(2,'0')).join('');
    return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
  },write(value){
    const canonical=writeShape({kind:'uuid'},value);if(typeof canonical!=='string')throw new Error('invalid UUID');
    const hex=canonical.replaceAll('-',''),bytes=Uint8Array.from({length:16},(_,index)=>Number.parseInt(hex.slice(index*2,index*2+2),16));
    const token=Array.from(bytes);byteStrings.set(token,bytes);return token;
  }};
  if(shape.kind==='f64'||shape.kind==='f32'){const narrow=shape.kind==='f32';return {kind:'custom',read(value){const n=readJsonNumber(value);if(n===undefined)throw new Error('invalid floating point');return narrow?Math.fround(Number(n.value)):Number(n.value);},write(value){if(typeof value!=='number')throw new Error('invalid floating point');return narrow?Math.fround(value):value;}};}
  if (shape.kind === 'mode') return binaryShape(shape.binary);
  if (shape.kind === 'jsonOption') {
    const plain: Shape = {kind: 'option', item: {kind: 'json'}};
    if (!shape.binaryTagged) return {kind:'transform',shape:plain,
      decode:value=>value===null?null:{some:value},encode:value=>value===null?null:(value as {some:unknown}).some};
    return {kind:'transform',shape:{kind:'enum',variants:[{name:'Absent',unit:true,shape:{kind:'unit'}},{name:'Present',shape:{kind:'json'}}]},
      decode:value=>value==='Absent'?null:{some:(value as {Present:unknown}).Present},
      encode:value=>value===null?'Absent':{Present:(value as {some:unknown}).some}};
  }
  if (shape.kind === 'ref') return {kind:'ref',resolve:()=>binaryShape(shape.resolve())};
  if (shape.kind === 'array' || shape.kind === 'option' || shape.kind === 'presentOption' || shape.kind === 'map') return {...shape,item:binaryShape(shape.item)};
  if (shape.kind === 'tuple') return {...shape,items:shape.items.map(binaryShape)};
  if (shape.kind === 'validated' || shape.kind === 'transform' || shape.kind === 'stringEnum') return {...shape,shape:binaryShape(shape.shape)};
  if (shape.kind === 'struct') return {...shape,fields:Object.fromEntries(Object.entries(shape.fields)
    .map(([name,field])=>[name,{...field,shape:binaryShape(field.shape)}]))};
  if (shape.kind === 'enum') return {...shape,variants:shape.variants.map(variant=>({...variant,shape:binaryShape(variant.shape)}))};
  return shape;
}
