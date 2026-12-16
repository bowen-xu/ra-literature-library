import { describe, expect, it } from "vitest";

import { formatLiteratureTrashConfirmation, trashRetentionLabel } from "./literatureDeletion";

describe("literature trash interaction", () => {
  it("explains the recoverable default 30-day retention policy and supports custom retention days", () => {
    const message = formatLiteratureTrashConfirmation("Recoverable paper");

    expect(message).toContain("移入回收站");
    expect(message).toContain("完整保留");
    expect(message).toContain("30 天内恢复");
    expect(message).toContain("自动永久清理");

    const custom = formatLiteratureTrashConfirmation("Custom paper", 14);
    expect(custom).toContain("14 天内恢复");
  });

  it("reports remaining retention days", () => {
    const now = Date.parse("2026-08-31T00:00:00.000Z");
    expect(trashRetentionLabel("2026-08-02T00:00:00.000Z", now)).toBe("还可保留 1 天");
    expect(trashRetentionLabel("2026-08-01T00:00:00.000Z", now)).toBe("即将自动清理");
    expect(trashRetentionLabel("2026-08-18T00:00:00.000Z", now, 14)).toBe("还可保留 1 天");
  });
});
