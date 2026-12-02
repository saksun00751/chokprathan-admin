/** Starts the LINE connection with the web app (called from instrumentation), like the scheduler. */
import "server-only";
import { retentionDays } from "@/domain/line";
import { outsideTx, withLock } from "@/server/db";
import { sessionKey } from "./crypto";
import { describeFailure } from "./describe";
import { createDriver, type LineDevice } from "./driver";
import { serveLine } from "./host";
import { dropExpiredFriends, purgeMessages, renameContacts, rewriteCards, saveFriends } from "./records";
import { createRunner } from "./runner";
import { getConnection, heartbeat, sessionClear, updateConnection } from "./store";

const PURGE_EVERY_MS = 3_600_000;

const globals = globalThis as unknown as { __chokprathanLine?: boolean };

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms).unref?.();
  });

/** Once per process. Without LINE_SESSION_KEY the feature is off. */
export function startLine() {
  if (globals.__chokprathanLine || !process.env.LINE_SESSION_KEY) return;
  const key = sessionKey(process.env.LINE_SESSION_KEY);
  if (!key) return console.error("[line] off: LINE_SESSION_KEY must be 64 hex characters (openssl rand -hex 32)");
  const device = (process.env.LINE_DEVICE || "ANDROIDSECONDARY") as LineDevice;
  if (device !== "ANDROIDSECONDARY" && device !== "IOSIPAD") return console.error("[line] off: LINE_DEVICE must be ANDROIDSECONDARY or IOSIPAD");
  globals.__chokprathanLine = true;

  void outsideTx(() =>
    serveLine({
      withLock: async (fn) => void (await withLock("chokprathan-admin:line", fn)),
      session() {
        const driver = createDriver(key, device);
        const runner = createRunner({
          store: { read: getConnection, update: updateConnection, heartbeat, clearSession: sessionClear },
          driver,
          syncContacts: async (askedAt) => {
            const friends = await driver.contacts().catch(async (error: unknown) => {
              await saveFriends(key, null, askedAt);
              throw error;
            });
            await saveFriends(key, friends, askedAt);
            await renameContacts(friends);
          },
          onFailure: (step, error) => console.error(`[line] failed at ${step}: ${describeFailure(error)}`),
        });
        let purgedAt = 0;
        let cardsRead = false;
        return {
          async tick() {
            if (!cardsRead) {
              await rewriteCards();
              cardsRead = true;
            }
            if (Date.now() - purgedAt >= PURGE_EVERY_MS) {
              purgedAt = Date.now();
              await purgeMessages(purgedAt - retentionDays(process.env.LINE_CHAT_RETENTION_DAYS) * 86_400_000);
            }
            await dropExpiredFriends(key);
            await runner.tick();
          },
          stop: driver.stop,
        };
      },
      pause,
      running: () => true,
      onError: (error) => console.error(`[line] ${describeFailure(error)}`),
    }),
  );
}
