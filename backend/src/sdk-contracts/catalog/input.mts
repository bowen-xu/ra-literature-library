import type {CatalogOperation} from '../catalog.mts';
/** Migrated from packages/workbench-native-sdk/src/catalog/input.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {Serde} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type StructuredValidationInputV1, StructuredValidationInputV1Serde} from "../structured-validation.mts";
import {type EditableTemplateInputV1, EditableTemplateInputV1Serde} from "../editable-template.mts";
import {type PaperContextInputV1, PaperContextInputV1Serde} from "../paper-context-wire.mts";
import {type ContextMetadataRequestV1, ContextMetadataRequestV1Serde} from "../context-metadata.mts";

export type CatalogInput =
  {readonly "kind": "validateStructured"; readonly "input": StructuredValidationInputV1}
  | {readonly "kind": "validateEditableTemplate"; readonly "input": EditableTemplateInputV1}
  | {readonly "kind": "preparePaperContext"; readonly "input": PaperContextInputV1}
  | {readonly "kind": "projectContextMetadata"; readonly "input": ContextMetadataRequestV1};

export const CatalogInputSerde: Serde<CatalogInput> = defineSerde<CatalogInput>({kind:'enum',tag:"kind",variants:[
{name:"validateStructured",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => StructuredValidationInputV1Serde.shape}}
}}},
{name:"validateEditableTemplate",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => EditableTemplateInputV1Serde.shape}}
}}},
{name:"preparePaperContext",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => PaperContextInputV1Serde.shape}}
}}},
{name:"projectContextMetadata",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => ContextMetadataRequestV1Serde.shape}}
}}}
]});

export function catalogInputOperation(value:CatalogInput):CatalogOperation{return ({"validateStructured":"validateStructured","validateEditableTemplate":"validateEditableTemplate","preparePaperContext":"preparePaperContext","projectContextMetadata":"projectContextMetadata"} as const)[value["kind"]];}
