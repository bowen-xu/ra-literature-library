/** The scope of a reading session (plan 5.18, third step, second item). Core asks for it
 * before it restores a submission of the kind this package provides — which precedes
 * every model request — and before the conversation's queue is read or edited. The
 * conversation is bound to the item and active, and the item is not in the trash; with a
 * submission, it exists, keeps the scope it was saved with when it has no sources, and
 * every source belongs to the item's snapshot. `unbound` ends the request as unbound;
 * anything else is reported as `unavailable`. The preparation of a submission
 * (`plugin-backend-submission.mts`) requires the same scope of the conversation and the item.
 *
 * Without a conversation (`conversationId` null; plan 5.18, third step, fourth item) Core
 * asks, before it creates one, whether a conversation may be bound to the item. It may when
 * the item exists — in the trash or not — as Core once checked in its own table before it
 * bound one.
 *
 * The scope a check claims for the saved submission (`submission.scope`; plan 5.18, third
 * step, fifth item) is this package's alone to read: Core carries it unread and asks here
 * whether the submission was saved under it. For this kind it names the context snapshot
 * of the item (`snapshotId`); the other fields a preparation names are not read here. */
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';

const textParam = (value: string): DataValue => ({kind: 'text', value});

function isRecord(value: JsonValue | undefined): value is {readonly [key: string]: JsonValue} {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function requireObject(value: JsonValue | undefined, message: string): {readonly [key: string]: JsonValue} {
  if (!isRecord(value)) throw new BackendFailure('invalid_input', message);
  return value;
}
function requireString(record: {readonly [key: string]: JsonValue}, field: string, message: string): string {
  const value = record[field];
  if (typeof value !== 'string') throw new BackendFailure('invalid_input', message);
  return value;
}
function rowText(row: readonly DataValue[] | undefined, index: number): string | undefined {
  const value = row?.[index];
  return value?.kind === 'text' ? value.value : undefined;
}
const unbound = (message: string): BackendFailure => new BackendFailure('unbound', message);
const unavailable = (message: string): BackendFailure => new BackendFailure('unavailable', message);
const SESSIONS = 'core.agent-sessions';

/** The scope every operation of a reading session requires: the conversation is active and
 * bound to the item, and the item is not in the trash. `unbound` when it is not. */
export async function requireItemScope(context: Pick<OperationContext, 'read' | 'callParticipant'>, conversationId: string, itemId: string): Promise<void> {
  let conversation: JsonValue;
  try {conversation = await context.callParticipant(SESSIONS, 'readConversation', {conversationId});}
  catch {throw unbound('会话未绑定这篇文献。');}
  if (!isRecord(conversation)) throw unavailable('会话记录无效。');
  const bindings = Array.isArray(conversation.bindings) ? conversation.bindings : [];
  if (conversation.archived === true || !bindings.some(binding => isRecord(binding) && binding.resourceId === itemId)) throw unbound('会话未绑定这篇文献。');
  // The item is still a usable host of a session.
  const items = await context.read('reading-scope-item', [textParam(itemId)]);
  if (items.length !== 1 || items[0]![0]?.kind !== 'null') throw unbound('文献不存在或已移入回收站。');
}

export function createLiteratureSessionHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async check_reading_scope({payload, read, callParticipant}) {
      const request = requireObject(payload, '阅读作用域检查请求无效。');
      const itemId = requireString(request, 'resourceId', '文献标识无效。');
      // No conversation yet: the item exists, or a conversation cannot be bound to it.
      if (request.conversationId === null) {
        if (request.submission !== null) throw new BackendFailure('invalid_input', '阅读作用域检查请求无效。');
        const items = await read('reading-scope-item', [textParam(itemId)]);
        if (items.length !== 1) throw unbound('文献不存在。');
        return null;
      }
      const conversationId = requireString(request, 'conversationId', '会话标识无效。');
      const submission = request.submission === null ? null : requireObject(request.submission, '提交标识无效。');
      const requestId = submission === null ? '' : requireString(submission, 'requestId', '提交标识无效。');
      const scope = submission === null ? null : requireObject(submission.scope, '上下文范围无效。');
      const snapshotId = scope === null ? '' : requireString(scope, 'snapshotId', '上下文快照标识无效。');

      // The conversation is active and bound to this item, and the item is a usable host of a session.
      await requireItemScope({read, callParticipant}, conversationId, itemId);
      if (submission === null) return null;

      // The saved submission and its sources.
      let saved: JsonValue;
      try {saved = await callParticipant(SESSIONS, 'readSubmission', {conversationId, requestId});}
      catch {throw unavailable('提交记录读取失败。');}
      if (saved === null) throw unavailable('提交记录不存在。');
      if (!isRecord(saved) || typeof saved.turnId !== 'string') throw unavailable('提交记录无效。');
      const sources = Array.isArray(saved.sources) ? saved.sources : [];
      const images = Array.isArray(saved.images) ? saved.images : [];
      // A submission without sources keeps the scope it was saved with.
      if (sources.length === 0) {
        const scopes = await read('reading-scope-submission', [textParam(conversationId), textParam(requestId)]);
        const scope = scopes[0];
        if (scopes.length !== 1 || rowText(scope, 0) !== saved.turnId || rowText(scope, 1) !== itemId || rowText(scope, 2) !== snapshotId) {
          throw unbound('提交不属于这篇文献的这个快照。');
        }
      }
      if (sources.length === 0 && images.length === 0) throw unbound('提交没有这篇文献的内容。');
      for (const source of sources) {
        if (!isRecord(source)) throw unbound('提交的来源无效。');
        const anchor = source.anchor;
        if (anchor === null || anchor === undefined) throw unavailable('提交记录的来源锚点无效。');
        const same = source.resourceId === itemId && isRecord(anchor) && anchor.paperId === itemId && anchor.snapshotId === snapshotId;
        if (source.kind === 'paper' && same) continue;
        if (source.kind === 'retrieval' && same && isRecord(anchor) && typeof anchor.traceId === 'string' && source.sourceId === 'retrieval:' + anchor.traceId) continue;
        throw unbound('提交的来源不属于这篇文献的这个快照。');
      }
      return null;
    },
  };
}
