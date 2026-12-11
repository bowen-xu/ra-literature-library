import type {
  NoteBlockId,
  ReadingNoteBlock,
} from "@research-assistant/core/notes";
import {
  NotesGatewayError,
  type NoteStatusUpdate,
  type NotesErrorCode,
  type ReadingNoteDraft,
  type ReadingNoteListQuery,
  type ReadingNoteUpdate,
} from "@research-assistant/data/notes";
import type {PluginTransport} from "@research-assistant/workbench-sdk/transport";

const READ_CAPABILITY = "literature.catalog-read";
const WRITE_CAPABILITY = "literature.catalog-save";

interface DeclaredErrorShape {
  readonly code?: string;
  readonly message?: string;
  readonly currentRevision?: number;
}

function toNotesGatewayError(reason: unknown): NotesGatewayError {
  if (reason instanceof NotesGatewayError) return reason;
  if (typeof reason === "object" && reason !== null) {
    const value = reason as DeclaredErrorShape;
    return new NotesGatewayError(
      (value.code ?? "operation_unknown") as NotesErrorCode,
      value.message ?? "阅读笔记操作失败",
      value.currentRevision,
    );
  }
  return new NotesGatewayError("operation_unknown", reason instanceof Error ? reason.message : String(reason));
}

async function runReadingNote<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (reason: unknown) {
    throw toNotesGatewayError(reason);
  }
}

export interface SourceReadingNotesService {
  listReadingNotes(query?: ReadingNoteListQuery): Promise<readonly ReadingNoteBlock[]>;
  getReadingNote(id: NoteBlockId): Promise<ReadingNoteBlock>;
  createReadingNote(draft: ReadingNoteDraft): Promise<ReadingNoteBlock>;
  updateReadingNote(request: ReadingNoteUpdate): Promise<ReadingNoteBlock>;
  setReadingNoteStatus(request: NoteStatusUpdate<NoteBlockId>): Promise<ReadingNoteBlock>;
}

/** Literature-owned optional `source.readingNotes` capability backed by the plugin backend. */
export function createRuntimeReadingNotesService(transport: PluginTransport): SourceReadingNotesService {
  return {
    listReadingNotes: (query?: ReadingNoteListQuery) =>
      runReadingNote(() => transport.request<readonly ReadingNoteBlock[]>({
        capability: READ_CAPABILITY,
        operation: "list_runtime_reading_notes",
        payload: {query: query ?? null},
      })),
    getReadingNote: (id: NoteBlockId) =>
      runReadingNote(() => transport.request<ReadingNoteBlock>({
        capability: READ_CAPABILITY,
        operation: "get_runtime_reading_note",
        payload: {id},
      })),
    createReadingNote: (draft: ReadingNoteDraft) =>
      runReadingNote(() => transport.request<ReadingNoteBlock>({
        capability: WRITE_CAPABILITY,
        operation: "create_runtime_reading_note",
        payload: {draft},
        requestId: crypto.randomUUID(),
      })),
    updateReadingNote: (request: ReadingNoteUpdate) =>
      runReadingNote(() => transport.request<ReadingNoteBlock>({
        capability: WRITE_CAPABILITY,
        operation: "update_runtime_reading_note",
        payload: {request},
        requestId: crypto.randomUUID(),
      })),
    setReadingNoteStatus: (request: NoteStatusUpdate<NoteBlockId>) =>
      runReadingNote(() => transport.request<ReadingNoteBlock>({
        capability: WRITE_CAPABILITY,
        operation: "set_runtime_reading_note_status",
        payload: {request},
        requestId: crypto.randomUUID(),
      })),
  };
}
