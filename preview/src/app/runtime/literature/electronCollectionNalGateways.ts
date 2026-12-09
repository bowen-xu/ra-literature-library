import {invoke} from "@research-assistant/workbench-preview/platform-core";
import {decodeCollectionState} from "../../../../../src/domain/collections/index";
import {decodeNalState} from "../../../../../src/domain/nal/index";
import type {CollectionGateway} from "../../../../../src/public/contracts/collectionGateway.ts";
import type {NalGateway, NalQueryGateway} from "../../../../../src/public/contracts/nalGateway.ts";
import {collectionCommandError, decodeNalAnnotationResponse, decodeNalQueryStore} from "../../../../../src/public/transportDecoders.ts";

export const electronCollectionGateway: CollectionGateway = {
  async read() {
    try {return decodeCollectionState(await invoke("read_collection_network"));}
    catch (reason) {throw collectionCommandError(reason);}
  },
  async mutate(mutation, expectedRevision) {
    try {return decodeCollectionState(await invoke("mutate_collection_network", {mutation, expectedRevision}));}
    catch (reason) {throw collectionCommandError(reason);}
  },
};
export const electronNalGateway: NalGateway = {
  async read() {return decodeNalState(await invoke("read_nal_network"));},
  async mutate(mutation, expectedRevision) {return decodeNalState(await invoke("mutate_nal_network", {mutation, expectedRevision}));},
  async ensureAnnotation(request) {return decodeNalAnnotationResponse(await invoke("ensure_nal_annotation", {request}), request);},
};
export const electronNalQueryGateway: NalQueryGateway = {
  async read() {return decodeNalQueryStore(await invoke("read_nal_query_collections"));},
  async save(value, expectedRevision) {return decodeNalQueryStore(await invoke("save_nal_query_collections", {value, expectedRevision}));},
};
