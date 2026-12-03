import "server-only";
import { DEFAULT_ACTIVITIES, type ActivitySettings } from "@/domain/activities";
import type { ActivityInput } from "@/domain/activity-input";
import { json, q1, run, tx } from "@/server/db";
import { setSetting } from "./settings";

/**
 * Save one activity and leave the others as they are in the database now: read under a lock on the
 * settings row (never from this process's cache), so two staff saving different activities, on either
 * replica, do not undo each other. Returns the activity as it was.
 */
export async function saveActivity(a: ActivityInput, now = Date.now()): Promise<ActivitySettings[ActivityInput["kind"]]> {
  return tx(async () => {
    // Makes sure there is a row to lock before the first save.
    await run("INSERT INTO settings (`key`, `value`, updated_at) VALUES ('activities', '{}', ?) ON DUPLICATE KEY UPDATE updated_at = updated_at", now);
    const row = await q1<{ value: string }>("SELECT `value` FROM settings WHERE `key` = 'activities' FOR UPDATE");
    const stored = json.parse<Partial<ActivitySettings>>(row?.value, {});
    // Each activity over its defaults, so fields added since it was saved have a value.
    const current: ActivitySettings = {
      wheel: { ...DEFAULT_ACTIVITIES.wheel, ...stored.wheel },
      guess: { ...DEFAULT_ACTIVITIES.guess, ...stored.guess },
      checkin: { ...DEFAULT_ACTIVITIES.checkin, ...stored.checkin },
      shop: { ...DEFAULT_ACTIVITIES.shop, ...stored.shop },
    };
    await setSetting("activities", { ...current, [a.kind]: a.value }, now);
    return current[a.kind];
  });
}
