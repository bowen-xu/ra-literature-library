import type {CatalogOperation} from '../catalog.mts';
/** Migrated from packages/workbench-native-sdk/src/catalog/output.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {Serde} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type StructuredValidationOutcomeV1, StructuredValidationOutcomeV1Serde} from "../structured-validation.mts";
import {type EditableTemplateOutcomeV1, EditableTemplateOutcomeV1Serde} from "../editable-template.mts";
import {type PaperContextOutcomeV1, PaperContextOutcomeV1Serde} from "../paper-context-wire.mts";
import {type ContextMetadataOutcomeV1, ContextMetadataOutcomeV1Serde} from "../context-metadata.mts";

export type CatalogOutput =
  {readonly "kind": "structuredValidation"; readonly "outcome": StructuredValidationOutcomeV1}
  | {readonly "kind": "editableTemplate"; readonly "outcome": EditableTemplateOutcomeV1}
  | {readonly "kind": "paperContext"; readonly "outcome": PaperContextOutcomeV1}
  | {readonly "kind": "contextMetadata"; readonly "outcome": ContextMetadataOutcomeV1};

export const CatalogOutputSerde: Serde<CatalogOutput> = defineSerde<CatalogOutput>({kind:'enum',tag:"kind",variants:[
{name:"structuredValidation",shape:{kind:'struct',denyUnknown:true,fields:{
  "outcome": {shape: {kind: 'ref', resolve: () => StructuredValidationOutcomeV1Serde.shape}}
}}},
{name:"editableTemplate",shape:{kind:'struct',denyUnknown:true,fields:{
  "outcome": {shape: {kind: 'ref', resolve: () => EditableTemplateOutcomeV1Serde.shape}}
}}},
{name:"paperContext",shape:{kind:'struct',denyUnknown:true,fields:{
  "outcome": {shape: {kind: 'ref', resolve: () => PaperContextOutcomeV1Serde.shape}}
}}},
{name:"contextMetadata",shape:{kind:'struct',denyUnknown:true,fields:{
  "outcome": {shape: {kind: 'ref', resolve: () => ContextMetadataOutcomeV1Serde.shape}}
}}}
]});

export function catalogOutputOperation(value:CatalogOutput):CatalogOperation{return ({"structuredValidation":"validateStructured","editableTemplate":"validateEditableTemplate","paperContext":"preparePaperContext","contextMetadata":"projectContextMetadata"} as const)[value["kind"]];}
