import type {
  NoteBlockId,
  ReadingNoteBlock,
} from "@research-assistant/core/notes";
import type {
  NoteStatusUpdate,
  ReadingNoteDraft,
  ReadingNoteListQuery,
  ReadingNoteUpdate,
} from "@research-assistant/data/notes";
import type {PluginTransport} from "@research-assistant/workbench-sdk/transport";

const READ_CAPABILITY = "literature.catalog-read";
const WRITE_CAPABILITY = "literature.catalog-save";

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
      transport.request<readonly ReadingNoteBlock[]>({
        capability: READ_CAPABILITY,
        operation: "list_runtime_reading_notes",
        payload: {query: query ?? null},
      }),
    getReadingNote: (id: NoteBlockId) =>
      transport.request<ReadingNoteBlock>({
        capability: READ_CAPABILITY,
        operation: "get_runtime_reading_note",
        payload: {id},
      }),
    createReadingNote: (draft: ReadingNoteDraft) =>
      transport.request<ReadingNoteBlock>({
        capability: WRITE_CAPABILITY,
        operation: "create_runtime_reading_note",
        payload: {draft},
        requestId: crypto.randomUUID(),
      }),
    updateReadingNote: (request: ReadingNoteUpdate) =>
      transport.request<ReadingNoteBlock>({
        capability: WRITE_CAPABILITY,
        operation: "update_runtime_reading_note",
        payload: {request},
        requestId: crypto.randomUUID(),
      }),
    setReadingNoteStatus: (request: NoteStatusUpdate<NoteBlockId>) =>
      transport.request<ReadingNoteBlock>({
        capability: WRITE_CAPABILITY,
        operation: "set_runtime_reading_note_status",
        payload: {request},
        requestId: crypto.randomUUID(),
      }),
  };
}
