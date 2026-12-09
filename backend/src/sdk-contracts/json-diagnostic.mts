/** Safe JSON diagnostics. Never retain parser messages, input bytes or field values. */
export type JsonErrorCategory = 'io' | 'syntax' | 'data' | 'eof';
export interface JsonErrorDiagnostic {
  readonly category: JsonErrorCategory;
  readonly line: number;
  readonly column: number;
}

const diagnostics = new WeakMap<object, JsonErrorDiagnostic>();

export function retainJsonDiagnostic(error: Error, diagnostic: JsonErrorDiagnostic): void {
  diagnostics.set(error, {...diagnostic});
}

/** Unrecognized failures retain their identity; never invent a JSON location. */
export function jsonErrorDiagnostic(error: unknown): JsonErrorDiagnostic {
  const diagnostic = typeof error === 'object' && error !== null ? diagnostics.get(error) : undefined;
  if (diagnostic === undefined) throw error;
  return {...diagnostic};
}

export function knownJsonDiagnostic(error: unknown): JsonErrorDiagnostic | undefined {
  return typeof error === 'object' && error !== null ? diagnostics.get(error) : undefined;
}

interface SourceNode {
  readonly start: number;
  end: number;
  readonly children: {key: string | number; keyEnd: number; node: SourceNode}[];
}
interface Container {
  readonly node: SourceNode;
  readonly kind: 'map' | 'array';
  key?: {readonly name: string; readonly end: number};
}
interface LocatedValue {
  readonly source: JsonSourceLocations;
  readonly node: SourceNode;
}
const locations = new WeakMap<object, LocatedValue>();

/** Numeric offsets only: parsed objects cannot keep the original private input alive. */
export class JsonSourceLocations {
  private readonly lineStarts: number[];
  private readonly containers: Container[] = [];
  private root: SourceNode | undefined;

  constructor(bytes: Uint8Array | readonly number[]) {
    if (Array.isArray(bytes)) {
      // Streaming readers append line starts as bytes arrive. Keep the same
      // array so diagnostics remain byte-relative without retaining input.
      this.lineStarts = bytes as number[];
      return;
    }
    this.lineStarts = [0];
    for (let index = 0; index < bytes.length; index++) {
      if (bytes[index] === 10) this.lineStarts.push(index + 1);
    }
  }

  at(offset: number, category: JsonErrorCategory = 'data'): JsonErrorDiagnostic {
    let low = 0, high = this.lineStarts.length;
    while (low + 1 < high) {
      const middle = Math.floor((low + high) / 2);
      if ((this.lineStarts[middle] ?? 0) <= offset) low = middle;
      else high = middle;
    }
    return {category, line: low + 1, column: offset - (this.lineStarts[low] ?? 0)};
  }

  token(kind: 'map' | 'array' | 'scalar', value: unknown, start: number, end: number): void {
    const parent = this.containers.at(-1);
    if (parent?.kind === 'map' && parent.key === undefined) {
      if (typeof value !== 'string') throw new Error('JSON tokenizer returned a non-string map key');
      parent.key = {name: value, end};
      return;
    }
    const node: SourceNode = {start, end, children: []};
    if (parent === undefined) this.root = node;
    else {
      parent.node.children.push({
        key: parent.key?.name ?? parent.node.children.length,
        keyEnd: parent.key?.end ?? start,
        node,
      });
      delete parent.key;
    }
    if (kind !== 'scalar') this.containers.push({node, kind});
  }

  close(end: number): void {
    const container = this.containers.pop();
    if (container !== undefined) container.node.end = end;
  }

  rootLocation(): JsonErrorDiagnostic | undefined {
    return this.root === undefined ? undefined : this.at(this.root.end);
  }

  bind(value: unknown): void {
    if (this.root === undefined) return;
    const pending: {value: unknown; node: SourceNode}[] = [{value, node: this.root}];
    while (pending.length > 0) {
      const next = pending.pop();
      if (next === undefined || typeof next.value !== 'object' || next.value === null) continue;
      locations.set(next.value, {source: this, node: next.node});
      // Duplicate object keys use the final value, matching the retained decoded object.
      const children = new Map(next.node.children.map(child => [child.key, child.node]));
      for (const [key, node] of children) {
        const child = Array.isArray(next.value) && typeof key === 'number' ? next.value[key]
          : (next.value as Record<string | number, unknown>)[key];
        pending.push({value: child, node});
      }
    }
  }
}

export function jsonValueLocation(value: unknown, key?: string | number, keyOnly = false): JsonErrorDiagnostic | undefined {
  const location = typeof value === 'object' && value !== null ? locations.get(value) : undefined;
  if (location === undefined) return undefined;
  if (key === undefined) return location.source.at(location.node.end);
  let child: SourceNode['children'][number] | undefined;
  for (let index = location.node.children.length - 1; index >= 0; index--) {
    const candidate = location.node.children[index];
    if (candidate?.key === key) {child = candidate; break;}
  }
  return child === undefined ? undefined : location.source.at(keyOnly ? child.keyEnd : child.node.end);
}

export function inheritJsonLocation(target: object, source: unknown): void {
  const location = typeof source === 'object' && source !== null ? locations.get(source) : undefined;
  if (location !== undefined) locations.set(target, location);
}

export function jsonEntryKeyLocation(value: unknown, index: number): JsonErrorDiagnostic | undefined {
  const location = typeof value === 'object' && value !== null ? locations.get(value) : undefined;
  const entry = location?.node.children[index];
  return location === undefined || entry === undefined ? undefined : location.source.at(entry.keyEnd);
}
