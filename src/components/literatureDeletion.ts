import {
  DEFAULT_TRASH_RETENTION_DAYS,
  formatTrashRetentionLabel,
  normalizeTrashRetentionDays,
  readTrashRetentionDays,
  writeTrashRetentionDays,
} from "@research-assistant/common-components/gallery";

export const LITERATURE_TRASH_RETENTION_STORAGE_KEY = "research-assistant:trash-retention-days:literature-library";

export function readLiteratureTrashRetentionDays(): number {
  return readTrashRetentionDays(LITERATURE_TRASH_RETENTION_STORAGE_KEY, DEFAULT_TRASH_RETENTION_DAYS);
}

export function writeLiteratureTrashRetentionDays(days: number): number {
  return writeTrashRetentionDays(LITERATURE_TRASH_RETENTION_STORAGE_KEY, days);
}

export function formatLiteratureTrashConfirmation(
  title: string,
  retentionDays: number = readLiteratureTrashRetentionDays(),
): string {
  const days = normalizeTrashRetentionDays(retentionDays);
  return `将“${title}”移入回收站？\n\nPDF、批注、笔记和项目关联会完整保留，可在 ${days} 天内恢复。超过 ${days} 天后将自动永久清理。`;
}

export function trashRetentionLabel(
  trashedAt: string | undefined,
  now = Date.now(),
  retentionDays: number = readLiteratureTrashRetentionDays(),
): string {
  return formatTrashRetentionLabel(trashedAt, retentionDays, now);
}
