
/** Original pure stored-template constraints from SDK 864a8e5 template_wire.rs. */
import type {PaperTemplateSnapshot} from './template.mts';
import {paperTemplateRefId,paperTemplateRefRevision} from './template.mts';
import {rustTrim} from '@research-assistant/workbench-backend-sdk/rust-values';
export function validTemplateColor(color:string|null):boolean{return color===null||(color.length===7&&/^#[0-9a-fA-F]{6}$/u.test(color));}
export function templateFieldIdentity(value:string):boolean{return value!==''&&rustTrim(value)===value&&[...value].length<=64&&/^[a-z][a-z0-9_-]*(?![\s\S])/u.test(value);}
export function validTemplateSnapshot(template:PaperTemplateSnapshot):boolean{
 const seen=new Set<string>();const id=paperTemplateRefId(template.reference);
 return rustTrim(id)!==''&&new TextEncoder().encode(id).length<=200&&paperTemplateRefRevision(template.reference)>=1n
  &&template.fields.length>=1&&template.fields.length<=20&&template.fields.every(field=>{
   if(!templateFieldIdentity(field.id)||seen.has(field.id))return false;seen.add(field.id);
   return rustTrim(field.title)!==''&&[...field.title].length<=120&&rustTrim(field.question)!==''&&[...field.question].length<=1000
    &&validTemplateColor(field.color)&&field.claimIds.length<=24&&field.claimIds.every(templateFieldIdentity)&&new Set(field.claimIds).size===field.claimIds.length;
  });
}
