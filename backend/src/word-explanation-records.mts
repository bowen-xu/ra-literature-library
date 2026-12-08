/** The original persisted-record policy. This intentionally keeps the Core
 * save/list contract, including unknown fields and canonical byte counting. */
import {BackendFailure} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {encodeCanonicalJsonValue, isJsonObject, type JsonValue} from '@research-assistant/workbench-backend-sdk/json-wire';

const trim = (value: string): string => value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');
function field(value: JsonValue | undefined, key: string): JsonValue | undefined {return isJsonObject(value) ? value[key] : undefined;}
function text(value: JsonValue | undefined, key: string, limit: number, empty: boolean): boolean {
  const part = field(value, key); return typeof part === 'string' && [...part].length <= limit && (empty || trim(part) !== '');
}
const invalid = (): BackendFailure => new BackendFailure('invalid_input', '词义解释或来源位置无效。');
export function validateWordExplanationRecord(draft: JsonValue): void {
  const attachment = field(draft, 'attachmentId'), hash = field(draft, 'contentSha256'), context = field(draft, 'context'), explanation = field(draft, 'explanation'), segments = field(draft, 'segments');
  if (typeof attachment !== 'string' || typeof hash !== 'string' || !Array.isArray(segments)) throw invalid();
  if (attachment === '' || Buffer.byteLength(attachment) > 128 || !/^[0-9a-f]{64}$/.test(hash) || !text(context, 'word', 100, false) || !text(context, 'before', 600, true) || !text(context, 'after', 600, true)
    || !text(explanation, 'translation', 120, false) || !text(explanation, 'explanation', 1000, false) || !text(explanation, 'providerId', 240, false) || !text(explanation, 'modelId', 240, false)
    || field(explanation, 'modelRevision') !== undefined && !text(explanation, 'modelRevision', 240, true) || segments.length === 0 || segments.length > 2
    || segments.some(segment => {
      const page = field(segment, 'pageIndex'), rects = field(segment, 'rects');
      if ((typeof page !== 'bigint' && (typeof page !== 'number' || !Number.isInteger(page))) || Number(page) < 0 || Number(page) > 100000 || !Array.isArray(rects)) return true;
      return !text(segment, 'text', 100, false) || !text(segment, 'prefix', 64, true) || !text(segment, 'suffix', 64, true) || rects.length === 0 || rects.length > 16 || rects.some(rect => {
        const values = ['x', 'y', 'width', 'height'].map(key => field(rect, key));
        if (values.some(value => typeof value !== 'number' && typeof value !== 'bigint' || !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 1)) return true;
        const [x, y, width, height] = values.map(Number); if (x === undefined || y === undefined || width === undefined || height === undefined) return true;
        return width <= 0 || height <= 0 || x + width > 1.001 || y + height > 1.001;
      });
    })) throw invalid();
  try {if (encodeCanonicalJsonValue(draft).byteLength > 20_000) throw invalid();} catch {throw invalid();}
}
