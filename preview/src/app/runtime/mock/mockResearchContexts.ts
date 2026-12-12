import { notePageId, noteBlockId } from "@research-assistant/core/notes";
import { decodeAgentReadingNoteContextPreview, decodeAgentNoteContextPreview, type AgentNoteContextRequest, type AgentReadingNoteContextRequest } from "@research-assistant/core/agent";
import type {AgentNoteContextGateway, AgentReadingNoteContextGateway} from "@research-assistant/data/agent";
import type { AppGateways } from "@research-assistant/workbench-preview/app-gateway-types";
import { getNotesGateway } from "@research-assistant/workbench-preview/gateways-gateway";
import {hashPreviewBytes as writingDiffDemoHash} from "@research-assistant/workbench-preview/preview-assets";

export function createMockResearchContexts(_storage: Storage): {readonly note: AgentNoteContextGateway; readonly reading: AgentReadingNoteContextGateway} {
  const note: AppGateways["agentNoteContextGateway"] = { preview: async (request: AgentNoteContextRequest) => {
    const snapshot = await getNotesGateway().loadDocument(notePageId(request.pageId));
    if (snapshot.page.revision !== request.expectedRevision) throw new Error("笔记已更新，请重新预览上下文");
    const blocks = request.blockId ? snapshot.document.blocks.filter((block: {readonly id: string}) => block.id === request.blockId) : snapshot.document.blocks;
    const text = JSON.stringify({ schemaVersion: 1, pageId: request.pageId, title: snapshot.page.title, pageRevision: snapshot.page.revision, blocks });
    const hash = await writingDiffDemoHash(text);
    return decodeAgentNoteContextPreview({ schemaVersion: 1, source: { kind: "note", resourceId: request.pageId, sourceId: `note:${hash}`, revision: `revision:${snapshot.page.revision}:sha256:${hash}`, anchor: JSON.stringify({ schemaVersion: 1, pageId: request.pageId, pageRevision: snapshot.page.revision, blockId: request.blockId ?? null }), text } }, request);
  } };
  const reading: AppGateways["agentReadingNoteContextGateway"] = { preview: async (request: AgentReadingNoteContextRequest) => {
    const value = await getNotesGateway().getReadingNote(noteBlockId(request.readingNoteId));
    if (value.revision !== request.expectedRevision) throw new Error("批注已更新，请重新预览上下文");
    const source = { anchorId: value.source.anchorId ?? value.id, paperId: value.source.sourceId, paperTitle: value.source.sourceTitle, attachmentId: value.source.attachmentId, contentSha256: value.source.contentSha256, pageIndex: value.source.pageIndex, pageLabel: value.source.pageLabel ?? "1", rects: value.source.rects, quoteExact: value.source.quoteExact, quotePrefix: value.source.quotePrefix, quoteSuffix: value.source.quoteSuffix, selector: value.source.selector ?? null, locatorVersion: value.source.selector ? 2 : 1 };
    if (!value.pageId) throw new Error("阅读笔记未迁移");
    const snapshot = await getNotesGateway().loadDocument(value.pageId);
    if (snapshot.page.status !== "active" || snapshot.page.revision !== request.expectedRevision) throw new Error("笔记已变化");
    const content = { schemaVersion: 1, pageId: snapshot.page.id, title: snapshot.page.title, pageRevision: snapshot.page.revision, blocks: snapshot.document.blocks };
    const text = JSON.stringify({ schemaVersion: 1, readingNoteId: value.id, noteRevision: value.revision, noteType: value.noteType, content, source }), hash = await writingDiffDemoHash(text);
    const anchor = JSON.stringify({ schemaVersion: 1, readingNoteId: value.id, noteRevision: value.revision, sourceAnchorId: source.anchorId, paperId: source.paperId, attachmentId: source.attachmentId, contentSha256: source.contentSha256, pageIndex: source.pageIndex, locatorVersion: source.locatorVersion });
    return decodeAgentReadingNoteContextPreview({ schemaVersion: 1, source: { kind: "note", resourceId: value.id, sourceId: `reading-note:${value.id}`, revision: `revision:${value.revision}:sha256:${hash}`, anchor, text } }, request);
  } };
  return { note, reading };
}
