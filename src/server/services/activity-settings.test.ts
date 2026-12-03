import { beforeEach, describe, expect, test } from "vitest";
import { DEFAULT_ACTIVITIES } from "@/domain/activities";
import { hasTestDb, resetDb } from "@/test/db";
import { saveActivity } from "./activity-settings";
import { getSetting } from "./settings";

describe.skipIf(!hasTestDb)("saving one activity on MariaDB", () => {
  beforeEach(resetDb);

  test("two activities saved at once both stay", async () => {
    await Promise.all([
      saveActivity({ kind: "checkin", value: { ...DEFAULT_ACTIVITIES.checkin, enabled: true } }),
      saveActivity({ kind: "shop", value: { ...DEFAULT_ACTIVITIES.shop, enabled: true } }),
    ]);
    const saved = await getSetting("activities");
    expect([saved.checkin.enabled, saved.shop.enabled, saved.wheel.enabled]).toEqual([true, true, false]);
  });
});
