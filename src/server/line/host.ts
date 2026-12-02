/**
 * Keeps the LINE connection running inside the web app. Every process runs this; the one holding the
 * database lock does the work and the others stand by. Pure: the lock, clock and session are passed in.
 */
export const POLL_MS = 2_000;
export const STANDBY_MS = 10_000;

export interface HostDeps {
  /** Runs fn while holding the lock, if it is free; `held` says whether it is still ours. */
  withLock(fn: (held: () => Promise<boolean>) => Promise<void>): Promise<void>;
  /** A fresh connection state, made each time the lock is gained. */
  session(): { tick(): Promise<unknown>; stop(): void };
  pause(ms: number): Promise<void>;
  running(): boolean;
  onError(error: unknown): void;
}

export async function serveLine({ withLock, session, pause, running, onError }: HostDeps) {
  while (running()) {
    try {
      await withLock(async (held) => {
        const current = session();
        try {
          while (running() && (await held())) {
            await current.tick().catch(onError);
            await pause(POLL_MS);
          }
        } finally {
          current.stop();
        }
      });
    } catch (error) {
      onError(error);
    }
    if (running()) await pause(STANDBY_MS);
  }
}
