// Original PDF background-worker statements. Grants and owners stay in Core.
export const literaturePdfImportResources = Object.freeze([
  "pdf-import-create-header.v1.sql",
  "pdf-import-mark-running.v1.sql",
  "pdf-import-pending.v1.sql",
  "pdf-import-cancel-requested.v1.sql",
  "pdf-import-cancel-pending.v1.sql",
  "pdf-import-cancel-job.v1.sql",
  "pdf-import-delete-failed-item.v1.sql",
  "pdf-import-progress.v1.sql",
  "pdf-import-fail-job.v1.sql",
  "pdf-import-fail-pending.v1.sql",
  // The owners' statements for taking back a failed import's item (Core migration 240).
  "pdf-import-referred.v1.sql",
  "pdf-import-forget-history.v1.sql",
  "pdf-import-forget-sessions.v1.sql",
  "pdf-import-forget-scopes.v1.sql",
  "pdf-import-forget-membership.v1.sql",
  // The owners' statements for the same take-back of Core's rows (Core migration 241).
  "pdf-import-referred-evidence.v1.sql",
  "pdf-import-forget-parses.v1.sql",
  "pdf-import-detach-captures.v1.sql",
  "pdf-import-detach-capture-attachments.v1.sql",
]);
