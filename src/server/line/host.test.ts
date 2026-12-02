import { describe, expect, test } from "vitest";
import { serveLine, type HostDeps } from "./host";

/** Runs the host for a fixed number of pauses, recording what happened. */
async function host({ pauses, locked = () => false, held = () => true, failTick = false }: { pauses: number; locked?: (n: number) => boolean; held?: (n: number) => boolean; failTick?: boolean }) {
  const log: string[] = [];
  let paused = 0;
  let asked = 0;
  let checks = 0;
  let sessions = 0;
  const deps: HostDeps = {
    async withLock(fn) {
      if (locked(++asked)) return void log.push("busy");
      await fn(async () => held(++checks));
      log.push("released");
    },
    session() {
      const id = ++sessions;
      return {
        async tick() {
          log.push(`tick${id}`);
          if (failTick) throw new Error("database away");
        },
        stop: () => void log.push(`stop${id}`),
      };
    },
    pause: async () => void paused++,
    running: () => paused < pauses,
    onError: () => log.push("error"),
  };
  await serveLine(deps);
  return log;
}

describe("running the LINE connection inside the web app", () => {
  test("polls while this process holds the lock, then drops the client", async () => {
    expect(await host({ pauses: 2 })).toEqual(["tick1", "tick1", "stop1", "released"]);
  });

  test("waits while another process holds the lock, and takes over later", async () => {
    expect(await host({ pauses: 2, locked: (n) => n === 1 })).toEqual(["busy", "tick1", "stop1", "released"]);
  });

  test("drops the client as soon as the lock is lost and starts afresh when it gets it back", async () => {
    const log = await host({ pauses: 3, held: (n) => n !== 2 });
    expect(log.slice(0, 4)).toEqual(["tick1", "stop1", "released", "tick2"]);
  });

  test("a failed poll does not end the loop", async () => {
    expect(await host({ pauses: 2, failTick: true })).toEqual(["tick1", "error", "tick1", "error", "stop1", "released"]);
  });

  test("keeps going when the lock itself cannot be asked for", async () => {
    let paused = 0;
    let errors = 0;
    await serveLine({
      withLock: async () => {
        throw new Error("no database");
      },
      session: () => ({ tick: async () => {}, stop: () => {} }),
      pause: async () => void paused++,
      running: () => paused < 3,
      onError: () => void errors++,
    });
    expect(errors).toBe(3);
  });
});
