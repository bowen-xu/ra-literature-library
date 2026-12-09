/** File-backed catalog runtime bridge for the literature trace host. */

import {createHash, randomUUID} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {CatalogInputSerde} from '@research-assistant/workbench-backend-sdk/catalog';
import type {CatalogInput} from '@research-assistant/workbench-backend-sdk/catalog';
import {CatalogOutputSerde} from '@research-assistant/workbench-backend-sdk/catalog';
import type {CatalogOutput} from '@research-assistant/workbench-backend-sdk/catalog';
import {dispatchCatalog} from '../../backend/src/catalog-dispatch.mts';
import {catalogResultHandle, type SnapshotRef} from '../../backend/src/literature-trace-protocol.mts';
import type {CatalogOperation} from '../../backend/src/catalog-protocol.mts';
import type {LiteratureTraceHostHandlers} from './literature-trace-host.mts';

export class CatalogRuntimeError extends Error {
  readonly code: 'invalid_handle' | 'input_mismatch' | 'io' | 'dispatch';
  constructor(code: 'invalid_handle' | 'input_mismatch' | 'io' | 'dispatch', message: string) {super(message); this.name = 'CatalogRuntimeError'; this.code = code;}
}

/**
 * The pure backend dispatcher retains its `{operation,input,result}` envelope
 * for diagnostics and unit tests.  The stdio host, however, is a wire adapter:
 * Core decodes the file payload with `CatalogOutputSerde`, whose tagged union
 * carries the operation-specific output kind and field names.  Keep that
 * protocol conversion here, at the host boundary, instead of making Core
 * understand an implementation-only dispatcher envelope.
 */
export function catalogOutput(operation: string, input: unknown, result: unknown): {readonly kind: string; readonly [key: string]: unknown} {
  const output = (() => {
    switch (operation as CatalogOperation) {
      case 'prepareLiteratureAttachment': return {kind: 'literatureAttachmentPreparation', outcome: result};
      case 'validateStructured': return {kind: 'structuredValidation', outcome: result};
      case 'selectUnreviewedFields': return {kind: 'unreviewedFields', selection: result};
      case 'validateEditableTemplate': return {kind: 'editableTemplate', outcome: result};
      case 'preparePaperContext': return {kind: 'paperContext', outcome: result};
      case 'prepareConceptRetrieval': return {kind: 'conceptRetrieval', outcome: result};
      case 'prepareSemanticIndex': return {kind: 'semanticIndex', outcome: result};
      case 'projectContextMetadata': return {kind: 'contextMetadata', outcome: result};
      case 'projectAnalysisHistory': return {kind: 'analysisHistory', outcome: result};
      case 'decideAnalysisWorkflow': return {kind: 'analysisWorkflow', outcome: result};
      case 'prepareBrowserCapture': return {kind: 'browserCapture', input, preparation: result};
      case 'preparePaperConfirmation': return {kind: 'paperConfirmation', outcome: result};
      default: throw new CatalogRuntimeError('dispatch', `literature_catalog_output_operation_invalid:${operation}`);
    }
  })();
  return output;
}

export class FileBackedCatalogRuntime {
  private readonly root: string;
  constructor(root: string) {this.root = root;}

  private async readBytes(input: SnapshotRef): Promise<Uint8Array> {
    let bytes: Uint8Array;
    try {bytes = await readFile(this.safePath(input.relativeHandle));}
    catch (cause) {if (cause instanceof CatalogRuntimeError) throw cause; throw new CatalogRuntimeError('io', 'literature_catalog_input_unavailable');}
    if (bytes.byteLength !== input.byteSize || digest(bytes) !== input.sha256) throw new CatalogRuntimeError('input_mismatch', 'literature_catalog_input_mismatch');
    return bytes;
  }

  async readJson<T>(input: SnapshotRef): Promise<T> {
    const bytes = await this.readBytes(input);
    try {return JSON.parse(new TextDecoder().decode(bytes)) as T;}
    catch {throw new CatalogRuntimeError('input_mismatch', 'literature_catalog_input_invalid_json');}
  }

  /** Core writes every catalog input with this codec. JSON.parse would turn its
   * exact i64/u64 values into numbers and leave omitted options undefined. */
  private async readInput(operation: string, input: SnapshotRef): Promise<CatalogInput> {
    const bytes = await this.readBytes(input);
    let value: CatalogInput;
    try {value = CatalogInputSerde.decode(bytes);}
    catch {throw new CatalogRuntimeError('input_mismatch', 'literature_catalog_input_invalid');}
    if (value.kind !== operation) throw new CatalogRuntimeError('input_mismatch', 'literature_catalog_input_operation_mismatch');
    return value;
  }

  async dispatch(operation: string, input: SnapshotRef, output: SnapshotRef): Promise<SnapshotRef> {
    const value = await this.readInput(operation, input);
    let result: unknown;
    try {
      const dispatched = dispatchCatalog({operation, input: dispatchInput(value)});
      result = catalogOutput(dispatched.operation, dispatched.input, dispatched.result);
    } catch (cause) {throw new CatalogRuntimeError('dispatch', cause instanceof Error ? cause.message : String(cause));}
    let resultBytes: Uint8Array;
    try {resultBytes = CatalogOutputSerde.encode(result as CatalogOutput);} catch (cause) {
      throw new CatalogRuntimeError('dispatch', cause instanceof Error ? cause.message : String(cause));
    }
    try {await writeFile(this.safePath(output.relativeHandle), resultBytes);} catch (cause) {if (cause instanceof CatalogRuntimeError) throw cause; throw new CatalogRuntimeError('io', 'literature_catalog_result_unavailable');}
    return {...output, byteSize: resultBytes.byteLength, sha256: digest(resultBytes)};
  }

  private safePath(relativeHandle: string): string {
    if (relativeHandle.length === 0 || path.isAbsolute(relativeHandle) || relativeHandle.includes('\\') || relativeHandle.split('/').some(part => part === '..' || part === '')) throw new CatalogRuntimeError('invalid_handle', 'literature_catalog_handle_invalid');
    const root = path.resolve(this.root), resolved = path.resolve(root, relativeHandle);
    if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) throw new CatalogRuntimeError('invalid_handle', 'literature_catalog_handle_invalid');
    return resolved;
  }
}

/** The wire `CatalogInput` is a tagged envelope. The pure backend dispatcher
 * consumes the operation payload itself, so unwrap that envelope only here. */
function dispatchInput(value: CatalogInput): unknown {
  return value.input;
}

function digest(bytes: Uint8Array): string {return createHash('sha256').update(bytes).digest('hex');}
export function newCatalogRequestIdentity(): {readonly instanceId: string; readonly requestId: string} {return {instanceId: randomUUID(), requestId: randomUUID()};}

export function createFileBackedCatalogHandler(runtime: FileBackedCatalogRuntime): LiteratureTraceHostHandlers['catalog'] {
  return (operation, input) => runtime.dispatch(operation, input, {
    relativeHandle: catalogResultHandle(input.requestId), byteSize: 1, sha256: '0'.repeat(64),
    packageKey: input.packageKey, instanceId: input.instanceId, requestId: input.requestId,
  });
}
