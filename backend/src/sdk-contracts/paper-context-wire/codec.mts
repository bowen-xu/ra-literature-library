/** Typed CBOR/base64 payload transport ported from SDK 864a8e5 codec.rs. */
import {decodeFirst,encode,Tokenizer,Token,Type} from 'cborg';
import type {DecodeOptions} from 'cborg';
import type {Serde} from '@research-assistant/workbench-backend-sdk/serde';
import {readShape,writeShape} from '@research-assistant/workbench-backend-sdk/serde';
import {binaryShape, retainedBinaryByteString} from '../binary-serde.mts';
import {decodeObject,retainedNumber} from '../serde-json.mts';
import {encodeStringMap} from '../serde-map.mts';

export type PaperContextCodecErrorKind='Base64'|'Encode'|'Syntax'|'Semantic'|'Depth'|'Truncated'|'Trailing';
export class PaperContextCodecError extends Error{
 readonly kind:PaperContextCodecErrorKind;
 readonly offset:number|null;
 constructor(kind:PaperContextCodecErrorKind,offset:number|null){super('paper_context_payload_'+kind.toLowerCase());this.name='PaperContextCodecError';this.kind=kind;this.offset=offset;}
}
const OBJECT_TAG=60000;
const OPTIONS:DecodeOptions={allowBigInt:true,allowIndefinite:true,allowUndefined:false,rejectInvalidUtf8:true,
 tags:{[OBJECT_TAG]:decodeObject}};
class BoundedTokenizer extends Tokenizer{
 private pending:Token|undefined;
 private readonly remaining:number[]=[];
 // The synthetic object tag must leave its map token visible even at byte EOF.
 override done():boolean{return this.pending===undefined&&super.done();}
 override next():Token{
  if(this.pending!==undefined){const token=this.pending;this.pending=undefined;return token;}
  const token=super.next();
  if(token.type===Type.array||token.type===Type.map){
   if(this.remaining.length>=256)throw new PaperContextCodecError('Depth',this.pos());
   const count=Number(token.value)*(token.type===Type.map?2:1);this.remaining.push(count);
   if(count===0){this.remaining.pop();this.finishValue();}
   if(token.type===Type.map){this.pending=token;return new Token(Type.tag,OBJECT_TAG);}
   return token;
  }
  if(token.type===Type.break){if(this.remaining.at(-1)===Infinity){this.remaining.pop();this.finishValue();}return token;}
  if(token.type!==Type.tag)this.finishValue();
  if(token.type===Type.uint||token.type===Type.negint||token.type===Type.float){
   if(typeof token.value!=='number'&&typeof token.value!=='bigint')throw new PaperContextCodecError('Semantic',this.pos());
   return new Token(token.type,retainedNumber(token.value,token.type!==Type.float));
  }
  return token;
 }
 private finishValue():void{
  while(this.remaining.length!==0){const last=this.remaining.length-1,n=this.remaining[last];if(n===undefined||n===Infinity)return;
   this.remaining[last]=n-1;if(n!==1)return;this.remaining.pop();}
 }
}
export function encodePayload<T>(value:T,codec:Serde<T>):string{
 try{const wire=writeShape(binaryShape(codec.shape),value);const bytes=encode(wire,{mapSorter:()=>0,typeEncoders:{Object:encodeStringMap,number:(number:unknown)=>{
  if(typeof number!=='number')throw new PaperContextCodecError('Encode',null);return new Token(Type.float,number);
 },Array(value:unknown){const bytes=retainedBinaryByteString(value);return bytes===undefined?null:new Token(Type.bytes,bytes);}}});return encodeBase64(bytes);}catch{throw new PaperContextCodecError('Encode',null);}
}
export function decodePayload<T>(encoded:string,codec:Serde<T>):T{
 const bytes=decodeBase64(encoded);const tokenizer=new BoundedTokenizer(bytes,OPTIONS);
 let value:unknown,remainder:Uint8Array;
 try{[value,remainder]=decodeFirst(bytes,{...OPTIONS,tokenizer});}
 catch(error){if(error instanceof PaperContextCodecError)throw error;
  const message=error instanceof Error?error.message:'';const kind=/not enough|did not find any content|too few|not enough entries/u.test(message)?'Truncated':/UTF-8|UTF8|no decoder|invalid minor/u.test(message)?'Syntax':'Semantic';
  throw new PaperContextCodecError(kind,tokenizer.pos());}
 let decoded:T;try{decoded=readShape(binaryShape(codec.shape),value) as T;}catch{throw new PaperContextCodecError('Semantic',tokenizer.pos());}
 if(remainder.length!==0)throw new PaperContextCodecError('Trailing',bytes.length-remainder.length);
 return decoded;
}
function encodeBase64(bytes:Uint8Array):string{
 const chunks:string[]=[];for(let index=0;index<bytes.length;index+=8192)chunks.push(String.fromCharCode(...bytes.subarray(index,index+8192)));
 return btoa(chunks.join(''));
}
function decodeBase64(value:string):Uint8Array{
 const bytes=new TextEncoder().encode(value),alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
 for(let index=0;index<bytes.length;index+=1){const byte=bytes[index];if(byte===undefined)continue;if(byte===61)continue;
  if(byte>127||!alphabet.includes(String.fromCharCode(byte)))throw new PaperContextCodecError('Base64',index);}
 if(value.length%4===1)throw new PaperContextCodecError('Base64',value.length);
 if(value.length%4!==0)throw new PaperContextCodecError('Base64',null);
 const padding=value.endsWith('==')?2:value.endsWith('=')?1:0;
 const first=value.indexOf('=');if(first>=0&&first!==value.length-padding)throw new PaperContextCodecError('Base64',first);
 if(padding!==0){const index=value.length-padding-1,n=alphabet.indexOf(value[index]??'');if(n<0||(n&((1<<(padding===2?4:2))-1))!==0)throw new PaperContextCodecError('Base64',index);}
 try{return Uint8Array.from(atob(value),character=>character.charCodeAt(0));}catch{throw new PaperContextCodecError('Base64',null);}
}
